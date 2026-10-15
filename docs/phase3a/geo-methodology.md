# GEO methodology 1.0.0

**GEO Readiness Score — SEO Health Monitor's assessment** describes sampled website preparation. It does not measure or predict rankings, AI citations, mentions, recommendations, traffic or visibility share. Technical SEO health remains a separate assessment. No proprietary algorithm or Google E-E-A-T score is modelled.

## Guidance reviewed

- [Google AI features](https://developers.google.com/search/docs/appearance/ai-features): search crawlability, indexing and snippet controls remain relevant.
- [Google generative AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): useful content and sound SEO foundations; no special AI files or schema requirement.
- [Helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content): source transparency and usefulness inform interpretive assessments.
- [Structured-data policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): markup should reflect accessible content.
- [OpenAI crawlers](https://developers.openai.com/api/docs/bots): OAI-SearchBot, GPTBot and ChatGPT-User have distinct purposes.
- [Bing AI Performance](https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c) and [Bing's announcement](https://blogs.bing.com/webmaster/2026/2/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview/): observed citations require a different measurement source. No Bing performance integration is implemented.
- [Google robots specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec) and [crawler controls](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers) inform access-rule interpretation.

The Bing help pages were not fully readable through the browsing tool; the official announcement supplied additional context. None of these sources establishes that a check guarantees discovery or citation.

## Formula and coverage

There are 22 fixed checks, listed in the [catalogue](geo-check-catalogue.md). Weights are versioned constants in `src/lib/geo/engine.ts`:

| Dimension | Weight | Checks |
| --- | ---: | ---: |
| Access and discoverability | 30% | 6 |
| Business and entity clarity | 25% | 6 |
| Content usefulness and answerability | 20% | 3 |
| Factual support and transparency | 15% | 3 |
| Structured content accuracy | 10% | 4 |

For category `c`, let `A_c` be its applicable checks, including unknowns. Each has weight `category_weight / A_c`. A measured pass earns 1, a review earns 0.5, and a failure earns 0. The overall score is `100 × sum(earned measured weights) / sum(measured weights)`, rounded to the nearest integer. Category scores are measured-check averages. No measured checks means a null score, never zero or a fabricated pass.

Coverage is `100 × sum(measured weights) / sum(applicable category weights)`. Unknowns remain in the denominator. Not-applicable checks are disclosed individually and excluded; a category with no applicable checks has a null score and zero measured coverage, and is excluded from the overall denominator. A 100 score with low coverage is a partial assessment. Page sample counts are shown separately; check coverage is not the percentage of an entire website understood or of factual claims authenticated.

The inventory does not adaptively remove difficult checks. Interpretation can still be incomplete: for example, a known robots restriction is a measured observation even if other sampled paths are unknown; per-agent/path unknown counts remain visible. HTTP-only extraction, bounded samples and optional applicability are explicit limitations.

Every snapshot embeds the version, weights, check inventory and formula. A change to these or check semantics requires a new methodology version. Comparison checks the stored methodology, suppresses score deltas when it differs, and shows evidence, category and coverage changes. It also flags changes to owner-confirmed profile revisions. Disappeared observations are not automatically called resolved; the check must pass with the affected URL still sampled and no smaller page sample.

## Provenance and evidence

Findings have a stable check/URL key, category, priority, observation, URL evidence, explanation, action, effort estimate, measurement confidence, status and guidance. `verified` means an observable characteristic was measured, not that a claim on the website is true. `inferred` is an assessment requiring review. `unavailable` and `not applicable` never earn score points.

Business observations retain source URLs. Website statements, owner-confirmed assertions, inferred candidates, missing information and unavailable evidence remain distinct. Missing means not extracted from the complete sampled text, not proven absent from the entire site. Owner corrections are saved separately and cannot manufacture website evidence or directly improve site-content scores. Conflicting names are review candidates, not declarations of falsehood.

Topics are generated from observed offering candidates and up to 20 authorised retained Search Console queries. Generated questions are labelled suggested topics; lexical candidate-page matches require editorial review. No external search volume, demand or popularity is invented. The module makes no provider calls.

## Crawlers and publisher controls

Rules use case-insensitive exact product-token groups, combine repeated matching groups, fall back to `*` only when no specific group applies, and select the longest matching path rule with allow winning ties. Paths are case sensitive. Wildcards, terminal `$`, query strings, UTF-8 and percent-encoded unreserved characters are handled. A greedy wildcard matcher avoids regex backtracking on untrusted rules.

404/410 robots responses mean no restrictive rule was detected. Other unavailable/error responses, incomplete retained rules and uninspected origins are unknown. Results show the source URL, matching rule and line. Actual network access, CDN policy and crawler identity are not tested; no crawler identity is spoofed. GPTBot training opt-outs and Google-Extended controls do not lower the search-readiness score. ChatGPT-User is user-triggered and not applicable to indexing analysis.

Generic, Googlebot and Bingbot page controls are inspected; unsupported agent-specific headers are not interpreted as search controls. Noindex/nosnippet/none/max-snippet:0 findings require reviewing deliberate publishing choices. Data-nosnippet presence is retained as metadata but this release does not estimate the scope of excluded passages.
