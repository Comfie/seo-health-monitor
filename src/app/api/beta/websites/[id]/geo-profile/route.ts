import { geoRepository } from "@/lib/geo/repository";
import { readGeoBody } from "@/lib/geo/http";
import { auditId, throttle, type IdContext } from "@/lib/saas/audit-http";
import { ValidationError } from "@/lib/saas/repository";
import { betaJson, denied, withCustomer } from "@/lib/saas/server";
export async function GET(request: Request, context: IdContext) {
  return withCustomer(request, async ({ runtime, tenant }) => {
    const id = await auditId(context); if (!id) return denied();
    const row = await geoRepository(runtime.db, tenant).profile(id);
    return betaJson(200, { revision: row?.id ?? 0, fields: row?.fields ?? {} });
  });
}
export async function PUT(request: Request, context: IdContext) {
  return withCustomer(request, async ({ runtime, tenant }) => {
    const id = await auditId(context); if (!id) return denied();
    const limited = await throttle(runtime, tenant, "geo-profile", 20, 60 * 60_000); if (limited) return limited;
    const parsed = await readGeoBody(request); if ("response" in parsed) return parsed.response;
    try {
      const row = await geoRepository(runtime.db, tenant).confirmProfile(id, parsed.value);
      return betaJson(200, { revision: row.id, fields: row.fields });
    } catch (e) { if (e instanceof SyntaxError || e instanceof ValidationError) return betaJson(400, { error: e instanceof ValidationError ? e.message : "Invalid JSON." }); throw e; }
  });
}
