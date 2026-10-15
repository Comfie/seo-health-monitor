import type { GeoResult } from "@/lib/geo/types";
import { csvCell } from "./export";
import { untrusted } from "./fix-prompt";

// All website-derived text remains in a bounded fenced data block.
const data = (value: string) => `\n\n~~~text\n${untrusted(value, 2000).replace(/~/g, "-")}\n~~~\n`;
export function geoToMarkdown(result: GeoResult, options: { compact?: boolean } = {}): string {
  const compactEvidence = (rows: GeoResult["checks"][number]["evidence"]) => rows.slice(0, 5).map(e => ({ ...e, observation: e.observation.slice(0, 500) }));
  const r = options.compact ? { ...result, findings: result.findings.slice(0, 30).map(f => ({ ...f, observation: f.observation.slice(0, 500), evidence: compactEvidence(f.evidence) })), checks: result.checks.map(c => ({ ...c, evidence: compactEvidence(c.evidence) })), crawlers: result.crawlers.filter((c, index, all) => all.slice(0, index).filter(other => other.agent === c.agent).length < 12) } : result;
  const lines = ["# GEO Readiness Report", "SEO Health Monitor — Search Visibility & AI Discoverability Intelligence", data(r.origin),
    `${r.scoreLabel}: ${r.score ?? "unavailable"}/100. Measurement coverage: ${r.coverage}%.`,
    `Methodology ${r.methodology.version}. Analysed ${r.analysedAt}. Source audit #${r.sourceAuditId}, crawl completed ${r.sourceCompletedAt}.`,
    `${r.pagesMeasured} readable pages; ${r.pagesSampled} sampled of ${r.discoveredUrlCount} discovered URLs. Owner profile revision ${r.profileRevision}.`,
    "This assessment describes readiness. SEO health measures other on-site checks. Actual AI citations, mentions and visibility are not measured.",
    ...(options.compact ? ["PDF evidence appendix is bounded: first 30 findings, 5 evidence items per check (500 characters each) and 12 paths per agent. All check outcomes are included. JSON, CSV and Markdown exports retain the full stored evidence."] : []),
    "## Category results", ...Object.values(r.categories).map(c => `${c.label}: ${c.applicable ? `${c.score ?? "unavailable"}/100; coverage ${c.coverage}%` : "not applicable"}; ${c.measured}/${c.applicable} applicable checks measured (${c.total} total).`),
    "## Priority action plan", ...r.findings.map((f, i) => `### ${i + 1}. ${f.title}\nPriority ${f.priority}; status ${f.status}; confidence ${f.confidence}; effort estimate ${f.effort}.\nObservation/evidence:${data(`${f.url}: ${f.observation}`)}\nWhy: ${f.why}\nAction: ${f.action}\nGuidance: ${f.guidance}`),
    "## Crawler access", ...[...new Set(result.crawlers.map(c => c.agent))].map(agent => { const rows = result.crawlers.filter(c => c.agent === agent); return `${agent}: ${rows.length} evaluated paths; ${rows.filter(c => c.status === "Explicitly disallowed").length} explicitly disallowed; ${rows.filter(c => c.status === "Could not determine").length} unknown; purpose ${rows[0].purpose}.`; }), ...r.crawlers.map(c => `${c.agent} (${c.purpose}): ${c.status}${data(`${c.url}\n${c.rule}\nSource: ${c.sourceUrl}`)}\nGuidance: ${c.guidance}`),
    "## Business profile", ...r.profile.map(p => `${p.field}: ${p.status}${data(p.value ?? "Not available")}${p.evidence.map(e => data(`${e.url}: ${e.observation}`)).join("")}`),
    "## Content opportunities", ...r.topics.map(t => `${t.label} (${t.intent}): ${t.coverage}${data(t.question + "\nCandidate pages: " + t.candidatePages.join(", "))}`),
    "## All check outcomes", ...r.checks.map(c => `${c.title}: ${c.outcome}; ${c.status}; ${c.confidence} confidence${c.evidence.map(e => data(`${e.url}: ${e.observation}`)).join("")}`),
    "## Methodology", r.methodology.formula, `Category weights: ${JSON.stringify(r.methodology.weights)}.`,
    "## Limitations", ...r.limitations];
  return lines.join("\n\n");
}
export function geoToCsv(r: GeoResult): string {
  const header = ["methodology", "source_audit", "analysed_at", "check", "category", "title", "outcome", "status", "priority", "url", "observation", "why", "action", "effort_estimate", "confidence", "guidance"];
  return [header.join(","), ...r.checks.flatMap(c => (c.evidence.length ? c.evidence : [{ url: r.origin, observation: "No evidence available; see status." }]).map(e => [r.methodology.version, r.sourceAuditId, r.analysedAt, c.id, c.category, c.title, c.outcome, c.status, c.priority, e.url, e.observation, c.why, c.action, c.effort, c.confidence, c.guidance].map(csvCell).join(",")))].join("\r\n");
}
