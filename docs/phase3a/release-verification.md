# Phase 3A release verification — 20–21 October 2026

**Historical pre-release decision:** the owner subsequently approved deployment, completed successfully on 21 October. See the [production deployment receipt](production-deployment.md) for the current status and live evidence.

**Recommendation: GO for the owner-approved migration and release window. No deployment is authorised by this report.** No production migration, customer-record change, push, merge, service restart or Railway variable change was performed.

## Exact tested revision and preserved production

Application, dependencies, migrations and UI tested: **`1a071fa3a227cb9525349d6957da9adfb69e40f2`**, branch `phase3a-geo-readiness`. The initial tree was clean. All subsequent changes are validation scripts, documentation and evidence; application code and migrations remain identical to that commit.

Linux received a `git archive` of that exact revision, without `.git`, local environment files or host dependencies. Archive SHA-256: `9a6de855a8507088cb4f4f9b5250d92984276b976e62f48dfb2879a963e98c02`. Its checksum was checked before extraction and `npm ci`.

Local `main` and both active Railway services remain at **`652d641762e6cef2fd5d5f08a32653cbb27db77d`**. The read-only final deployment check retained web deployment `18456182-b65b-48fc-858f-6988d1f04351` and worker deployment `db43101f-9567-42ff-b72e-3e927eae664d`, both successful. See [preservation evidence](evidence/release-validation/production-preservation-final.json).

## Release gates

| Gate | Result | Evidence |
| --- | --- | --- |
| Fresh consistent production backup | PASS | [Backup verification](evidence/release-validation/backup-verification.json) |
| Native PostgreSQL 18 restore and populated upgrade | PASS | [PG18 rehearsal](evidence/release-validation/pg18-rehearsal.json) |
| Failure rollback and migration repeatability | PASS | Same PG18 evidence, separate restored failure database |
| Restricted role and ownership foreign keys | PASS | Same PG18 evidence; native route tests below |
| Default Linux Turbopack build | PASS, exit 0 | [Default build log](evidence/release-validation/linux-turbopack-build.txt) |
| Full regression suite | 355 / 25 files, exit 0 | [Tests](evidence/release-validation/automated-tests.txt) |
| Native PostgreSQL GEO behavioral suite | 18 / 1 file, exit 0 | [Native tests](evidence/release-validation/native-pg-routes.txt) |
| Real standalone HTTP + independent worker | 49 assertions, exit 0 | [HTTP evidence](evidence/release-validation/linux-http-verification.json) |
| TypeScript / ESLint | PASS, exit 0 | [TypeScript](evidence/release-validation/typecheck.txt), [ESLint](evidence/release-validation/lint.txt) |
| Linux standalone Railway smoke / worker bundle | PASS, exit 0 | [Runtime smoke](evidence/release-validation/linux-runtime-smoke.txt) |
| Worker production dependency install / startup / SIGTERM | PASS | [Worker runtime](evidence/release-validation/worker-production-runtime.json) |
| Existing Google token encryption after restore | PASS; zero provider requests | [Encryption verification](evidence/release-validation/encryption-verification.json) |
| Responsive browser evidence | Prior browser checks preserved; all five screenshots reviewed | [Browser evidence and limits](#browser-and-functional-verification) |
| Production rollout | HELD | Explicit owner approval required |

The 18 native tests reuse existing behavioral assertions with a native `pg` driver; they are additional executions, not 18 new unique unit tests. The 49 HTTP assertions are a separate runtime check.

## Backup and restore

The approved operator `pg_dump --no-owner` procedure was performed through a **direct encrypted connection to remote Railway PostgreSQL**, not through Docker. A read-only, repeatable-read transaction exported one snapshot shared by the dump and row-fingerprint queries. Production was PostgreSQL `18.6 (Debian 18.6-1.pgdg13+2)`. Both the Node verification session and libpq dump required TLS.

The provider presents a self-signed certificate. `sslmode=require` encrypts this connection but does **not** verify a trusted certificate authority. No application TLS or authentication setting was weakened. Public evidence contains no passwords, connection URLs, tokens, customer row contents or private identifiers.

Verified archive, outside the repository and live database:

```text
~/secure/backups/geo-phase3a-2026-10-20T18-07-35-161Z/production.dump
Size:   215778 bytes
SHA256: 60c550824aa94a673ffea7f84f218dd8162fbf2a0c370dea24272dc3f646c13d
```

Directory permissions are `0700`; archive, private verification and deletion-ledger files are `0600`. This is a logical custom-format archive, verified with `pg_restore --list` and two full restores. File permissions are verified; archive-level encryption and an off-device backup copy are not claimed. The snapshot deletion ledger was empty and is preserved separately as `deletion-ledger.json`. Current operations documentation still records manual backups rather than a scheduled backup service; this work did not enable a backup schedule.

Restoration used a disposable Debian 12 x86-64 Lima/QEMU VM with no host mounts, Docker or container daemon. Native PostgreSQL `18.6 (Debian 18.6-1.pgdg12+2)` restored the archive into **`geo_snapshot` and `geo_failure`**, using `pg_restore --exit-on-error --single-transaction --no-owner`. A local `seo_app` role was created because per-database dumps include ACL references but not cluster roles/passwords. All local passwords were random and distinct from production. The production encryption secret stayed on the host and was never copied into the VM.

All **28 table fingerprints / 413 rows**, including migration metadata, matched the same production snapshot before migration. This covers 3 users, 3 tenants, 3 memberships, 2 websites, 2 audits, 50 pages, 110 SEO checks, 118 issues, 12 performance results, 1 Google account, 1 Search Console connection and 1 search snapshot. Membership, website and audit orphan counts were all zero. These aggregate counts are verification evidence, not exported customer content.

The restored Google ciphertext decrypted successfully with the existing key; using another tenant context returned no plaintext. No refresh, OAuth, inspection or Search Console API request was made. Database authentication records were preserved byte-for-byte through the table fingerprints; real customers were not signed in or impersonated.

## PostgreSQL migration findings

All seven repository migrations and journal entries were inspected. The actual production ledger already contains **0000–0005**, with hashes matching the repository. `0005_ai_cost` adds nullable `usage_records.cost_micros`; it must not be reapplied or renumbered. Only **`0006_geo_readiness`** is pending.

Migration `0006` adds `geo_assessments`, `geo_profiles`, their ownership foreign keys/indexes and the audit composite uniqueness constraint. It contains no drops, record updates/deletes or historical backfill. Both restored databases upgraded from six ledger entries to seven. All original public-table fingerprints stayed unchanged, GEO tables were initially empty, and repeating migration made no changes.

The failure database ran a private copy of `0006` with an injected division-by-zero statement. SQLSTATE `22012` rolled back the entire migration: no GEO table, no ledger advancement and no original data changes. Applying the unmodified migration afterwards succeeded. A separate empty `geo_fixtures` database also installed all seven migrations successfully.

Migrations ran as the isolated **`postgres` operator**, never `seo_app`. Existing PostgreSQL-owned default privileges correctly gave `seo_app` DML and identity-sequence access to the new tables. The role is not superuser, cannot create databases/roles or create objects in `public`; an actual CREATE was denied with `42501`. GEO CRUD succeeded inside a rolled-back probe. A cross-tenant source reference was rejected with `23503`. Composite ownership constraints and index definitions are recorded in the rehearsal evidence. Tenant privacy is enforced by authenticated application queries plus relationship constraints; there is no claim that the shared DML login provides PostgreSQL row-level security.

The native test fixture initially lacked read-only access to the Drizzle ledger sequence used by backup discovery. Adding SELECT on that sequence to the isolated fixture role resolved the fixture failure; production grants were not altered. The complete native suite then passed.

## Linux build and runtime findings

The default command **`npm run build`**, with no `--webpack`, passed on Debian 12 x86-64 Linux, Node **22.19.0**, Next **16.4.0**, using the unchanged lockfile. Turbopack compilation, TypeScript, all 65 prerendered pages and standalone tracing completed. The earlier Mac IPC failure is therefore an environment-specific limitation, not an unresolved Linux build failure.

No Docker command was used. Existing web/worker build definitions were inspected and their Node 22/bookworm build steps reproduced directly on Linux. The VM used four vCPUs and 6 GiB memory under x86-64 emulation; its multi-minute build timings are not a Railway performance forecast. Railway's actual builder and edge routing remain post-approval deployment checks; no container image or Railway build was launched here.

The generated standalone output, static files and public assets ran as an unprivileged Linux user. `npm run test:railway` passed readiness, authentication, CSRF/SSRF denial, duplicate job handling, PDF/CSV/JSON/Markdown, Fix instructions, SIGTERM/restart persistence, queue/interruption recovery and backup/restore against isolated data.

The worker was bundled with the unchanged `Dockerfile.worker` esbuild command, targeting Node 22/react-server. A separate `npm ci --omit=dev` installed 332 lockfile packages; the enabled worker started against the synthetic PostgreSQL database and exited successfully on SIGTERM. That install retains Vitest through better-auth's optional peer dependency. This is existing lockfile behavior, not a GEO dependency addition; no pruning or dependency change was made. The earlier assumption that omit-dev implies absence of every test package was rejected.

An initial HTTP harness incorrectly advertised HTTPS to its plaintext loopback socket, causing an internal TLS proxy error. Correcting the harness transport headers resolved it without an application change. Final HTTP tests retain the configured HTTPS canonical Origin and explicit secure session cookies, while using local HTTP transport. Public edge TLS/browser cookie transport was not reproduced by that harness.

## Browser and functional verification

Existing 1440 px desktop and 390 px mobile browser evidence is preserved. All five images were reviewed: [overview](evidence/geo-desktop.png), [restricted site](evidence/geo-restricted-desktop.png), [mobile](evidence/geo-mobile.png), [crawler evidence](evidence/geo-crawler-evidence-mobile.png), [comparison/exports](evidence/geo-comparison-and-exports.png). They show synthetic fixtures, not production customer data. Cards stack on mobile, evidence wraps, controls remain within the viewport and the design follows existing navigation/cards. The website selector truncates long names within its control. Small secondary text and disclosure-heavy long reports should still receive future usability feedback.

The earlier interactive browser run verified selection, assessment, confirmation, comparison, four downloads, Fix instructions, tenant denial and no console errors/horizontal overflow. This release pass **reviewed those screenshots rather than claiming a new interactive browser run**. The current browser execution tool was unavailable. Screenshot review does not establish screen-reader, keyboard-only or formal WCAG conformance; those remain manual accessibility follow-ups, not known functional regressions.

The new native PostgreSQL suite uses two synthetic customer tenants plus an administrator and real library authentication. It verifies session/CSRF requirements, worker completion, immutable profile revisions, history/comparison, every private export, administrator/foreign-tenant denial, account export/deletion, backup discovery, cancellation, expired leases, stale-writer fencing, quotas and throttling.

The standalone HTTP run separately creates two synthetic customers, signs both in, adds a website and starts the existing SEO audit API. An independent bundled worker performs an actual **one-page `https://example.com/` secure crawl**, completes SEO and GEO, then the real routes serve assessment, owner confirmation, comparison, reports, account export/deletion and GEO HTML. All 49 assertions pass. Repeated assessment uses the same audit; the usage ledger records exactly one audit and no PageSpeed or AI usage. The example snapshot's 81 readiness / 93% coverage describes only that bounded crawl, not observed AI visibility.

Existing actual public store/information-site crawls remain in [public-validation.json](evidence/public-validation.json). South African service businesses, restricted robots rules, structured-data variants and contradictory identities are controlled fixtures. Those cases were not represented as new live customer crawls. Google integration regression tests exercise controlled provider responses; real OAuth refresh/re-authorisation was deliberately not performed.

## Security, resources and costs

No application security defect or release-blocking regression was identified in these checks. Cross-tenant assessment, report, comparison and profile access are denied, including administrator access to customer data. Evidence/confidence, unknown/not-applicable scoring, crawler purpose distinctions, factual constraints and Fix prompt-injection safeguards remain covered by the 355-test suite. No public API or paid AI integration was added for validation.

GEO reuses existing bounded crawl evidence and fenced completion. It adds no recurring scheduler, queue or automatic repeated crawl. Existing tenant limits, global admission locks/concurrency, worker leases, retry/cancellation and SSRF controls remain in place. Export/assessment/profile throttles remain unchanged. No model provider or Google API key is required for GEO readiness or deterministic Fix instructions.

Incremental production cost is CPU for deterministic analysis/PDF export and PostgreSQL JSONB/index storage. Existing [controlled benchmark](evidence/resource-benchmark.json) measured approximately 25–549 KB per assessment for 1–100 pages; at the default 25-page limit it measured 168 KB and 208 ms analysis on the original host. These are fixture measurements, not capacity guarantees. Profile revisions and historical snapshots increase storage over time. The inspected database volume was 5,000 MB provisioned / approximately 229 MB used. Validation adds no paid API service or permanent deployment; the temporary VM is stopped after evidence collection.

## Exact deployment plan — execute only after owner approval

1. Approve this tested application revision and the validation-only branch changes. Reconfirm `main` and both active service IDs still match the preserved baseline. If application/dependency/migration code changes, repeat the affected gates before rollout.
2. Schedule a short controlled migration window. Capture a new consistent direct-connection backup and current deletion ledger immediately before the live schema change; verify the archive/target and migration ledger again. Store operator credentials privately, outside shell history and Git. Keep current Google/auth secrets unchanged.
3. Through the existing confirmed-target operator workflow in [OPERATIONS.md](../OPERATIONS.md#database), run `check`, then `migrate`, then `check` with the **operator `postgres` login**. The expected transition is **6 → 7 migrations; apply only 0006**. Set bounded lock/statement timeouts for the approved session. Do not run schema changes as `seo_app` and do not change its privileges pre-emptively.
4. Verify original record counts, zero initial GEO snapshots, exact new foreign keys/indexes, migration hash and inherited DML/sequence access. The supporting audit uniqueness constraint acquires a table lock; if it cannot obtain the bounded lock, abort and reschedule. Do not deploy schema-dependent code after any migration failure.
5. After schema verification, update `main` to the reviewed release revision **only with explicit approval**. Its existing Railway automation updates the existing web and worker services. Preserve current source/build settings, credentials, invitation-only registration, quotas and concurrency; create no extra application or database service.
6. Confirm both service build revisions, health and worker heartbeats. Use an authorised test account for a bounded SEO/GEO audit, profile/history, one private report and tenant-denial smoke. Check existing Google connection display without revoking/re-authorising customer grants. Confirm unified public `/geo` routing and HTTPS cookie behavior through the actual edge. Monitor queue/lease failures and provider budgets during the release window.

## Rollback and remaining risks

If migration fails, its transaction should leave six ledger entries and the old application running. Inspect actual schema/ledger before retrying; do not accept a partial schema. The injected-failure rehearsal establishes this behavior for the tested migration and Drizzle runner.

If application rollout fails after migration, restore **both preserved application revisions/deployments together** under operator approval and retain the additive database schema and GEO rows. Old code continues to use unchanged SEO tables/columns and ignores GEO tables. Do not drop GEO tables or restore an older backup merely to roll back application code. Subsequent GEO history is retained but unavailable in the old UI.

A true database restore is a separate disaster-recovery operation requiring approval, a fresh isolated target, recreated restricted roles/default grants, current deletion-ledger reconciliation and recovered-session invalidation. The archive does not include encryption keys or cluster role passwords. Restoring the old dump over live data would lose later writes and can resurrect erased accounts; it is not an automatic rollback procedure.

Residual limits: the archive is permission-protected rather than archive-encrypted; no scheduled/off-device backup is established here; the direct backup's self-signed TLS certificate was not CA-verified; Linux was virtualised/emulated rather than Railway's builder; edge TLS and live OAuth flows require the approved post-deploy smoke; comprehensive assistive-technology testing was not performed. Methodology coverage and HTTP-rendering limitations remain product limitations documented separately. None is evidence of AI rankings or citation probability.

**GO for the explicit approval step. Production deployment remains on hold.**
