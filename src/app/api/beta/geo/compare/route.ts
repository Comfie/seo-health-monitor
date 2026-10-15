import { geoRepository } from "@/lib/geo/repository";
import { parseId } from "@/lib/saas/audit-http";
import { AuditStateError } from "@/lib/saas/audits";
import { betaJson, denied, withCustomer } from "@/lib/saas/server";
export async function GET(request: Request) {
  return withCustomer(request, async ({ runtime, tenant }) => {
    const p = new URL(request.url).searchParams; const a = parseId(p.get("a")), b = parseId(p.get("b"));
    if (!a || !b) return denied();
    try { return betaJson(200, await geoRepository(runtime.db, tenant).compare(a, b)); }
    catch (e) { if (e instanceof AuditStateError) return betaJson(409, { error: e.message }); throw e; }
  });
}
