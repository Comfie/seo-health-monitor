# Deployment review and rollback

**Current status:** the owner approved deployment and both services now run the reviewed release. See the [production deployment receipt](production-deployment.md). The preparation notes below preserve the release plan and rollback baseline. Future pushes/merges or Railway variable changes still require their applicable deployment authorisation.

**20–21 October release update:** the [release verification report](release-verification.md) supersedes the original pending-gate statements below. A fresh direct-connection backup was restored on isolated native PostgreSQL 18, the actual six-entry production ledger was verified, and pending `0006`, repeatability, failure rollback and restricted-role grants passed. Default Linux Turbopack and both runtime paths passed without Docker. Follow the report's exact approved-release sequence; no production schema change has occurred.

## Preserved production baseline

`main` and fetched `origin/main` were `652d641762e6cef2fd5d5f08a32653cbb27db77d`. Both active Railway deployments still matched that revision at the later read-only check. Deployment IDs and Dockerfile paths are in [production-preservation.json](evidence/production-preservation.json). Development is on `phase3a-geo-readiness`; no uncommitted work existed at the start.

The repository already contained migration `0005_ai_cost`, despite the brief/current status document mentioning 0000–0004. GEO therefore uses **0006_geo_readiness**. Do not renumber or replace existing migrations. Verify the actual deployed migration ledger during the approved release window; do not infer the ledger from a stale status document.

## Migration review

The additive migration creates `geo_assessments`, `geo_profiles`, ownership foreign keys and indexes, and a supporting audit uniqueness constraint. It performs no row updates/deletes, drops, renames or backfill. Snapshots store checks, findings, profile observations, methodology and evidence together in JSONB to preserve a coherent analysis document. Profile revisions are separate append-only rows. There are no automatic retroactive assessments.

The new uniqueness constraint scans/locks the audit table while being installed. Schedule a short controlled migration window and confirm expected table size and lock impact. The populated migration rehearsal and schema/snapshot parity generation pass locally. The restricted app login must not run this migration.

## Backup procedures verified from current operations documentation

[OPERATIONS.md](../OPERATIONS.md#backups-and-restore) states there are **no scheduled automatic backups**. The approved procedure is an operator-owned `pg_dump --no-owner`, stored privately with mode 600, before every migration and at least weekly. `seo_app` has DML/sequence rights and PostgreSQL-owned default privileges for future tables; the operator login owns migrations. Existing encrypted logical backup/restore tooling discovers all new tables and is tested, but its target guards still require review before production use.

A fresh consistent live backup was subsequently taken during release validation and restored twice to isolated PostgreSQL 18, with all source table fingerprints matching. The snapshot deletion ledger is preserved separately. Before the approved live migration, refresh the backup/ledger and confirm the target again. Production `seo_app` privileges remain unchanged; inherited new-table and sequence rights were verified in the restored environment without granting schema-management rights.

## Approved release sequence

1. Obtain explicit owner approval for the concrete tested revision, migration and web/worker rollout. Preserve the currently active image/deployment IDs and recent backup.
2. Review the successful default Linux Turbopack build, populated native PostgreSQL 18 rehearsal, restricted-role checks and two-tenant runtime evidence in the release report. Repeat affected gates if application/dependency/migration code changes. No credentials enter Git or reports.
3. During the approved maintenance window, take/verify the fresh production backup and apply pending migrations with the operator login using the existing confirmed-target workflow in OPERATIONS.md. Review whether 0005 is already applied. Check before/after counts and application-role privileges.
4. Only after migration success, merge the tested feature revision to `main` with explicit approval. Railway then updates both services. Keep the existing worker concurrency, budgets, Google credentials and invitation-only setup.
5. Verify `/api/health`, worker heartbeats and queue completion, existing SEO/Google paths, a bounded GEO assessment, private export, account isolation, history and report rendering. No provider/model configuration is added.

## Rollback

If migration fails, its transactional DDL must not be partially accepted; inspect the ledger before retrying. Do not deploy schema-dependent code. Restore only into an isolated target if needed, with separate approval and deletion reconciliation.

If application rollout fails, redeploy the preserved baseline web and worker images/revision together after approval and retain current database rows. The additive GEO tables and uniqueness constraint can remain while old code runs; old code ignores them. **Do not drop GEO data or restore an old dump merely to roll code back.** GEO snapshots belonging to audits removed by existing retention/erasure follow the documented cascades. Any disaster restore requires applying the latest deletion ledger and invalidating recovered sessions using the existing recovery process.

Rollback is operator-controlled; nothing in this branch invokes deployment, schema change, service restart or destructive recovery automatically.
