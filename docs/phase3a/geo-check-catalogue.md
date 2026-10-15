# Implemented GEO checks

All observations apply to retained sampled evidence. Interpretive checks use `inferred` status and medium/low confidence; their recommendations require review. Missing optional schema, FAQs and llms.txt are not defects. No page fails because of its length.

| ID | Dimension | Observation and limits |
| --- | --- | --- |
| crawler-access | Access | Search-agent rules for Googlebot, Bingbot and OAI-SearchBot across sampled paths. GPTBot, ChatGPT-User and Google-Extended reported separately. Deliberate restrictions need review, not automatic removal. |
| search-directives | Access | Retained generic/Googlebot/Bingbot meta controls and scoped X-Robots-Tag search restrictions. Unsupported training-agent headers excluded. |
| http-access | Access | Observed HTTP errors or unavailable fetches; no impersonation or firewall bypass. |
| html-readable | Access | HTTP text extraction, truncation and existing rendering-suspicion evidence. Does not assert invisibility to rendering engines. |
| internal-discovery | Access | Inbound links within the sample and existing discovery depth/source. Potential isolation is an assessment, not proof of site-wide orphaning. |
| seo-discovery | Access | Original canonical, redirect, broken-link, sitemap and available Search Console indexing findings reused. No repeated network request. A sitemap is optional. |
| entity-name | Entity | Organisation/local-business markup or public site-name metadata; title fallback awaits confirmation. |
| entity-description | Entity | Retained paragraph introduction; extraction absence is scoped to the sample. |
| entity-offerings | Entity | Product/Service declarations, heading candidates or service/commerce sentence candidates; heuristics await owner confirmation. |
| entity-contact | Entity | Existing email, phone and address extraction. Supports South African address wording without assuming all businesses are local. |
| entity-consistency | Entity | Different names for the same declared entity, and differences against an owner-confirmed name. Trading names and separate entities require review. |
| service-area | Entity | Applicable when recognised local-business markup is observed. Looks for actual service-area wording, not an assumed area based on a postal address. |
| descriptive-headings | Content | Presence of meaningful heading text; no mandatory heading count or format. |
| page-context | Content | Paragraph context retained during extraction. Alternative formats may be appropriate; no word-count threshold. |
| duplicate-content | Content | Matching visible-text hashes at different sampled URLs. Intentional duplicates require review before consolidation. |
| article-attribution | Trust | Responsible author/organisation for recognised article markup. Service pages do not automatically require author biographies. |
| time-transparency | Trust | Publication/date metadata on articles with time-sensitive wording. Does not infer staleness or authenticate dates. |
| claim-support | Trust | Specific numerical/accreditation/guarantee claims and whether public external references were extracted. Does not establish truth or source relevance; internal/offline evidence can exist. |
| schema-syntax | Schema | JSON-LD parses successfully. Invalid JSON is distinguished from optional absence. |
| schema-fields | Schema | Context/type diagnostics, basic identifying fields and Product/Service descriptions. This is limited structural validation, not a complete schema.org or rich-result validator. |
| schema-visible | Schema | Business/product/service/article names, description wording and FAQ questions compared to retained readable text. Lexical differences require review; incomplete evidence remains unknown. |
| schema-references | Schema | Basic URL/@id shape, relative references and URL reference objects. Remote contexts/entities are never fetched; graph-wide resolution is not claimed. |

Relevant schema types include Organization/local-business forms, WebSite, WebPage, Service, Product, Article, BreadcrumbList and FAQPage. Type-specific validation is deliberately limited. Markup presence is not a rich-result or citation guarantee.

## Additional unscored information

Extracted public profile links (ownership unverified), about-page URLs, claimed experience/history (authenticity unverified), service areas, owner assertions, possible question topics, public source links, navigation URLs and data-nosnippet presence. These observations do not become fabricated expertise, authenticity or AI-visibility scores.

## Finding priority

Search restrictions and HTTP access failures are high priority; other measured or interpretive corrections default to medium. Findings are ordered by priority and preserve check/URL evidence. Confidence and estimated effort are shown separately. Fix with AI includes verified corrective observations only, and explicitly excludes inferred findings pending owner review.
