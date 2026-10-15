// Read-only public crawls, no database, PageSpeed or AI calls. Run with react-server condition.
import { writeFileSync } from "node:fs";
import { crawlSite } from "../src/lib/crawler/crawl";
import { analyseGeo } from "../src/lib/geo/engine";

async function main() {
  const targets = process.argv.slice(2); if (!targets.length || targets.length > 3) throw new Error("Supply one to three public URLs.");
  const results = [];
  for (const url of targets) {
    const started = Date.now();
    try {
      const crawl = await crawlSite(url, { maxPages: 3, concurrency: 1, timeoutMs: 8000, maxBytes: 1_000_000, maxLinkChecks: 3 });
      const analysisStarted = performance.now();
      const result = analyseGeo({ sourceAuditId: 0, sourceCompletedAt: new Date().toISOString(), origin: crawl.origin, pages: crawl.pages, robots: crawl.robots, sitemapFound: crawl.sitemap.found, discoveredUrlCount: crawl.discoveredUrlCount });
      results.push({ inputUrl: url, source: "actual public HTTP crawl", at: result.analysedAt, elapsedMs: Date.now() - started, analysisMs: Math.round(performance.now() - analysisStarted), result });
    } catch (error) { results.push({ inputUrl: url, source: "attempted public HTTP crawl", elapsedMs: Date.now() - started, error: error instanceof Error ? error.message : "Unavailable" }); }
  }
  writeFileSync("docs/phase3a/evidence/public-validation.json", JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.map(r => ({ url: r.inputUrl, source: r.source, elapsedMs: r.elapsedMs, ...(r.result ? { pages: r.result.pagesSampled, findings: r.result.findings.length, coverage: r.result.coverage, analysisMs: r.analysisMs } : { error: r.error }) })), null, 2));
}
main().catch(() => { console.error("Public validation failed before a report was recorded."); process.exitCode = 1; });
