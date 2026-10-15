// Controlled CPU/storage sample; no network, database or provider calls.
import { writeFileSync } from "node:fs";
import { analyseGeo } from "../src/lib/geo/engine";
import { renderGeoPdf } from "../src/lib/reports/pdf";
import { geoFixture } from "../tests/geo-fixtures";

async function main() {
  const rows = [];
  for (const count of [1, 25, 100]) {
    const input = geoFixture(); input.pages = Array.from({ length: count }, (_, i) => ({ ...structuredClone(input.pages[0]), url: `https://example.com/p${i}`, finalUrl: `https://example.com/p${i}`, depth: i ? 1 : 0 })); input.discoveredUrlCount = count;
    input.robots.content = "User-agent: *\n" + Array.from({ length: 1000 }, (_, i) => `Disallow: /private-${i}`).join("\n");
    const before = process.memoryUsage(); const started = performance.now(); const result = analyseGeo(input); const analysisMs = performance.now() - started;
    const pdfStarted = performance.now(); const pdf = await renderGeoPdf(result);
    rows.push({ controlledFixture: true, pages: count, robotsRules: 1000, analysisMs: Math.round(analysisMs), pdfMs: Math.round(performance.now() - pdfStarted), assessmentBytes: Buffer.byteLength(JSON.stringify(result)), pdfBytes: pdf.length, heapDeltaBytes: process.memoryUsage().heapUsed - before.heapUsed, note: "Synthetic local-business pages with duplicate text and deliberately disconnected links. Heap delta is process-level and not a peak-memory measurement." });
  }
  writeFileSync("docs/phase3a/evidence/resource-benchmark.json", JSON.stringify(rows, null, 2)); console.log(JSON.stringify(rows, null, 2));
}
main().catch(() => { console.error("Controlled benchmark failed"); process.exitCode = 1; });
