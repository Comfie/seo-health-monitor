import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";
import { createSaasAuth } from "@/lib/saas/auth";
import { saasSchema as s, type SaasDb } from "@/lib/saas/db";
import { setBetaRuntimeForTests, type BetaRuntime } from "@/lib/saas/server";
import { requireTenant, type TenantContext } from "@/lib/saas/tenant";
import { tenantRepository } from "@/lib/saas/repository";
import { readLimitSettings } from "@/lib/saas/limits";
import { claimJob, recoverExpiredJobs, requestCancel, JobCancelledError } from "@/lib/saas/jobs";
import { executeJob } from "@/lib/saas/audit-runner";
import { exportAccount, deleteAccount } from "@/lib/saas/lifecycle";
import { captureBackup } from "@/lib/saas/backup";
import { geoRepository } from "@/lib/geo/repository";
import { GEO_VERSION } from "@/lib/geo/engine";
import * as assessRoute from "@/app/api/beta/geo/route";
import * as getRoute from "@/app/api/beta/geo/[id]/route";
import * as exportRoute from "@/app/api/beta/geo/[id]/export/route";
import * as compareRoute from "@/app/api/beta/geo/compare/route";
import * as profileRoute from "@/app/api/beta/websites/[id]/geo-profile/route";
import * as seoExport from "@/app/api/beta/audits/[id]/export/route";
import { context } from "./helpers";
import { geoFixture } from "./geo-fixtures";

const client = new PGlite(); const db = drizzle(client, { schema: s }) as unknown as SaasDb;
const origin = "https://geo.example.com"; const password = randomUUID() + "!Aa";
const limits = readLimitSettings({}); limits.tenant.auditsPerMonth = 30; limits.global.pagespeedPagesPerAudit = 0;
const config: BetaRuntime["config"] = { databaseUrl: "pglite://memory", origin, authSecret: randomUUID() + randomUUID(), registration: "invite-only", invitationsEnabled: false, invitationTtlHours: 24, email: { transport: "log", allowlist: [] }, google: { state: "unavailable", problem: "No Google calls in tests", redirectUri: `${origin}/api/beta/google/callback` } };
const runtime: BetaRuntime = { db, config, limits, mail: async () => {}, auth: createSaasAuth({ db, origin, secret: config.authSecret, sendMail: async () => {} }) };
type Handler = (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (handler: Handler, method: string, path: string, cookie = "", body?: unknown, id = "1", requestOrigin = origin) => handler(new Request(origin + path, { method, headers: { cookie, origin: requestOrigin, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), { params: Promise.resolve({ id }) });
type Customer = { cookie: string; tenant: TenantContext; site: number };
async function customer(email: string): Promise<Customer> {
  const id = randomUUID(); const tenantId = randomUUID();
  await db.insert(s.user).values({ id, email, name: email.split("@")[0], emailVerified: true });
  await db.insert(s.account).values({ id: randomUUID(), accountId: id, userId: id, providerId: "credential", password: await hashPassword(password) });
  await db.insert(s.tenants).values({ id: tenantId, personalUserId: id, name: email });
  await db.insert(s.memberships).values({ tenantId, userId: id, role: "owner" });
  const res = await runtime.auth.handler(new Request(`${origin}/api/beta/auth/sign-in/email`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email, password }) }));
  expect(res.status).toBe(200); const cookie = res.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  const tenant = await requireTenant(db, runtime.auth, new Headers({ cookie }));
  const site = (await tenantRepository(db, tenant, limits).addWebsite("https://example.com", email)).id;
  return { cookie, tenant, site };
}
let a: Customer, b: Customer, admin: Customer, source: number, first: number, second: number;
beforeAll(async () => {
  await migrate(drizzle(client), { migrationsFolder: "drizzle-saas" }); setBetaRuntimeForTests(runtime);
  a = await customer("geo-alice@example.com"); b = await customer("geo-bob@example.com"); admin = await customer("geo-admin@example.com");
  await db.insert(s.administrators).values({ userId: admin.tenant.userId });
}, 60_000);
beforeEach(async () => { await db.delete(s.rateLimit); });
afterAll(async () => { setBetaRuntimeForTests(undefined); await client.close(); });

describe("GEO PostgreSQL persistence, tenant routes and worker safety", () => {
  it("requires a session, origin and valid IDs", async () => {
    expect((await call(assessRoute.GET, "GET", `/api/beta/geo?website=${a.site}`)).status).toBe(401);
    expect((await call(assessRoute.POST, "POST", "/api/beta/geo", a.cookie, { websiteId: a.site }, "1", "https://evil.example")).status).toBe(403);
    expect((await call(getRoute.GET, "GET", "/api/beta/geo/1e3", a.cookie, undefined, "1e3")).status).toBe(404);
    expect((await call(assessRoute.POST, "POST", "/api/beta/geo", a.cookie, { websiteId: a.site })).status).toBe(409);
  });
  it("atomically stores GEO in the existing bounded, fenced worker completion", async () => {
    const audit = await tenantRepository(db, a.tenant, limits).enqueueAudit(a.site); source = audit.id;
    const lease = (await claimJob(db, "geo-worker", limits))!; expect(lease.tenantId).toBe(a.tenant.tenantId);
    const c = new AbortController(); let calls = 0;
    const result = await executeJob({ db, settings: limits, crawl: async (_url, options) => { calls++; expect(options.maxPages).toBe(limits.tenant.pagesPerScan); return context(geoFixture().pages); } }, lease, { signal: c.signal, abort: r => c.abort(r) });
    expect(result).toBe("completed"); expect(calls).toBe(1);
    const rows = await geoRepository(db, a.tenant).history(a.site); expect(rows).toHaveLength(1); first = rows[0].id;
    const row = await geoRepository(db, a.tenant).get(first); expect(row.result.sourceAuditId).toBe(source); expect(row.result.methodology.version).toBe(GEO_VERSION);
    const [job] = await db.select().from(s.jobs).where(eq(s.jobs.id, lease.jobId)); expect(job.state).toBe("completed");
  });
  it("keeps assessment reruns idempotent without any new network or usage", async () => {
    const before = await db.select().from(s.usageRecords);
    const r = await call(assessRoute.POST, "POST", "/api/beta/geo", a.cookie, { websiteId: a.site, tenantId: b.tenant.tenantId }); expect(r.status).toBe(200); expect((await r.json()).id).toBe(first);
    expect(await db.select().from(s.usageRecords)).toHaveLength(before.length);
  });
  it("denies another tenant and administrators access to customer assessments", async () => {
    for (const customer of [b, admin]) {
      expect((await call(getRoute.GET, "GET", `/api/beta/geo/${first}`, customer.cookie, undefined, String(first))).status).toBe(404);
      expect((await call(assessRoute.GET, "GET", `/api/beta/geo?website=${a.site}`, customer.cookie)).status).toBe(404);
      expect((await call(assessRoute.POST, "POST", "/api/beta/geo", customer.cookie, { websiteId: a.site })).status).toBe(404);
      for (const format of ["pdf", "json", "csv", "md", "fix"]) expect((await call(exportRoute.GET, "GET", `/api/beta/geo/${first}/export?format=${format}`, customer.cookie, undefined, String(first))).status).toBe(404);
    }
  });
  it("prevents cross-tenant and wrong-site references at the database boundary", async () => {
    const row = await geoRepository(db, a.tenant).get(first);
    await expect(db.insert(s.geoAssessments).values({ tenantId: b.tenant.tenantId, siteId: b.site, sourceAuditId: source, methodologyVersion: GEO_VERSION, result: row.result })).rejects.toThrow();
    const other = await tenantRepository(db, a.tenant).addWebsite("https://other.example.com", "Other");
    await expect(db.insert(s.geoAssessments).values({ tenantId: a.tenant.tenantId, siteId: other.id, sourceAuditId: source, methodologyVersion: GEO_VERSION, result: row.result })).rejects.toThrow();
  });
  it("isolates owner confirmations and appends a new assessment without rewriting history", async () => {
    const previous = (await geoRepository(db, a.tenant).get(first)).result;
    expect((await call(profileRoute.PUT, "PUT", `/api/beta/websites/${a.site}/geo-profile`, b.cookie, { name: "Stolen" }, String(a.site))).status).toBe(404);
    expect((await call(profileRoute.GET, "GET", `/api/beta/websites/${a.site}/geo-profile`, b.cookie, undefined, String(a.site))).status).toBe(404);
    const saved = await call(profileRoute.PUT, "PUT", `/api/beta/websites/${a.site}/geo-profile`, a.cookie, { name: "Ubuntu Boreholes", serviceArea: "Pretoria, Gauteng" }, String(a.site)); expect(saved.status).toBe(200);
    const res = await call(assessRoute.POST, "POST", "/api/beta/geo", a.cookie, { websiteId: a.site }); expect(res.status).toBe(200); second = (await res.json()).id; expect(second).not.toBe(first);
    expect((await geoRepository(db, a.tenant).get(first)).result).toEqual(previous);
    const current = (await geoRepository(db, a.tenant).get(second)).result; expect(current.profile.some(p => p.status === "owner confirmed")).toBe(true); expect(current.profileRevision).toBeGreaterThan(0);
  });
  it("supports owned comparison and blocks cross-tenant comparison", async () => {
    const res = await call(compareRoute.GET, "GET", `/api/beta/geo/compare?a=${first}&b=${second}`, a.cookie); expect(res.status).toBe(200); expect((await res.json()).profileChanged).toBe(true);
    expect((await call(compareRoute.GET, "GET", `/api/beta/geo/compare?a=${first}&b=${second}`, b.cookie)).status).toBe(404);
  });
  it.each(["json", "csv", "md", "pdf", "fix"])("renders owned %s reports with private headers", async format => {
    const r = await call(exportRoute.GET, "GET", `/api/beta/geo/${second}/export?format=${format}`, a.cookie, undefined, String(second)); expect(r.status).toBe(200); expect(r.headers.get("cache-control")).toBe("private, no-store"); const data = Buffer.from(await r.arrayBuffer()); expect(data.length).toBeGreaterThan(100); if (format === "pdf") expect(data.subarray(0, 5).toString()).toBe("%PDF-");
  });
  it("includes GEO in the existing SEO JSON report and private account export", async () => {
    const r = await call(seoExport.GET, "GET", `/api/beta/audits/${source}/export?format=json`, a.cookie, undefined, String(source)); expect(r.status).toBe(200); expect((await r.json()).geoReadiness.sourceAuditId).toBe(source);
    const all = await exportAccount(db, a.tenant); expect(all.geoAssessments.length).toBe(2); expect(all.geoProfiles.length).toBe(1); expect(JSON.stringify(all.geoAssessments)).not.toContain(b.tenant.tenantId);
    const other = await exportAccount(db, b.tenant); expect(other.geoAssessments).toHaveLength(0); expect(other.geoProfiles).toHaveLength(0);
  });
  it("covers GEO in the existing backup table discovery", async () => { const backup = await captureBackup(db); expect(backup.tables.find(t => t.name === "geo_assessments")?.rows).toHaveLength(2); expect(backup.tables.find(t => t.name === "geo_profiles")?.rows).toHaveLength(1); });
  it("never commits GEO for cancellation or stale leases", async () => {
    const audit = await tenantRepository(db, a.tenant, limits).enqueueAudit(a.site); const lease = (await claimJob(db, "cancel-worker", limits))!;
    await requestCancel(db, a.tenant.tenantId, audit.id); const abort = new AbortController();
    const result = await executeJob({ db, settings: limits, crawl: async () => context(geoFixture().pages) }, lease, { signal: abort.signal, abort: r => abort.abort(r) });
    expect(result).toBe("cancelled"); expect(await db.select().from(s.geoAssessments).where(eq(s.geoAssessments.sourceAuditId, audit.id))).toHaveLength(0);
    const secondAudit = await tenantRepository(db, a.tenant, limits).enqueueAudit(a.site); const stale = (await claimJob(db, "stale-worker", limits))!;
    await db.update(s.jobs).set({ leaseExpiresAt: new Date(Date.now() - 1000) }).where(eq(s.jobs.id, stale.jobId));
    await recoverExpiredJobs(db, { leaseMs: 100, backoffBaseMs: 0, backoffMaxMs: 0 });
    const fresh = (await claimJob(db, "recovery-worker", limits))!; expect(fresh.auditId).toBe(secondAudit.id); expect(fresh.fence).toBeGreaterThan(stale.fence);
    const c = new AbortController(); expect(await executeJob({ db, settings: limits, crawl: async () => context(geoFixture().pages) }, stale, { signal: c.signal, abort: r => c.abort(r) })).toBe("stale");
    expect(await db.select().from(s.geoAssessments).where(eq(s.geoAssessments.sourceAuditId, secondAudit.id))).toHaveLength(0);
    const recovered = new AbortController(); expect(await executeJob({ db, settings: limits, crawl: async () => context(geoFixture().pages) }, fresh, { signal: recovered.signal, abort: r => recovered.abort(r) })).toBe("completed");
    expect(await db.select().from(s.geoAssessments).where(eq(s.geoAssessments.sourceAuditId, secondAudit.id))).toHaveLength(1);
  });
  it("honours abort signals and admission crawl quotas", async () => {
    const audit = await tenantRepository(db, a.tenant, limits).enqueueAudit(a.site); const lease = (await claimJob(db, "abort-worker", limits))!;
    const c = new AbortController(); c.abort(new JobCancelledError()); let calls = 0;
    expect(await executeJob({ db, settings: limits, crawl: async () => { calls++; return context([]); } }, lease, { signal: c.signal, abort: r => c.abort(r) })).toBe("cancelled"); expect(calls).toBe(0);
    expect(await db.select().from(s.geoAssessments).where(eq(s.geoAssessments.sourceAuditId, audit.id))).toHaveLength(0);
    const settings = readLimitSettings({}); settings.tenant.auditsPerMonth = 0;
    await expect(tenantRepository(db, b.tenant, settings).enqueueAudit(b.site)).rejects.toThrow("Monthly audit limit");
  });
  it("throttles repeated assessments independently of provider budgets", async () => { for (let i = 0; i < 10; i++) expect((await call(assessRoute.POST, "POST", "/api/beta/geo", a.cookie, { websiteId: a.site })).status).toBe(200); expect((await call(assessRoute.POST, "POST", "/api/beta/geo", a.cookie, { websiteId: a.site })).status).toBe(429); });
  it("cascades account deletion without erasing other tenants", async () => {
    await deleteAccount(db, a.tenant);
    expect(await db.select().from(s.geoAssessments).where(eq(s.geoAssessments.tenantId, a.tenant.tenantId))).toHaveLength(0);
    expect(await db.select().from(s.geoProfiles).where(eq(s.geoProfiles.tenantId, a.tenant.tenantId))).toHaveLength(0);
    expect((await call(getRoute.GET, "GET", `/api/beta/geo/${first}`, a.cookie, undefined, String(first))).status).toBe(401);
    expect((await tenantRepository(db, b.tenant).listWebsites()).length).toBe(1);
  });
});
