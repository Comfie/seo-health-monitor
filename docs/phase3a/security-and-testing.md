# Security and verification

During implementation no production database was connected to. During later release validation, a direct read-only production connection created a consistent backup; no production records or schema were changed. Railway deployment metadata remained read-only. The branch was created from verified production `main`; no push, merge, service-variable change or deployment was performed. See the [release verification report](release-verification.md) for current results and explicit transport/browser/provider limitations.

## Tenant and lifecycle controls

All GEO routes use the existing `withCustomer` session and canonical-origin mutation guard. Tenant identity and confirmer identity never come from request bodies. Repository operations recheck active membership and scope reads/writes to the session tenant. Administrator status grants no exception. Missing and foreign record IDs receive the same API 404 response.

The migration adds a composite `(tenant_id, site_id, source_audit_id)` foreign key, backed by an additive audit uniqueness constraint. A database insert referencing another tenant or another site is rejected. Profiles have the existing composite site ownership foreign key. Tenant/site/audit deletion cascades reconcile GEO data; account exports explicitly include owned assessments and profiles and exclude credentials.

Snapshots are append-only through application operations. Unique source-audit/methodology/profile keys make repeated requests idempotent. Owner corrections append profile revisions rather than rewriting website observations or old assessments. No claim is made that the general DML application role is a WORM storage mechanism.

GEO runs inside existing worker completion fencing. Cancellation, expired leases, retries and account erasure retain the existing transaction protocol. No new queue, new worker kind or network identity is introduced. On-demand stored-evidence analysis is bounded synchronous CPU work, throttled to 10 requests/account/hour. Profile edits are capped at 20/account/hour; report exports at 60/account/10 minutes. Mutation streams are capped at 16,000 bytes, including chunked requests.

Public page data stays untrusted. JSX escapes observations; links to official guidance come from static code. Fix instructions separate static constraints from bounded, single-line, fence-neutralised website data. No tools or models execute page instructions. CSV uses the existing formula-injection escaping; PDFs use the existing PDFKit/report architecture. Downloads repeat session/ownership checks and use private/no-store headers. No new AI key, provider or subscription is needed.

## Automated coverage

Baseline: **273 tests / 22 files**. Added GEO coverage includes robots group selection, repeated/tied/wildcard rules, percent encoding, missing/unreachable rules, crawler purposes, training opt-outs, scoped headers, extraction, local/non-local businesses, contradictory names, unavailable evidence, schema syntax/fields/content, FAQ misuse, question topics, scoring, methodology changes, comparison/resolution, prompt injection, CSV safety and PDF rendering.

PostgreSQL integration uses disposable PGlite engines and real authentication sessions. Alice, Bob and an independently granted administrator verify foreign assessment/profile/history/export denial. Tests cover persistence, idempotency, account export/deletion, backup discovery, worker cancellation, abort, lease recovery, stale writers and audit limits. A separate populated-0005 upgrade rehearsal preserves existing data, creates no historical assessments and tests default DML privileges while denying CREATE/ALTER to a restricted role. This is embedded PostgreSQL verification, not a live PostgreSQL 18 production rehearsal.

**Final full suite: 355 tests / 25 files passed**, including 82 new GEO tests. TypeScript and ESLint passed. The final verification logs are stored in `evidence/`. The tested source revision is recorded in the final handover and release verification artifact. Required commands:

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run test:railway
node_modules/.bin/esbuild scripts/beta-worker.ts --bundle --platform=node --target=node22 --format=esm --conditions=react-server --packages=external --outfile=/private/tmp/geo-beta-worker.mjs
```

The default production build initially could not fetch existing Google Fonts in the network sandbox. After network permission, Turbopack still failed to bind the CSS compiler’s local IPC port (EPERM), including a direct escalated retry. The default Turbopack build is therefore **not verified on this host**. The webpack production build passes, and the existing standalone Railway smoke passes against that output. The Railway/Linux default build remains a release verification gate. No font, framework or dependency changes were introduced.

## Browser evidence

The in-app browser execution tool was unavailable; the supplied Playwright browser tested an isolated local PGlite preview. Checked: native dashboard/navigation entry, website selection, assessment run/idempotency, profile review/confirmation, new assessment after profile revision, historical comparison, all four export formats, provider-specific deterministic instructions, sign-out, second-tenant privacy and error-free browser console.

Desktop 1440 px and mobile 390 px screenshots are in `evidence/`; a cramped mobile selector was corrected and rechecked for horizontal overflow. Synthetic business names and domains are labelled in screenshots. Bob saw only his website; opening Alice's page showed the generic not-found screen and no assessment content, while foreign JSON export returned 404. Next.js can send HTTP 200 before a streamed page resolves to not-found; API authorization remains a server-side 404.

## Actual public crawls versus fixtures

[Public validation](evidence/public-validation.json) records actual, bounded HTTP crawls: Bean There Coffee (store, 3 pages), gov.za (information-heavy, 3 pages) and example.com (1 page). Network access was explicitly enabled after sandbox DNS failures. No PageSpeed, Google API or paid model requests were made. The standalone validation uses source audit ID 0 as a non-persisted marker; no production audit record is implied.

Local South African services, intentional crawler restrictions, valid markup and contradictory identity cases are **controlled fixtures**, not claimed live client crawls. Real crawl excerpts are observations, not endorsements or claims of incorrect business facts.

Reproduction tools: `scripts/geo-local-preview.ts --serve`, `scripts/geo-validate-public.ts URL [URL ...]` and `scripts/geo-benchmark.ts`, run using `node --conditions=react-server --import tsx`. Preview credentials are randomly generated into a private temporary directory and never committed. Preview disables workers, paid providers and external email.
