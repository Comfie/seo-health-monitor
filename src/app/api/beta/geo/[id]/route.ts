import { geoRepository } from "@/lib/geo/repository";
import { auditId, type IdContext } from "@/lib/saas/audit-http";
import { betaJson, denied, withCustomer } from "@/lib/saas/server";

export async function GET(request: Request, context: IdContext) {
  return withCustomer(request, async ({ runtime, tenant }) => {
    const id = await auditId(context); if (!id) return denied();
    const row = await geoRepository(runtime.db, tenant).get(id);
    return betaJson(200, { id: row.id, websiteId: row.siteId, result: row.result });
  });
}
