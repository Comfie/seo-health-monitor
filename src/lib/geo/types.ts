import type { Confidence, Effort, PageData, RobotsInfo } from "@/lib/audit/types";

export type GeoCategory = "access" | "entity" | "content" | "trust" | "schema";
export type GeoStatus = "verified" | "inferred" | "unavailable" | "not applicable";
export type GeoOutcome = "pass" | "review" | "fail" | "unknown" | "not applicable";
export type GeoEvidence = { url: string; observation: string };
export type GeoCheck = {
  id: string; category: GeoCategory; title: string; status: GeoStatus; outcome: GeoOutcome;
  evidence: GeoEvidence[]; why: string; action: string; confidence: Confidence; effort: Effort;
  priority: "high" | "medium" | "low"; guidance: string; score: number | null;
};
export type GeoFinding = GeoCheck & { key: string; url: string; observation: string };
export type ProfileField = "name" | "description" | "offerings" | "serviceArea" | "contact" | "about" | "profiles" | "experience";
export type ConfirmedProfile = Partial<Record<ProfileField, string>>;
export type ProfileObservation = { field: ProfileField; value: string | null; status: "observed" | "owner confirmed" | "inferred awaiting confirmation" | "missing" | "unavailable"; evidence: GeoEvidence[] };
export type GeoPageEvidence = {
  version: 1; text: string; textComplete: boolean; introduction: string;
  author: string | null; dates: string[]; references: { url: string; text: string }[];
  navigation: string[]; directives: Record<string, string>; dataNosnippet: boolean;
};
export type CrawlerAccess = {
  agent: string; purpose: "search" | "training" | "user-triggered" | "other AI control";
  url: string; sourceUrl: string; status: "Explicitly allowed" | "Explicitly disallowed" | "No restrictive rule detected" | "Could not determine" | "Not applicable";
  rule: string; guidance: string;
};
export type GeoTopic = { question: string; intent: "Informational" | "Commercial" | "Local" | "Comparison" | "Transactional"; label: "Suggested topic" | "Observed Search Console query"; evidence: GeoEvidence[]; candidatePages: string[]; coverage: "Candidate answer found" | "Review coverage" };
export type GeoInput = {
  sourceAuditId: number; sourceCompletedAt: string; origin: string; pages: PageData[]; robots: RobotsInfo;
  sitemapFound: boolean | null; discoveredUrlCount: number; confirmed?: ConfirmedProfile; profileRevision?: number;
  seoFindings?: { checkId: string; url: string; evidence: string[] }[];
  searchQueries?: { query: string; page?: string }[];
};
export type GeoResult = {
  format: "seo-health-monitor-geo"; analysedAt: string; sourceAuditId: number; sourceCompletedAt: string; origin: string;
  methodology: { version: string; weights: Record<GeoCategory, number>; checkIds: string[]; formula: string };
  profileRevision: number; scoreLabel: string; score: number | null; coverage: number;
  categories: Record<GeoCategory, { label: string; score: number | null; coverage: number; measured: number; applicable: number; total: number }>;
  checks: GeoCheck[]; findings: GeoFinding[]; crawlers: CrawlerAccess[]; profile: ProfileObservation[]; topics: GeoTopic[];
  pagesMeasured: number; pagesSampled: number; discoveredUrlCount: number; limitations: string[];
};
