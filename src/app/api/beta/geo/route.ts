import { geoRepository } from "@/lib/geo/repository";
import { readGeoBody } from "@/lib/geo/http";
import { parseId, throttle } from "@/lib/saas/audit-http";
import { AuditStateError } from "@/lib/saas/audits";
import { ValidationError } from "@/lib/saas/repository";
import { betaJson, denied, withCustomer } from "@/lib/saas/server";

export async function GET(request: Request) {
  return withCustomer(request, async ({ runtime, tenant }) => {
    const site = parseId(new URL(request.url).searchParams.get("website")); if (!site) return denied();
    return betaJson(200, { assessments: await geoRepository(runtime.db, tenant).history(site) });
  });
}
export async function POST(request: Request) {
  return withCustomer(request, async ({ runtime, tenant }) => {
    const limited = await throttle(runtime, tenant, "geo-assess", 10, 60 * 60_000); if (limited) return limited;
    const parsed = await readGeoBody(request); if ("response" in parsed) return parsed.response;
    const body = parsed.value as Record<string, unknown>;
    if (!body || typeof body !== "object") return betaJson(400, { error: "Invalid request." });
    const site = parseId(String(body.websiteId)); if (!site) return denied();
    const source = body.sourceAuditId === undefined ? undefined : parseId(String(body.sourceAuditId));
    if (source === null) return denied();
    try {
      const row = await geoRepository(runtime.db, tenant).assess(site, source);
      return betaJson(200, { id: row.id, result: row.result });
    } catch (e) { if (e instanceof AuditStateError || e instanceof ValidationError) return betaJson(409, { error: e.message }); throw e; }
  });
}
