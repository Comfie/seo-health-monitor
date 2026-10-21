# Phase 3A production deployment — 21 October 2026

**DEPLOYED AND VERIFIED.** The owner explicitly approved deployment after reviewing the release handover. The existing unified application and independent worker both run **`405c3d1c48e03659be842570cb7101051e956783`** from `main`.

| Component | Production result |
| --- | --- |
| Web deployment | `ed6d93fb-4893-4d34-809d-96dcdd1dbbb3`, SUCCESS |
| Worker deployment | `2c06519c-14a0-4db7-8bdf-5e0b274cb868`, SUCCESS |
| Deployment success observed | 2026-10-21 06:11:52 UTC |
| PostgreSQL ledger | 7 migrations; `0006_geo_readiness` applied |
| Public HTTPS readiness | `/api/health` → 200, `{"ok":true}` |
| Worker | New worker started with Search Console configuration ready; recent heartbeat |
| Queue / operational failures | No active jobs or database/worker/audit/Google refresh failure events at the final integrity check |

## Backup and migration

Immediately before migration, a fresh consistent backup and deletion ledger were taken directly from the remote Railway PostgreSQL service. No local Docker command was used and no hosting configuration was changed.

```text
Private archive: ~/secure/backups/geo-phase3a-2026-10-21T06-05-04-424Z/production.dump
Verified at:     2026-10-21 06:05:38 UTC
Size:            215778 bytes
SHA-256:         39c98777577b0a20edd6fe9ab40c451e1edc9c94f231c8488a71455e6577c32a
```

The custom-format archive and deletion ledger remain outside the repository, with the previously documented private permissions and TLS limitations. All 28 source tables / 413 rows and the six-entry migration history were captured in one snapshot. The preceding release rehearsal had already restored production snapshots twice on PostgreSQL 18.

The approved confirmed-target `check → migrate → check` workflow ran as the **`postgres` operator**, with bounded lock/statement timeouts. Existing migration hashes matched the repository; only `0006` was pending. No audit jobs were active during the migration window. The ledger advanced **6 → 7**; all inspected original-table fingerprints and counts remained identical. GEO tables were initially empty, with the expected composite ownership foreign keys and indexes.

The production `seo_app` login inherited DML and sequence permissions on both new tables. It remains non-superuser, cannot create roles/databases and cannot CREATE in `public`. No role grants, Google/auth credentials, quotas or worker-concurrency settings were changed.

Only after these checks passed was `main` fast-forwarded and pushed to the approved revision. Existing Railway automation deployed both services. The actual Railway build used **Next.js 16.4.0 Turbopack**, compiled successfully, completed TypeScript/prerendering and passed its health check. See the [build summary](evidence/production-deployment/railway-build-summary.txt).

## Live verification

The saved older synthetic credentials did not match current production accounts. No credentials were reset, no registration checks were bypassed and no verification email was sent. The owner signed in directly through the browser; the agent did not read or record the password or extract session cookies.

A clearly labelled **“Phase 3A release check — example.com”** website was added to the owner's initially empty workspace. One audit crawled one page through the deployed independent worker and completed on its first attempt. The existing SEO flow also completed two successful PageSpeed measurements. No paid AI/model calls occurred.

Verified through the live HTTPS application:

- Worker completion atomically persisted SEO results and a GEO assessment with all **22 checks / five categories**.
- Evidence and confidence accompany findings; unavailable checks retain null scores; search/training/user-triggered crawler purposes remain distinct.
- The actual example crawl measured **81/100 readiness and 93% coverage**. These describe the sampled page, not AI rankings or visibility.
- PDF, JSON, CSV, Markdown and Fix exports returned 200 with private/no-store headers. PDF bytes carry the expected signature. The existing SEO JSON export includes GEO.
- All five Fix targets preserve the factual-accuracy and untrusted-content constraints.
- Confirming the example page's literal observed description created a profile revision and second assessment. The original snapshot stayed unchanged, and the comparison UI/API worked.
- Re-running GEO reused the source audit rather than launching another crawl. The usage ledger records one audit and two PageSpeed units, with no AI usage.
- The signed-in administrator received 404 for four foreign website/profile/history requests across the two pre-existing websites. A separate unauthenticated context received 401 for all five report types. Full two-customer authenticated GEO isolation remains covered by the native PostgreSQL release suite; no second customer's account was impersonated in production.
- The Search performance page rendered its connection controls for this account. Existing customer Google account/connection/snapshot fingerprints remained unchanged. No live OAuth refresh, re-authorisation or revocation was triggered.
- Desktop **1440 × 1000** and mobile **390 × 844** layouts showed no horizontal overflow. No JavaScript page exceptions occurred during the final viewport checks. The browser was left on GEO Readiness for the owner.

Screenshots: [desktop](evidence/production-deployment/production-geo-desktop.png), [mobile](evidence/production-deployment/production-geo-mobile.png), [comparison](evidence/production-deployment/production-geo-comparison.png). They show the public example release-check site and no customer business content.

The final read-only integrity check matched pre-release fingerprints for eleven existing domain tables, excluding only rows belonging to the newly created release-check website/audit where applicable. Existing customer websites, SEO history, Google records, tenants and memberships were preserved. Live account export/deletion was not repeated against the owner's real account; those behaviors passed in isolated release tests.

The release-check website, audit, two GEO snapshots and one profile revision remain available for review. They consume one website slot and one monthly audit in the owner's workspace. They were not automatically deleted.

## Evidence and rollback

Safe evidence is under [`evidence/production-deployment/`](evidence/production-deployment/): backup receipt, operator migration checks, Railway service revisions, live functional results, data integrity and screenshots. It contains no credentials, session cookies, customer row contents or private backup archive.

Application rollback baseline remains **`652d641762e6cef2fd5d5f08a32653cbb27db77d`**, preserved in local tag `phase3a-predeploy-20261021` and the prior deployment records. If rollback becomes necessary, restore both application services together under operator control and retain the additive GEO schema/data. Do not drop GEO tables or restore an old dump merely to roll back application code. Disaster recovery still requires a separate approved restore, current deletion-ledger reconciliation and recovered-session invalidation.

Deployment evidence is committed on the feature branch only; it is not pushed to `main` and causes no second production deployment. The deployed runtime remains the approved `405c3d1` revision. No Phase 3B work was started.
