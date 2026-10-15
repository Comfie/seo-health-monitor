import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import type { SaasDb } from "@/lib/saas/db";
import { tenantRepository, ValidationError } from "@/lib/saas/repository";
import { AccessDeniedError, assertTenant, type TenantContext } from "@/lib/saas/tenant";
import { AuditStateError } from "@/lib/saas/audits";
import * as s from "@/lib/saas/schema";
import type { PageData, RobotsInfo } from "@/lib/audit/types";
import { analyseGeo, compareGeo, GEO_VERSION } from "./engine";
import type { ConfirmedProfile, GeoInput, ProfileField } from "./types";

export function validateProfile(value: unknown): ConfirmedProfile {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ValidationError("Enter a business profile object.");
  const allowed: ProfileField[] = ["name", "description", "offerings", "serviceArea", "contact", "about", "profiles", "experience"];
  const output: ConfirmedProfile = {};
  for (const [key, field] of Object.entries(value)) {
    if (!allowed.includes(key as ProfileField) || typeof field !== "string" || field.length > 1000) throw new ValidationError("Use recognised profile fields with at most 1,000 characters each.");
    output[key as ProfileField] = field.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  }
  return output;
}

/** Reconstruct only retained evidence; no implicit refetch or retroactive score assignment. */
export function retainedInput(audit: Pick<typeof s.audits.$inferSelect, "id" | "startUrl" | "completedAt" | "meta">, pages: PageData[], findings: GeoInput["seoFindings"]): GeoInput {
  const m = audit.meta ?? {}; const origin = typeof m.origin === "string" ? m.origin : new URL(audit.startUrl).origin;
  const r = m.robots as RobotsInfo | undefined;
  const robots: RobotsInfo = r ? { ...r, truncated: r.truncated ?? (r.content?.length === 5000 || r.content?.length === 20_000) } : { url: `${origin}/robots.txt`, status: null, found: false, sitemaps: [], blocksAllForGoogle: false, blocksAllForAll: false };
  const sitemap = m.sitemap as { found?: boolean } | undefined;
  return { sourceAuditId: audit.id, sourceCompletedAt: audit.completedAt!.toISOString(), origin, pages, robots, sitemapFound: sitemap?.found ?? null, discoveredUrlCount: typeof m.discoveredUrlCount === "number" ? m.discoveredUrlCount : pages.length, seoFindings: findings };
}

export function geoRepository(db: SaasDb, tenant: TenantContext) {
  const repo = tenantRepository(db, tenant);
  async function get(id: number) {
    await assertTenant(db, tenant);
    const [row] = await db.select().from(s.geoAssessments).where(and(eq(s.geoAssessments.tenantId, tenant.tenantId), eq(s.geoAssessments.id, id))).limit(1);
    if (!row) throw new AccessDeniedError();
    return row;
  }
  async function profile(siteId: number) {
    await repo.getWebsite(siteId);
    const [row] = await db.select().from(s.geoProfiles).where(and(eq(s.geoProfiles.tenantId, tenant.tenantId), eq(s.geoProfiles.siteId, siteId))).orderBy(desc(s.geoProfiles.id)).limit(1);
    return row ?? null;
  }
  return {
    get, profile,
    async history(siteId: number) {
      await repo.getWebsite(siteId);
      // Summary only: do not load up to 100 large evidence documents on every dashboard render.
      const rows = await db.select({ id: s.geoAssessments.id, sourceAuditId: s.geoAssessments.sourceAuditId, methodologyVersion: s.geoAssessments.methodologyVersion, profileRevision: s.geoAssessments.profileRevision, createdAt: s.geoAssessments.createdAt, score: sql<number | null>`(${s.geoAssessments.result}->>'score')::double precision`, coverage: sql<number>`(${s.geoAssessments.result}->>'coverage')::integer` }).from(s.geoAssessments)
        .where(and(eq(s.geoAssessments.tenantId, tenant.tenantId), eq(s.geoAssessments.siteId, siteId))).orderBy(desc(s.geoAssessments.createdAt), desc(s.geoAssessments.id)).limit(100);
      return rows;
    },
    async confirmProfile(siteId: number, value: unknown) {
      const fields = validateProfile(value); await repo.getWebsite(siteId);
      const [row] = await db.insert(s.geoProfiles).values({ tenantId: tenant.tenantId, siteId, confirmedBy: tenant.userId, fields }).returning();
      return row;
    },
    async assess(siteId: number, sourceAuditId?: number) {
      await repo.getWebsite(siteId);
      const [audit] = await db.select().from(s.audits).where(and(eq(s.audits.tenantId, tenant.tenantId), eq(s.audits.siteId, siteId), eq(s.audits.status, "completed"), sourceAuditId ? eq(s.audits.id, sourceAuditId) : undefined)).orderBy(desc(s.audits.completedAt), desc(s.audits.id)).limit(1);
      if (!audit?.completedAt) throw new AuditStateError("Run a website audit first so GEO can analyse its crawl evidence.");
      const p = await profile(siteId); const revision = p?.id ?? 0;
      const [existing] = await db.select().from(s.geoAssessments).where(and(eq(s.geoAssessments.tenantId, tenant.tenantId), eq(s.geoAssessments.sourceAuditId, audit.id), eq(s.geoAssessments.methodologyVersion, GEO_VERSION), eq(s.geoAssessments.profileRevision, revision))).limit(1);
      if (existing) return existing;
      const [pages, findings, snapshots] = await Promise.all([
        db.select({ data: s.pages.data }).from(s.pages).where(and(eq(s.pages.tenantId, tenant.tenantId), eq(s.pages.auditId, audit.id))).orderBy(s.pages.depth, s.pages.id).limit(100),
        db.select({ checkId: s.issues.checkId, url: s.issues.url, evidence: s.issues.evidence }).from(s.issues).where(and(eq(s.issues.tenantId, tenant.tenantId), eq(s.issues.auditId, audit.id))).limit(1000),
        db.select({ queries: s.searchSnapshots.topQueries }).from(s.searchSnapshots).where(and(eq(s.searchSnapshots.tenantId, tenant.tenantId), eq(s.searchSnapshots.siteId, siteId), eq(s.searchSnapshots.auditId, audit.id), eq(s.searchSnapshots.status, "ok"))).limit(1),
      ]);
      const result = analyseGeo({ ...retainedInput(audit, pages.map(p => p.data as unknown as PageData), findings), confirmed: p?.fields, profileRevision: revision,
        searchQueries: queryRows(snapshots[0]) });
      // The unique key makes parallel submissions idempotent; history is never updated.
      await db.insert(s.geoAssessments).values({ tenantId: tenant.tenantId, siteId, sourceAuditId: audit.id, methodologyVersion: GEO_VERSION, profileRevision: revision, result }).onConflictDoNothing();
      const [row] = await db.select().from(s.geoAssessments).where(and(eq(s.geoAssessments.tenantId, tenant.tenantId), eq(s.geoAssessments.sourceAuditId, audit.id), eq(s.geoAssessments.methodologyVersion, GEO_VERSION), eq(s.geoAssessments.profileRevision, revision)));
      if (!row) throw new AccessDeniedError();
      return row;
    },
    async compare(a: number, b: number) {
      const rows = await Promise.all([get(a), get(b)]);
      if (a === b || rows[0].siteId !== rows[1].siteId) throw new AuditStateError("Select two different assessments of the same website.");
      const [older, newer] = rows.sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime() || x.id - y.id);
      return { older: older.id, newer: newer.id, ...compareGeo(older.result, newer.result) };
    },
  };
}

/** Public, owner-authorised query rows only, never credentials or a new Google request. */
export function queryRows(analytics: unknown): { query: string; page?: string }[] {
  if (!analytics || typeof analytics !== "object") return [];
  const rows = (analytics as { queries?: unknown }).queries;
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 20).flatMap(r => r && typeof (r.query ?? r.key) === "string" ? [{ query: (r.query ?? r.key).slice(0, 300), ...(typeof r.page === "string" ? { page: r.page } : {}) }] : []);
}
