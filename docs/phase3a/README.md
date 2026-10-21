# Phase 3A — GEO Readiness

## Production deployment — 21 October 2026

**Deployed after explicit owner approval.** Both existing Railway services run `405c3d1c48e03659be842570cb7101051e956783`; production migration `0006` and live HTTPS/worker/GEO smoke checks passed. See the [deployment receipt](production-deployment.md), including fresh backup, data-integrity evidence and production screenshots. The release-validation section below records the pre-deployment decision.

## Release validation — 20–21 October 2026

**GO for owner approval; production remains unchanged.** See the [release verification report](release-verification.md) for the backup, PostgreSQL 18 migration rehearsal, Linux Turbopack evidence and exact deployment/rollback plan.

Exact tested application revision: **`1a071fa3a227cb9525349d6957da9adfb69e40f2`**. Subsequent branch changes contain validation helpers, documentation and evidence only. Both active Railway services still use preserved production revision `652d641762e6cef2fd5d5f08a32653cbb27db77d`.

- Fresh consistent backup over a direct remote PostgreSQL TLS connection; private archive restored twice on isolated native PostgreSQL 18. All 28 table fingerprints matched. No Docker was used.
- Actual production ledger verified as `0000`–`0005`. Pending `0006` upgrades both restored copies without changing existing records; failure rollback, repeatability, restricted-role grants and composite ownership constraints pass.
- Default **Linux Turbopack build**, standalone smoke and production-dependency worker startup/SIGTERM pass.
- **355 regression tests**, **18 repeated native PostgreSQL behavioral tests** and **49 standalone HTTP/worker assertions** pass. TypeScript and ESLint pass. Existing screenshots reviewed; browser/edge/provider testing limits are explicit in the report.
- Reports, profile confirmation, comparison, tenant denial and account export/deletion pass against synthetic accounts. An actual one-page public crawl completes through the independent Linux worker with zero paid provider usage.

No live migration, merge, push or deployment is authorised. Approval must cover the reviewed revision, operator migration and both existing Railway services. Validation evidence is under [`evidence/release-validation/`](evidence/release-validation/).

## Implementation baseline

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

Implementation suite: **355 tests in 25 files**; TypeScript and ESLint pass. The original Mac Turbopack IPC limitation and webpack validation are preserved in the implementation evidence. The later [release verification](release-verification.md) establishes default Turbopack success on Linux and closes the backup/PG18 gates. Production remains at the preserved baseline.

Screenshots: [desktop](evidence/geo-desktop.png), [restricted access](evidence/geo-restricted-desktop.png), [mobile](evidence/geo-mobile.png), [crawler evidence](evidence/geo-crawler-evidence-mobile.png), [comparison and exports](evidence/geo-comparison-and-exports.png). All UI data shown is synthetic.
