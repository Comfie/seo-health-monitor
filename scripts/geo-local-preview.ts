// Disposable local fixtures only. Never reads a PostgreSQL URL or production credentials.
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { hashPassword } from "better-auth/crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { saasSchema as s } from "../src/lib/saas/db";
import { analyseGeo, GEO_VERSION } from "../src/lib/geo/engine";
import { analyseAudit, buildAuditMeta, pageRow } from "../src/lib/audit/pipeline";
import { context } from "../tests/helpers";
import { geoFixture } from "../tests/geo-fixtures";

async function main() {
  const root = resolve(tmpdir(), `seo-geo-preview-${randomUUID()}`); mkdirSync(root, { mode: 0o700 });
  const client = new PGlite(resolve(root, "db")); const db = drizzle(client, { schema: s });
  await migrate(db, { migrationsFolder: "drizzle-saas" });
  const credentials: { email: string; password: string; siteIds: number[] }[] = [];
  for (const [n, label] of [[1, "Alice"], [2, "Bob"]] as const) {
    const userId = randomUUID(), tenantId = randomUUID(), password = randomBytes(24).toString("hex") + "!Aa", email = `geo-${label.toLowerCase()}@example.com`;
    await db.insert(s.user).values({ id: userId, email, name: `${label} Preview`, emailVerified: true });
    await db.insert(s.account).values({ id: randomUUID(), accountId: userId, userId, providerId: "credential", password: await hashPassword(password) });
    await db.insert(s.tenants).values({ id: tenantId, name: `${label} synthetic tenant`, personalUserId: userId, websiteLimit: 10 });
    await db.insert(s.memberships).values({ tenantId, userId, role: "owner" });
    const siteIds: number[] = [];
    for (const kind of (n === 1 ? ["local", "store", "publisher", "restricted", "contradictory"] : ["local"]) as Parameters<typeof geoFixture>[0][]) {
      const [site] = await db.insert(s.sites).values({ tenantId, host: `${kind}.example.com`, displayName: `${kind === "local" ? "Ubuntu Boreholes" : kind} (synthetic fixture)`, displayUrl: "https://example.com/" }).returning(); siteIds.push(site.id);
      for (let revision = 0; revision < 2; revision++) {
        const input = geoFixture(kind); if (revision === 0) input.robots = { ...input.robots, content: "User-agent: *\nDisallow: /\nUser-agent: GPTBot\nDisallow: /" };
        const at = new Date(Date.now() - (1 - revision) * 86_400_000); const crawl = context(input.pages, { robots: input.robots }); const seo = analyseAudit(crawl);
        const meta = buildAuditMeta(crawl, { results: [], skipped: "Not called for synthetic preview" }, seo.local, { pagespeedKeyConfigured: false, limits: { maxPages: 25, pagespeedPages: 0 } });
        const [audit] = await db.insert(s.audits).values({ tenantId, siteId: site.id, inputUrl: "https://example.com/", startUrl: "https://example.com/", status: "completed", meta, overallScore: seo.scores.overall, categoryScores: seo.scores.categories, counts: { ...seo.counts }, pagesScanned: input.pages.length, completedAt: at, createdAt: at }).returning();
        for (const p of input.pages) await db.insert(s.pages).values({ tenantId, auditId: audit.id, ...pageRow(p) });
        const result = analyseGeo({ ...input, sourceAuditId: audit.id, sourceCompletedAt: at.toISOString() }, at);
        await db.insert(s.geoAssessments).values({ tenantId, siteId: site.id, sourceAuditId: audit.id, methodologyVersion: GEO_VERSION, result, createdAt: at });
      }
    }
    credentials.push({ email, password, siteIds });
  }
  await client.close();
  writeFileSync(resolve(root, "credentials.json"), JSON.stringify(credentials), { mode: 0o600, flag: "wx" });
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "development", PHASE2_ENABLED: "true", PHASE2_UNIFIED: "true", PHASE2_DATABASE_URL: `pglite://${resolve(root, "db")}`, PHASE2_ORIGIN: "http://localhost:3063", APP_URL: "http://localhost:3063", APP_SECRET: randomBytes(32).toString("hex"), PHASE2_AUTH_SECRET: randomBytes(32).toString("hex"), AUTH_PASSWORD: randomBytes(24).toString("hex"), AUTH_DISABLED: "false", EMAIL_TRANSPORT: "log", PHASE2_REGISTRATION: "closed", PHASE2_WORKER: "off", DATABASE_PATH: resolve(root, "unused.sqlite"), ANTHROPIC_API_KEY: "", PAGESPEED_API_KEY: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", PHASE2_GOOGLE_CLIENT_ID: "", PHASE2_GOOGLE_CLIENT_SECRET: "", PHASE2_GOOGLE_TOKEN_SECRET: "" };
  console.log(`Disposable preview ready: ${root}\nOpen http://localhost:3063/beta/geo. Local credentials remain in credentials.json; no external email or API calls.`);
  if (process.argv.includes("--serve")) {
    const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", "3063"], { env, stdio: "inherit" });
    process.once("SIGINT", () => child.kill("SIGINT")); process.once("SIGTERM", () => child.kill("SIGTERM"));
    child.on("exit", code => { process.exitCode = code ?? 0; });
  }
}
main().catch(error => { console.error(error instanceof Error ? error.name : "Preview setup failed"); process.exitCode = 1; });
