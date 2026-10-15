# Phase 3A — GEO Readiness

Development branch: `phase3a-geo-readiness`. Production baseline: `652d641762e6cef2fd5d5f08a32653cbb27db77d` (local main, fetched origin/main and Railway active deployment verified before edits). Working tree was clean. Baseline: 22 test files, 273 tests passed.

## Staged implementation

1. Deterministic, bounded analysis: crawler purposes, robots rules, entity observations, content, trust, schema and discoverability. Versioned scoring and coverage.
2. Additive `0006` migration: immutable assessment documents and append-only owner-confirmed profiles, composite tenant foreign keys. Reuse existing fenced audit completion; on-demand analysis reuses retained evidence.
3. Native customer dashboard, comparison, profile review, shared report utilities and provider-neutral Fix with AI. No paid model calls.
4. Isolated PostgreSQL fixtures, two-tenant route tests, SEO regression suite, typecheck, lint, production build, Railway smoke and responsive screenshots.
5. Review migration, backup/restore and rollback procedures; record tested commit. No production migration, merge, push or deployment without explicit approval.

Existing components reused: secure crawler and extraction, robots fetch, JSON-LD parsing, internal-link and SEO findings, tenant session guard, quotas, fenced worker transaction, PostgreSQL/Drizzle, PDFKit/report utilities, CSV escaping, Fix with AI untrusted-data sanitizer, customer navigation and UI components, account erasure cascades and encrypted backup engine.

See [methodology](geo-methodology.md), [check catalogue](geo-check-catalogue.md), [security/testing](security-and-testing.md), [deployment](deployment-and-rollback.md) and [limitations](limitations-and-future-work.md).

## Review handover

Implemented: native `/beta/geo` dashboard (unified `/geo` alias), 22 versioned checks, crawler access, evidence/provenance, owner-profile review, priorities, historical comparison, PDF/JSON/CSV/Markdown and deterministic Fix with AI. Existing website/dashboard navigation and SEO JSON/PDF reports are extended. Additive migration `0006_geo_readiness` is prepared, not applied live.

Final suite: **355 tests in 25 files**; TypeScript and ESLint pass. See security/testing for the local Turbopack IPC limitation, successful webpack build/smoke and remaining release gates. Production remains at the preserved baseline.

Screenshots: [desktop](evidence/geo-desktop.png), [restricted access](evidence/geo-restricted-desktop.png), [mobile](evidence/geo-mobile.png), [crawler evidence](evidence/geo-crawler-evidence-mobile.png), [comparison and exports](evidence/geo-comparison-and-exports.png). All UI data shown is synthetic.
