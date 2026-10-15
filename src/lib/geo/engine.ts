import type { PageData } from "@/lib/audit/types";
import { assessCrawlers } from "./robots";
import type { ConfirmedProfile, GeoCategory, GeoCheck, GeoEvidence, GeoFinding, GeoInput, GeoOutcome, GeoResult, GeoTopic, ProfileField, ProfileObservation } from "./types";

export const GEO_VERSION = "1.0.0";
export const GEO_WEIGHTS = { access: 30, entity: 25, content: 20, trust: 15, schema: 10 } as const;
export const GEO_LABELS: Record<GeoCategory, string> = { access: "Access and discoverability", entity: "Business and entity clarity", content: "Content usefulness and answerability", trust: "Factual support and transparency", schema: "Structured content accuracy" };
export const GUIDANCE = {
  access: "https://developers.google.com/search/docs/appearance/ai-features",
  entity: "https://developers.google.com/search/docs/fundamentals/creating-helpful-content",
  content: "https://developers.google.com/search/docs/fundamentals/ai-optimization-guide",
  trust: "https://developers.google.com/search/docs/fundamentals/creating-helpful-content",
  schema: "https://developers.google.com/search/docs/appearance/structured-data/sd-policies",
};
const str = (x: unknown) => typeof x === "string" ? x.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 600) : "";
const norm = (x: string) => x.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const types = (item: Record<string, unknown>) => (Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]]).map(String);
const entities = (p: PageData) => p.extracted?.jsonLd.flatMap(b => b.valid ? b.items : []) ?? [];
const business = (x: Record<string, unknown>) => types(x).some(t => /Organization|LocalBusiness|Corporation|Store|Restaurant|Agency|Business|Dentist|Plumber|Lodging|Medical|Legal/i.test(t));
const text = (p: PageData) => p.extracted?.geo?.text ?? p.extracted?.bodyText ?? "";
const complete = (p: PageData) => !!p.extracted?.geo?.textComplete && !p.truncated && !p.extracted?.jsRendering.suspected;
const ev = (p: PageData, observation: string): GeoEvidence => ({ url: p.finalUrl, observation: observation.slice(0, 1500) });
const okUrl = (s: unknown) => { try { return ["https:", "http:"].includes(new URL(String(s)).protocol); } catch { return false; } };

/** Only documented search controls are interpreted; training/unknown agent headers are not. */
export function searchHeaderDirectives(header: string): string[] {
  let scope = "*"; const out: string[] = [];
  for (const part of header.slice(0, 8000).split(",")) {
    let directive = part.trim(); const prefix = /^([a-z][a-z0-9_-]*):\s*(.*)$/i.exec(directive);
    if (prefix && !["max-snippet", "max-image-preview", "max-video-preview", "unavailable_after"].includes(prefix[1].toLowerCase())) { scope = prefix[1].toLowerCase(); directive = prefix[2]; }
    if (["*", "googlebot", "bingbot"].includes(scope)) out.push(`${scope}: ${directive}`);
  }
  return out;
}

/** Observations only. Owner confirmation stays separate and never manufactures crawl evidence. */
export function extractProfile(pages: PageData[], confirmed: ConfirmedProfile = {}): ProfileObservation[] {
  const usable = pages.filter(p => p.status === 200 && p.extracted);
  const names: { value: string; evidence: GeoEvidence; status: ProfileObservation["status"] }[] = [];
  for (const p of usable) {
    for (const item of entities(p).filter(business)) if (str(item.name)) names.push({ value: str(item.name), evidence: ev(p, `Structured entity name: ${str(item.name)}`), status: "observed" });
    if (p.extracted?.og["og:site_name"]) names.push({ value: p.extracted.og["og:site_name"], evidence: ev(p, `og:site_name: ${p.extracted.og["og:site_name"]}`), status: "observed" });
  }
  const home = usable.find(p => p.depth === 0) ?? usable[0];
  if (!names.length && home?.extracted?.title) names.push({ value: home.extracted.title, evidence: ev(home, `Title candidate: ${home.extracted.title}`), status: "inferred awaiting confirmation" });
  const observed: Partial<Record<ProfileField, { value: string; evidence: GeoEvidence[]; status?: ProfileObservation["status"] }>> = {};
  if (names[0]) observed.name = { ...names[0], evidence: names.slice(0, 20).map(n => n.evidence) };
  if (home?.extracted?.geo?.introduction) observed.description = { value: home.extracted.geo.introduction, evidence: [ev(home, home.extracted.geo.introduction)] };
  const offerings = usable.flatMap(p => entities(p).filter(i => types(i).some(t => ["Service", "Product"].includes(t))).map(i => ({ value: str(i.name), evidence: ev(p, `Offering declared: ${str(i.name)}`) }))).filter(i => i.value);
  if (offerings.length) observed.offerings = { value: [...new Set(offerings.map(i => i.value))].slice(0, 10).join("; "), evidence: offerings.slice(0, 10).map(i => i.evidence) };
  else {
    const headings = usable.flatMap(p => p.extracted!.headings.filter(h => /service|product|consult|repair|drill|install|design|sell|supply|software|publication/i.test(h.text)).map(h => ({ value: h.text, evidence: ev(p, `Heading candidate: ${h.text}`) })));
    if (headings.length) observed.offerings = { value: headings.slice(0, 5).map(h => h.value).join("; "), evidence: headings.slice(0, 5).map(h => h.evidence), status: "inferred awaiting confirmation" };
    else {
      const candidate = usable.flatMap(p => (text(p).match(/[^.!?]*(?:provides?|offers?|sells?|suppl(?:y|ies)|specialis(?:e|es)|installs?|repairs?|drilling|services|products|publishes)[^.!?]*/gi) ?? []).slice(0, 2).map(value => ({ value: value.trim().slice(0, 300), evidence: ev(p, value.trim()) })))[0];
      if (candidate) observed.offerings = { value: candidate.value, evidence: [candidate.evidence], status: "inferred awaiting confirmation" };
    }
  }
  for (const p of usable) {
    const e = p.extracted!;
    if (!observed.contact && (e.emails.length || e.phoneNumbers.length || e.addressSnippets.length)) observed.contact = { value: [...e.emails, ...e.phoneNumbers, ...e.addressSnippets].slice(0, 6).join("; "), evidence: [ev(p, [...e.emails, ...e.phoneNumbers, ...e.addressSnippets].slice(0, 6).join("; "))] };
    if (!observed.about && /\/(about|our-story|company)(\/|$|[-?])/i.test(new URL(p.finalUrl).pathname)) observed.about = { value: p.finalUrl, evidence: [ev(p, "About/company page was fetched.")] };
    const area = text(p).match(/[^.!?]*(?:serv(?:e|es|ing|ice area)|areas? covered|operat(?:e|ing) in)[^.!?]*/i)?.[0]?.trim();
    if (!observed.serviceArea && area) observed.serviceArea = { value: area.slice(0, 300), evidence: [ev(p, area)], status: "inferred awaiting confirmation" };
    const experience = text(p).match(/[^.!?]*(?:since (?:19|20)\d{2}|\d+ years? (?:of )?experience)[^.!?]*/i)?.[0]?.trim();
    if (!observed.experience && experience) observed.experience = { value: experience.slice(0, 300), evidence: [ev(p, `Unverified website claim: ${experience}`)] };
    const links = e.links.filter(l => !l.internal && /linkedin.com|facebook.com|instagram.com|youtube.com/i.test(l.href));
    if (!observed.profiles && links.length) observed.profiles = { value: links.slice(0, 5).map(l => l.href).join("; "), evidence: links.slice(0, 5).map(l => ev(p, `Publicly linked profile; ownership unverified: ${l.href}`)) };
  }
  return (["name", "description", "offerings", "serviceArea", "contact", "about", "profiles", "experience"] as ProfileField[]).map(field => {
    const o = observed[field];
    return { field, value: o?.value ?? null, status: o ? o.status ?? "observed" : usable.length && usable.every(complete) ? "missing" : "unavailable", evidence: o?.evidence ?? [] };
  }).flatMap(o => confirmed[o.field] ? [o, { field: o.field, value: confirmed[o.field]!, status: "owner confirmed" as const, evidence: [] }] : [o]);
}

export function questionCoverage(pages: PageData[], profile: ProfileObservation[], queries: GeoInput["searchQueries"] = []): GeoTopic[] {
  const offering = profile.find(o => o.field === "offerings" && o.value)?.value?.split(";")[0]?.slice(0, 100);
  const suggestions: { question: string; intent: GeoTopic["intent"]; pattern: RegExp }[] = offering ? [
    { question: `What does ${offering} include?`, intent: "Informational", pattern: /includ|how .* works|process|example|use case/i },
    { question: `How is pricing for ${offering} determined?`, intent: "Commercial", pattern: /pric|cost|quot|estimate|fee/i },
    { question: `What are the options and limitations for ${offering}?`, intent: "Comparison", pattern: /compar|versus|alternative|limitation|suitable|option/i },
    { question: `How can I order or enquire about ${offering}?`, intent: "Transactional", pattern: /order|buy|enquir|book|contact|checkout/i },
  ] : [];
  if (offering && profile.some(o => o.field === "serviceArea" && o.value)) suggestions.push({ question: `Which areas are served for ${offering}?`, intent: "Local", pattern: /serving|service area|areas covered|deliver/i });
  const output: GeoTopic[] = suggestions.map(s => {
    const candidates = pages.filter(p => s.pattern.test(text(p)));
    return { question: s.question, intent: s.intent, label: "Suggested topic", evidence: candidates.slice(0, 4).map(p => ev(p, text(p).match(new RegExp(`.{0,60}(?:${s.pattern.source}).{0,100}`, "i"))?.[0] ?? "Topic wording found; owner must review relevance.")), candidatePages: candidates.slice(0, 5).map(p => p.finalUrl), coverage: candidates.length ? "Candidate answer found" : "Review coverage" };
  });
  for (const q of queries.slice(0, 20)) {
    if (!str(q.query)) continue;
    const tokens = norm(q.query).split(" ").filter(t => t.length > 2);
    const candidates = pages.filter(p => tokens.length > 0 && tokens.every(t => norm(text(p)).includes(t)));
    output.push({ question: str(q.query), intent: /price|cost/i.test(q.query) ? "Commercial" : /near|where/i.test(q.query) ? "Local" : /vs|compare/i.test(q.query) ? "Comparison" : /buy|book|order/i.test(q.query) ? "Transactional" : "Informational", label: "Observed Search Console query", evidence: [{ url: q.page ?? "Search Console", observation: "Observed in the connected account's retained Search Console snapshot; no volume estimate generated." }], candidatePages: candidates.slice(0, 5).map(p => p.finalUrl), coverage: candidates.length ? "Candidate answer found" : "Review coverage" });
  }
  return output;
}

/** Fixed check inventory; unknown stays in coverage denominator, optional NA is disclosed. */
export function scoreGeo(checks: GeoCheck[], weights: Record<GeoCategory, number> = GEO_WEIGHTS) {
  const categories = Object.fromEntries(Object.entries(weights).map(([c]) => {
    const all = checks.filter(x => x.category === c); const applicable = all.filter(x => x.outcome !== "not applicable");
    const measured = applicable.filter(x => x.score !== null && ["verified", "inferred"].includes(x.status));
    return [c, { label: GEO_LABELS[c as GeoCategory], score: measured.length ? Math.round(measured.reduce((s, x) => s + x.score!, 0) / measured.length * 100) : null, coverage: applicable.length ? Math.round(measured.length / applicable.length * 100) : 0, measured: measured.length, applicable: applicable.length, total: all.length }];
  })) as GeoResult["categories"];
  const active = (Object.keys(weights) as GeoCategory[]).filter(c => categories[c].applicable > 0);
  // Weight each check by its share of the dimension, so partial coverage cannot hide difficult checks.
  const measuredWeight = active.reduce((sum, c) => sum + weights[c] * categories[c].measured / categories[c].applicable, 0);
  const applicableWeight = active.reduce((sum, c) => sum + weights[c], 0);
  const earned = active.reduce((sum, c) => sum + weights[c] / categories[c].applicable * checks.filter(x => x.category === c && x.score !== null && ["verified", "inferred"].includes(x.status)).reduce((s, x) => s + x.score! * 100, 0), 0);
  return { categories, score: measuredWeight ? Math.round(earned / measuredWeight) : null, coverage: applicableWeight ? Math.round(measuredWeight / applicableWeight * 100) : 0 };
}

export function analyseGeo(input: GeoInput, now = new Date()): GeoResult {
  const pages = input.pages.slice(0, 100); const html = pages.filter(p => p.status === 200 && p.extracted);
  const readable = html.filter(p => !p.extracted!.jsRendering.suspected && !p.truncated);
  const allComplete = html.length > 0 && html.every(complete);
  const profile = extractProfile(pages, input.confirmed); const checks: GeoCheck[] = [];
  function add(id: string, category: GeoCategory, title: string, outcome: GeoOutcome, evidence: GeoEvidence[], action: string, why: string, opts: Partial<Pick<GeoCheck, "status" | "confidence" | "priority" | "effort">> = {}) {
    checks.push({ id, category, title, outcome, evidence: evidence.slice(0, 100), action, why, guidance: GUIDANCE[category], score: outcome === "pass" ? 1 : outcome === "fail" ? 0 : outcome === "review" ? 0.5 : null, confidence: "high", priority: "medium", effort: "low", ...opts, status: outcome === "unknown" ? "unavailable" : outcome === "not applicable" ? "not applicable" : opts.status ?? "verified" });
  }
  const outcome = (bad: unknown[], available = html.length > 0): GeoOutcome => bad.length ? "review" : available ? "pass" : "unknown";
  const crawlers = assessCrawlers(input.robots, [...new Set([input.origin + "/", ...pages.map(p => p.finalUrl)])].slice(0, 100));
  const search = crawlers.filter(c => c.purpose === "search");
  const blocked = search.filter(c => c.status === "Explicitly disallowed");
  add("crawler-access", "access", "Search crawler rules", blocked.length ? "review" : search.some(c => c.status === "Could not determine") ? "unknown" : "pass", (blocked.length ? blocked : search).map(c => ({ url: c.url, observation: `${c.agent}: ${c.status}; ${c.rule}; source ${c.sourceUrl}` })), "Review whether the observed search restrictions are intentional. Preserve deliberate training opt-outs and private paths.", "Robots permissions affect automatic discovery but do not prove network access.", { priority: "high" });
  const directives = html.flatMap(p => {
    const e = p.extracted!; const values = e.geo ? Object.entries(e.geo.directives).filter(([agent]) => ["robots", "googlebot", "bingbot"].includes(agent)).map(([agent, value]) => `${agent}: ${value}`) : [e.metaRobots ?? ""];
    if (p.xRobotsTag) values.push(...searchHeaderDirectives(p.xRobotsTag).map(value => `X-Robots-Tag: ${value}`));
    return values.filter(v => /\b(noindex|nosnippet|none)\b|max-snippet\s*:\s*0\b/i.test(v)).map(v => ev(p, v));
  });
  add("search-directives", "access", "Index and snippet controls", outcome(directives), directives.length ? directives : html.map(p => ev(p, "No noindex/nosnippet/none/max-snippet:0 observed in retained directives.")), "Check the scope and purpose of each directive before changing it. Keep restrictions on private or intentionally excluded pages.", "Search indexing and snippet controls can restrict search use of page content.");
  const errors = pages.filter(p => p.status === null || p.status >= 400);
  add("http-access", "access", "HTTP accessibility", errors.length ? "fail" : pages.length ? "pass" : "unknown", (errors.length ? errors : pages).map(p => ev(p, `HTTP ${p.status ?? "unavailable"}${p.fetchError ? "; fetch failed" : ""}`)), "Resolve unintended HTTP errors and broken entry pages; confirm availability from the intended audience's network.", "Visitors and crawlers need reachable pages.", { priority: "high" });
  const render = html.filter(p => p.extracted!.jsRendering.suspected || p.truncated);
  add("html-readable", "access", "Readable HTML evidence", outcome(render), (render.length ? render : html).map(p => ev(p, p.truncated ? "Response was truncated." : p.extracted!.jsRendering.suspected ? p.extracted!.jsRendering.reasons.join(" ") : "Readable text extracted from HTTP HTML.")), "Verify important content in a rendered browser and Search Console. Consider server rendering where it benefits visitors and reliable discovery.", "This HTTP crawler cannot execute JavaScript; this finding does not prove invisibility to search engines.");
  const links = html.filter(p => p.depth > 0 && !html.some(q => q.extracted!.links.some(l => l.internal && [p.url, p.finalUrl].includes(l.href))));
  add("internal-discovery", "access", "Internal page discovery", outcome(links), (links.length ? links : html).map(p => ev(p, `Discovery source: ${p.source}; depth ${p.depth}${links.includes(p) ? "; no internal inbound link in this sample" : ""}`)), "Link useful pages from relevant navigation or supporting content. Review the sample before treating a page as orphaned.", "Internal links help visitors find supporting information.", { status: html.length ? "inferred" : "unavailable", confidence: "medium" });
  const technical = (input.seoFindings ?? []).filter(f => ["tech-canonical", "tech-broken-links", "tech-redirects", "tech-sitemap", "tech-index-status"].includes(f.checkId));
  add("seo-discovery", "access", "Canonical, link and sitemap evidence", technical.length ? "review" : input.seoFindings && input.sitemapFound !== null ? "pass" : "unknown", technical.length ? technical.flatMap(f => f.evidence.map(observation => ({ url: f.url, observation: `${f.checkId}: ${observation}` }))) : [{ url: input.origin, observation: `Sitemap observed: ${input.sitemapFound ?? "unavailable"}; original SEO findings reused without network requests.` }], "Review the original SEO findings and align canonical URLs, redirects and useful internal links. A sitemap is helpful but optional.", "Consistent discovery signals help locate the intended source.");
  for (const [field, title] of [["name", "Identifiable business name"], ["description", "Clear business introduction"], ["offerings", "Products or services explained"], ["contact", "Business contact information"]] as const) {
    const o = profile.find(o => o.field === field && o.status !== "owner confirmed")!;
    add(`entity-${field}`, "entity", title, o.value ? o.status === "inferred awaiting confirmation" ? "review" : "pass" : allComplete ? "review" : "unknown", o.evidence.length ? o.evidence : html.map(p => ev(p, `No ${field} extracted from inspected HTML; absence applies only to this sample.`)), `Review and add factual ${field} information where useful to visitors. Confirm extracted facts in the business profile.`, "Clear identity and offerings help visitors understand the source.", { status: o.status === "inferred awaiting confirmation" ? "inferred" : o.status === "unavailable" ? "unavailable" : "verified", confidence: "medium" });
  }
  const nameEvidence = html.flatMap(p => entities(p).filter(business).filter(i => str(i.name)).map(i => ({ name: str(i.name), id: str(i["@id"]) || "primary", evidence: ev(p, `Entity ${str(i["@id"]) || "primary"}: ${str(i.name)}`) })));
  const sameIdConflict = nameEvidence.some(a => nameEvidence.some(b => a.id === b.id && norm(a.name) !== norm(b.name)));
  const confirmedName = input.confirmed?.name;
  const ownerConflict = !!confirmedName && nameEvidence.some(n => norm(n.name) !== norm(confirmedName));
  add("entity-consistency", "entity", "Business identity consistency", sameIdConflict || ownerConflict ? "review" : nameEvidence.length ? "pass" : "unknown", [...nameEvidence.map(n => n.evidence), ...(confirmedName ? [{ url: "Owner-confirmed profile", observation: `Account owner confirmed: ${confirmedName}` }] : [])], "Review potentially different entities, trading names and outdated markup with the owner; align only facts that refer to the same business.", "Differences may be legitimate; automated analysis cannot declare a business claim false.", { status: nameEvidence.length ? "inferred" : "unavailable", confidence: "medium" });
  const hasLocal = html.some(p => entities(p).some(i => types(i).some(t => /LocalBusiness|Store|Restaurant|Plumber/.test(t))));
  const area = profile.find(o => o.field === "serviceArea" && o.status !== "owner confirmed");
  add("service-area", "entity", "Service-area clarity where applicable", !hasLocal ? "not applicable" : area?.value ? "pass" : allComplete ? "review" : "unknown", area?.evidence.length ? area.evidence : html.map(p => ev(p, "Local-business markup observed, but no service-area description extracted.")), "Confirm whether this is a local service business. Describe actual cities, provinces or delivery areas where relevant; a postal address alone is not a service area.", "Applicable service areas help customers assess suitability. Online-only businesses need no invented locality.", hasLocal && area?.value ? { status: "inferred", confidence: "medium" } : {});
  const headings = readable.filter(p => !p.extracted!.headings.some(h => norm(h.text) && !/^(home|welcome|untitled|page)$/.test(norm(h.text))));
  add("descriptive-headings", "content", "Descriptive page headings", outcome(headings, readable.length > 0), (headings.length ? headings : readable).map(p => ev(p, `Headings: ${p.extracted!.headings.map(h => h.text).join(" | ") || "none extracted"}`)), "Use headings that explain the page's purpose where they help readers. No exact heading format or count is required.", "Descriptive headings support scanning and interpretation.", { status: readable.length ? "inferred" : "unavailable", confidence: "medium" });
  const intros = readable.filter(p => p.extracted!.geo && !p.extracted!.geo.introduction);
  add("page-context", "content", "Page introductions and context", outcome(intros, readable.length > 0 && readable.every(p => !!p.extracted!.geo)), (intros.length ? intros : readable).map(p => ev(p, p.extracted!.geo?.introduction || "No paragraph introduction retained; other formats may be appropriate.")), "Review whether each page clearly explains its purpose and offering. Keep concise pages concise when they already satisfy users.", "Context matters more than page length or keyword density.", { status: readable.length ? "inferred" : "unavailable", confidence: "medium" });
  const duplicates = readable.filter((p, i) => readable.slice(0, i).some(q => p.extracted!.contentHash === q.extracted!.contentHash && p.finalUrl !== q.finalUrl));
  add("duplicate-content", "content", "Repeated page content", outcome(duplicates, readable.length > 0), (duplicates.length ? duplicates : readable).map(p => ev(p, `Visible-text fingerprint: ${p.extracted!.contentHash}${duplicates.includes(p) ? "; same text occurs on another sampled URL" : ""}`)), "Check whether duplicates are intentional; consolidate redundant pages or provide useful, factual distinctions. Do not mass-generate pages.", "Repeated pages can make it harder to choose a useful source.");
  const articles = html.filter(p => entities(p).some(i => types(i).some(t => /Article|BlogPosting|NewsArticle/.test(t))));
  const unattributed = articles.filter(p => !p.extracted!.geo?.author && !entities(p).some(i => !!i.author));
  add("article-attribution", "trust", "Article attribution", !articles.length ? "not applicable" : unattributed.length ? "review" : "pass", (unattributed.length ? unattributed : articles).map(p => ev(p, `Author: ${p.extracted!.geo?.author || (entities(p).some(i => !!i.author) ? "declared in markup; verify visible attribution" : "not extracted")}`)), "Where relevant, identify the actual author or responsible organisation and explain supported expertise. Never invent biographies.", "Attribution helps readers assess responsibility; this is not required on every service page.", { status: articles.length ? "inferred" : "not applicable", confidence: "medium" });
  const timeSensitive = articles.filter(p => /latest|current|today|\b20\d{2}\b/i.test(text(p)));
  const undated = timeSensitive.filter(p => !p.extracted!.geo?.dates.length && !entities(p).some(i => i.datePublished || i.dateModified));
  add("time-transparency", "trust", "Dates on time-sensitive articles", !timeSensitive.length ? "not applicable" : timeSensitive.some(p => !p.extracted!.geo) ? "unknown" : outcome(undated), (undated.length ? undated : timeSensitive).map(p => ev(p, `Visible time elements: ${p.extracted!.geo?.dates.join(", ") || "none"}; publication markup checked. Date authenticity is unverified.`)), "Show accurate publication or review dates where relevant. Review factual currency; do not change dates to imply freshness.", "Dates can help readers interpret time-sensitive information; old content is not automatically outdated.", { confidence: "medium" });
  const claims = readable.flatMap(p => (text(p).match(/[^.!?]*(?:\b\d+(?:\.\d+)?%|certified|accredited|guaranteed|award-winning)[^.!?]*/gi) ?? []).slice(0, 3).map(claim => ({ p, claim })));
  const unsupported = claims.filter(({ p }) => !p.extracted!.geo?.references.length);
  add("claim-support", "trust", "Support for specific factual claims", !claims.length ? "not applicable" : claims.some(c => !c.p.extracted!.geo) ? "unknown" : outcome(unsupported), (unsupported.length ? unsupported : claims).map(({ p, claim }) => ev(p, `Website claim (not authenticated): ${claim}. Public external references: ${p.extracted!.geo?.references.length ?? "unavailable"}. Internal or offline evidence may exist.`)), "Ask the owner to substantiate specific claims with accessible evidence where appropriate. Review linked sources; a link does not authenticate a claim.", "The presence or absence of references does not establish truth or falsity.", { status: claims.length ? "inferred" : "not applicable", confidence: "low" });
  const schemaPages = html.filter(p => p.extracted!.jsonLd.length);
  const invalid = schemaPages.filter(p => p.extracted!.jsonLd.some(b => !b.valid));
  add("schema-syntax", "schema", "JSON-LD syntax", !schemaPages.length ? "not applicable" : invalid.length ? "fail" : "pass", (invalid.length ? invalid : schemaPages).map(p => ev(p, p.extracted!.jsonLd.map(b => b.valid ? `Parsed JSON-LD: ${b.types.join(", ")}` : `Invalid JSON-LD: ${b.error}`).join("; "))), "Repair invalid JSON-LD and validate the resulting markup against the actual page content.", "Invalid JSON cannot reliably describe the content to parsers.");
  const incomplete = schemaPages.filter(p => p.extracted!.jsonLd.some(b => !!b.error || b.items.some(i => types(i).some(t => /Organization|Business|Product|Service|Article|WebSite|WebPage|BreadcrumbList|FAQPage/.test(t)) && ((!i.name && !i.headline && !i.itemListElement && !i.mainEntity) || types(i).some(t => ["Product", "Service"].includes(t)) && !str(i.description)))));
  add("schema-fields", "schema", "Structured data completeness", !schemaPages.length ? "not applicable" : outcome(incomplete), (incomplete.length ? incomplete : schemaPages).map(p => ev(p, p.extracted!.jsonLd.map(b => b.error || `Types: ${b.types.join(", ")}; bounded field checks only.`).join("; "))), "Review relevant names, descriptions and type-specific properties using official validators. Add only properties supported by the page. Schema is optional.", "This is a limited structural check, not full schema.org or rich-result validation.", { confidence: "medium" });
  const mismatches = schemaPages.flatMap(p => entities(p).filter(i => business(i) || types(i).some(t => ["Product", "Service", "Article", "FAQPage"].includes(t))).flatMap(i => {
    const name = str(i.name || i.headline); const bad = name && !norm(text(p)).includes(norm(name));
    const description = str(i.description); const tokens = norm(description).split(" ").filter(t => t && !["a", "an", "the", "of", "to", "and", "for", "in"].includes(t));
    const descriptionMismatch = tokens.length > 0 && !tokens.every(t => norm(text(p)).includes(t));
    const questions = types(i).includes("FAQPage") && Array.isArray(i.mainEntity) ? i.mainEntity.slice(0, 20).flatMap(q => q && typeof q === "object" && "name" in q ? [str(q.name)] : []).filter(q => q && !norm(text(p)).includes(norm(q))) : [];
    return [bad ? ev(p, `Markup name/headline: ${name}; not matched in retained readable HTML${complete(p) ? "." : " (incomplete text; cannot establish mismatch)."}`) : null, descriptionMismatch ? ev(p, `Markup description has unmatched wording: ${description}. This lexical assessment requires owner review${complete(p) ? "." : "; retained text is incomplete."}`) : null, ...questions.map(q => ev(p, `FAQ markup question not found in retained readable text: ${q}. Only mark up questions actually answered on this page.`))].filter((e): e is GeoEvidence => !!e);
  }));
  add("schema-visible", "schema", "Structured data matches visible information", !schemaPages.length ? "not applicable" : mismatches.length ? allComplete ? "review" : "unknown" : "pass", mismatches.length ? mismatches : schemaPages.map(p => ev(p, "Checked available business, product, service and article names against readable text; other claims are not validated.")), "Review unmatched markup against visible content; account for abbreviations, related entities and incomplete text. Never invent content to match unsupported schema.", "Structured data should accurately describe information users can access.", { status: schemaPages.length && (allComplete || !mismatches.length) ? "inferred" : schemaPages.length ? "unavailable" : "not applicable", confidence: "medium" });
  const badRefs = schemaPages.flatMap(p => entities(p).flatMap(i => [i.url, i["@id"]].filter(v => {
    if (v === undefined) return false;
    const value = v && typeof v === "object" && "@id" in v ? (v as Record<string, unknown>)["@id"] : v;
    if (typeof value !== "string" || /[\s\u0000-\u001f]/.test(value)) return true;
    try { return !okUrl(new URL(value, p.finalUrl).href); } catch { return true; }
  }).map(v => ev(p, `Entity URL/@id requires review: ${str(v) || typeof v}`))));
  add("schema-references", "schema", "Entity URLs and references", !schemaPages.length ? "not applicable" : outcome(badRefs), badRefs.length ? badRefs : schemaPages.map(p => ev(p, "Basic URL/@id shape checked; referenced entities are not fetched.")), "Use resolvable, consistent entity identifiers. Review legitimate relative identifiers before editing.", "Consistent references reduce ambiguity; remote contexts and URLs are never fetched.");
  const findings: GeoFinding[] = checks.filter(c => ["review", "fail"].includes(c.outcome)).flatMap(c => {
    const grouped = new Map<string, string[]>(); for (const e of c.evidence) grouped.set(e.url, [...(grouped.get(e.url) ?? []), e.observation]);
    return [...grouped].map(([url, observations]) => ({ ...c, evidence: c.evidence.filter(e => e.url === url), key: `${c.id}:${url}`, url, observation: observations.join(" ") }));
  }).sort((a, b) => ({ high: 0, medium: 1, low: 2 }[a.priority] - { high: 0, medium: 1, low: 2 }[b.priority]));
  return {
    format: "seo-health-monitor-geo", analysedAt: now.toISOString(), sourceAuditId: input.sourceAuditId, sourceCompletedAt: input.sourceCompletedAt, origin: input.origin,
    methodology: { version: GEO_VERSION, weights: { ...GEO_WEIGHTS }, checkIds: checks.map(c => c.id), formula: "Each applicable check has equal weight within its category. Score = 100 × earned measured weight / measured weight. Coverage = measured weight / applicable weight × 100. Unknown stays in coverage denominator; NA is disclosed and excluded. Pass=1, review=0.5, fail=0." },
    profileRevision: input.profileRevision ?? 0, scoreLabel: "GEO Readiness Score — SEO Health Monitor's assessment", ...scoreGeo(checks),
    checks, findings, crawlers, profile, topics: questionCoverage(html, profile, input.searchQueries), pagesMeasured: readable.length, pagesSampled: pages.length, discoveredUrlCount: input.discoveredUrlCount,
    limitations: ["Readiness is an assessment of sampled evidence, not AI ranking, citation probability, visibility share or a guarantee of recommendations.", "HTTP crawler only; JavaScript, CDN/firewall rules, login gates and actual crawler reachability are not verified.", "Extracted text, metadata, profiles, reviews, testimonials and claims are untrusted observations; authenticity and factual correctness are not established.", "No word-count, keyword-density, FAQ or llms.txt requirement. Missing optional schema is not a penalty.", "Suggested topics are heuristics, not verified search demand or search-volume estimates. Candidate matches need editorial review.", `Sample: ${pages.length} pages of ${input.discoveredUrlCount} discovered URLs; content and link observations are bounded. ${allComplete ? "Retained HTML text complete for sampled HTML pages." : "Some HTML text is missing, truncated, historical or unavailable; negative observations are limited."}`],
  };
}

export function compareGeo(older: GeoResult, newer: GeoResult) {
  const sameMethodology = JSON.stringify(older.methodology) === JSON.stringify(newer.methodology);
  const measurable = (r: GeoResult, id: string) => r.checks.some(c => c.id === id && ["pass", "review", "fail"].includes(c.outcome));
  const old = new Set(older.findings.map(f => f.key)); const next = new Set(newer.findings.map(f => f.key));
  const resolved = older.findings.filter(f => !next.has(f.key) && measurable(newer, f.id) && newer.checks.find(c => c.id === f.id)?.outcome === "pass" && newer.crawlers.some(c => c.url === f.url) && newer.pagesSampled >= older.pagesSampled);
  return { sameMethodology, scoreDelta: sameMethodology && older.score !== null && newer.score !== null ? newer.score - older.score : null,
    coverageDelta: newer.coverage - older.coverage, profileChanged: older.profileRevision !== newer.profileRevision,
    newIssues: newer.findings.filter(f => !old.has(f.key)), resolvedIssues: resolved,
    noLongerMeasured: older.findings.filter(f => !next.has(f.key) && !resolved.some(r => r.key === f.key)),
    categories: (Object.keys(GEO_WEIGHTS) as GeoCategory[]).map(category => ({ category, older: older.categories[category], newer: newer.categories[category] })),
    changes: newer.checks.flatMap(c => { const before = older.checks.find(b => b.id === c.id); return before && (before.outcome !== c.outcome || JSON.stringify(before.evidence) !== JSON.stringify(c.evidence)) ? [{ id: c.id, title: c.title, before: before.outcome, after: c.outcome, evidence: c.evidence }] : []; }),
    explanation: sameMethodology ? "Check outcomes and evidence changes explain the score movement. Review coverage, sampled URLs, evidence timestamps and owner-profile changes alongside the score; absent evidence is not a resolved issue." : "Methodologies differ. Scores are not directly compared. Compare observations and coverage separately." };
}
