import { geoRepository } from "@/lib/geo/repository";
import { geoToCsv, geoToMarkdown } from "@/lib/reports/geo";
import { buildGeoFixPrompt } from "@/lib/reports/fix-prompt";
import { renderGeoPdf } from "@/lib/reports/pdf";
import { auditId, download, throttle, type IdContext } from "@/lib/saas/audit-http";
import { betaJson, denied, withCustomer } from "@/lib/saas/server";

export const maxDuration = 60;
export async function GET(request: Request, context: IdContext) {
  return withCustomer(request, async ({ runtime, tenant }) => {
    const id = await auditId(context); if (!id) return denied();
    const row = await geoRepository(runtime.db, tenant).get(id);
    const limited = await throttle(runtime, tenant, "geo-export", 60, 10 * 60_000); if (limited) return limited;
    const params = new URL(request.url).searchParams; const format = params.get("format") ?? "json";
    const base = `geo-readiness-${id}`;
    if (format === "json") return new Response(JSON.stringify(row.result, null, 2), { headers: download("application/json; charset=utf-8", `${base}.json`) });
    if (format === "csv") return new Response("\uFEFF" + geoToCsv(row.result), { headers: download("text/csv; charset=utf-8", `${base}.csv`) });
    if (format === "md") return new Response(geoToMarkdown(row.result), { headers: download("text/markdown; charset=utf-8", `${base}.md`) });
    if (format === "fix") return new Response(buildGeoFixPrompt(row.result, params.get("provider") ?? undefined), { headers: download("text/markdown; charset=utf-8", `${base}-fix.md`) });
    if (format === "pdf") return new Response(new Uint8Array(await renderGeoPdf(row.result)), { headers: download("application/pdf", `${base}.pdf`) });
    return betaJson(400, { error: "Use json, csv, md, pdf or fix." });
  });
}
