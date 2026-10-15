import type { RobotsInfo } from "@/lib/audit/types";
import type { CrawlerAccess } from "./types";

const OPENAI = "https://developers.openai.com/api/docs/bots";
const GOOGLE = "https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers";
export const GEO_CRAWLERS = [
  { agent: "Googlebot", purpose: "search", guidance: GOOGLE },
  { agent: "Bingbot", purpose: "search", guidance: "https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0" },
  { agent: "OAI-SearchBot", purpose: "search", guidance: OPENAI },
  { agent: "GPTBot", purpose: "training", guidance: OPENAI },
  { agent: "ChatGPT-User", purpose: "user-triggered", guidance: OPENAI },
  { agent: "Google-Extended", purpose: "other AI control", guidance: GOOGLE },
] as const;

type Rule = { kind: "allow" | "disallow"; path: string; line: number };
type Group = { agents: string[]; rules: Rule[] };
const parsedCache = new WeakMap<RobotsInfo, Group[]>();

/** Greedy wildcard matching avoids regex backtracking on untrusted robots rules. */
function matches(pattern: string, value: string) {
  const end = pattern.endsWith("$"); const p = end ? pattern.slice(0, -1) : pattern + "*";
  let i = 0, j = 0, star = -1, mark = 0;
  while (j < value.length) {
    if (p[i] === "*") { star = i++; mark = j; }
    else if (i < p.length && p[i] === value[j]) { i++; j++; }
    else if (star >= 0) { i = star + 1; j = ++mark; }
    else return false;
  }
  while (p[i] === "*") i++;
  return i === p.length;
}
// RFC 9309: decode percent-encoded unreserved ASCII and encode non-ASCII octets.
function octets(value: string) {
  return value.replace(/[^\x00-\x7f]/gu, c => encodeURIComponent(c)).replace(/%[0-9a-f]{2}/gi, s => {
    const c = String.fromCharCode(parseInt(s.slice(1), 16));
    return /[a-z0-9._~-]/i.test(c) ? c : s.toUpperCase();
  });
}
function groups(content: string): Group[] {
  const all: Group[] = []; let current: Group | undefined; let hadRule = false;
  content.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.split("#")[0].trim(); const colon = line.indexOf(":");
    if (colon < 0) return;
    const key = line.slice(0, colon).trim().toLowerCase(); const val = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!current || hadRule) { current = { agents: [], rules: [] }; all.push(current); hadRule = false; }
      if (val) current.agents.push(val.toLowerCase());
    } else if (current && (key === "allow" || key === "disallow")) {
      hadRule = true;
      if (val.startsWith("/")) current.rules.push({ kind: key, path: val, line: i + 1 });
    }
  });
  return all;
}
export function crawlerAccess(info: RobotsInfo, url: string, crawler: typeof GEO_CRAWLERS[number]): CrawlerAccess {
  const base = { ...crawler, url, sourceUrl: info.url };
  if (crawler.purpose === "user-triggered") return { ...base, status: "Not applicable", rule: "User-initiated fetcher; robots.txt may not apply and this agent does not determine ChatGPT search inclusion." };
  if (new URL(url).origin !== new URL(info.url).origin) return { ...base, status: "Could not determine", rule: "No robots.txt evidence for this origin." };
  if ([404, 410].includes(info.status ?? 0) && !info.error) return { ...base, status: "No restrictive rule detected", rule: `robots.txt returned HTTP ${info.status}; no robots rules available.` };
  if (info.status !== 200 || info.error || info.content === undefined || info.truncated) return { ...base, status: "Could not determine", rule: info.error ?? "Complete robots.txt evidence is unavailable. HTTP, truncation or network restrictions require review." };
  let parsed = parsedCache.get(info);
  if (!parsed) { parsed = groups(info.content); parsedCache.set(info, parsed); }
  // Exact product-token matching; combine equally specific groups. Wildcard is fallback only.
  const exact = parsed.filter(g => g.agents.includes(crawler.agent.toLowerCase()));
  const selected = exact.length ? exact : parsed.filter(g => g.agents.includes("*"));
  const target = new URL(url); const path = octets(target.pathname + target.search);
  const applicable = selected.flatMap(g => g.rules.map(rule => ({ rule, agents: g.agents }))).filter(({ rule }) => {
    return matches(octets(rule.path), path);
  }).sort((a, b) => {
    const size = (r: Rule) => Buffer.byteLength(octets(r.path).replace(/\*|\$$/g, ""));
    return size(b.rule) - size(a.rule) || Number(b.rule.kind === "allow") - Number(a.rule.kind === "allow");
  });
  const match = applicable[0];
  if (!match) return { ...base, status: "No restrictive rule detected", rule: selected.length ? "No path-specific restriction matched in the applicable user-agent groups." : "No applicable user-agent group." };
  return { ...base, status: match.rule.kind === "allow" ? "Explicitly allowed" : "Explicitly disallowed", rule: `User-agent: ${exact.length ? crawler.agent : "*"}; ${match.rule.kind}: ${match.rule.path} (line ${match.rule.line}); longest match, allow wins ties.` };
}

export function assessCrawlers(info: RobotsInfo, urls: string[]) { return GEO_CRAWLERS.flatMap(c => urls.map(u => crawlerAccess(info, u, c))); }
