# Limits, costs and extension points

Phase 3A assesses readable, sampled evidence. It does not inspect private AI ranking systems, run prompt-based visibility sampling, observe citations or authenticate business claims. Good readiness does not guarantee discovery, recommendations, rich results or traffic.

## Analysis limitations

- HTTP crawling does not execute JavaScript or verify official bot reachability through a CDN/firewall. Existing rendering heuristics require browser/Search Console review.
- Sample limits, excluded/private pages, robots failures and truncated text restrict conclusions. Historical SEO pages retain only short text and may lack new GEO metadata. On-demand assessment explicitly analyses those retained observations and reports reduced coverage; migration never adds scores to old audits.
- Business names and fields can be trading names, separate entities or metadata-only statements. Owner assertions stay separate. South African wording is supported, but locality is not imposed on every business.
- Headings, introductions and offering extraction are deterministic heuristics. A concise or unconventional page may answer its purpose well. Topic coverage uses lexical candidates, not semantic demand research. Case studies, testimonials, experience, dates, profiles and external references are not authenticated.
- JSON-LD checks cover syntax and limited structure/content consistency. They do not implement complete schema.org type/property validation, resolve every graph reference, fetch remote contexts, compare all prices/addresses, or replace official validators. FAQ checks inspect declared question visibility; full accepted-answer equivalence is future work.
- Time-sensitive wording/date presence does not establish staleness. Contradictory general factual claims need human review. Data-nosnippet passage scope and every proprietary search directive are not modelled.
- History is bounded to the latest 100 summaries per website in the UI. Snapshots are never rewritten by new assessments, but existing account/site/audit deletion and audit-retention policies can remove their related records. New code deliberately adds no automatic destructive retention scheduler.
- PDFs use a disclosed bounded evidence appendix (30 findings, 5 evidence entries/check, 12 paths/agent). Full stored evidence remains in JSON/CSV/Markdown. Browser checks used local development; Linux Docker and hosted PostgreSQL 18 release rehearsal remain operator release gates.

## Resource and operational costs

No new subscription, paid API or model call. New audits reuse their existing crawl and authorised Search Console collection. Reanalysis uses stored data and no network. Crawl page, request-size, quota, concurrency, cancellation and fencing controls remain in force.

GEO adds bounded extraction metadata (up to 8,000 text characters/page, 600 introduction characters, small lists), robots retention up to the existing 500 KB fetch cap rather than the historical 5 KB stored snippet, one assessment JSON document per source/methodology/profile revision and optional owner-profile versions. The supporting audit index adds ordinary PostgreSQL index/storage overhead. Rate limits constrain repeated reanalysis/profile/export requests. Reports are rendered on demand and not persistently duplicated as PDF files.

Measured controlled samples from [resource-benchmark.json](evidence/resource-benchmark.json):

| Pages | Robots rules | Analysis | Assessment JSON | PDF render |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1,000 | 22 ms | 24.6 KB | 129 ms |
| 25 | 1,000 | 208 ms | 168.5 KB | 266 ms |
| 100 | 1,000 | 573 ms | 549.2 KB | 271 ms |

These are synthetic development-machine observations, not production latency/memory guarantees or worst-case bounds. Heap deltas are process-level, not peak usage. Public 1–3-page analyses took 1–57 ms after crawl completion. Monitor PostgreSQL growth and Railway CPU/memory at real usage; larger content and many rules can cost more. No monetary infrastructure estimate is invented.

## Future integration boundaries

Versioned result documents, stable finding keys, source audit IDs, immutable application snapshots and provenance provide extension points. Phase 3B can attach separately sourced observations of AI mentions/citations or authorised Bing AI Performance data with their own sampling methodology; never relabel this readiness score as observed visibility. Provider API access and cost controls would need separate design and approval.

Phase 3C can add GA4, Business Profile, conversion/CRM metrics and broader competitor intelligence as separately authorised sources. Phase 3D can relate changed evidence and business outcomes over time. None is implemented here. A future methodology can expand schema validation, content semantics and rendering support only with explicit measured coverage and a new version where results change meaning.
