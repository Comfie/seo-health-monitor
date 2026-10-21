/* eslint-disable @typescript-eslint/no-require-imports -- isolated operator verification */
// This script accepts only fixed disposable loopback databases, never a production URL.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');
const { migrate } = require('drizzle-orm/node-postgres/migrator');
const dir = process.env.GEO_REHEARSAL_PRIVATE;
const quote = x => '"' + x.replaceAll('"', '""') + '"';
async function main() {
  assert.equal(process.env.GEO_REHEARSAL_CONFIRM, 'isolated-postgres18-only');
  assert(dir && path.isAbsolute(dir));
  const credentials = JSON.parse(fs.readFileSync(path.join(dir, 'local-databases.json')));
  const source = JSON.parse(fs.readFileSync(path.join(dir, 'source-verification.json')));
  const report = { sourceCommit: '1a071fa3a227cb9525349d6957da9adfb69e40f2', sourceArchiveSha256: source.archiveSha256, productionWrites: false, databases: {} };
  async function connect(database, user = 'postgres', password = credentials.operatorPassword) {
    assert(['geo_snapshot', 'geo_failure', 'geo_fixtures'].includes(database));
    const c = new Client({ host: '127.0.0.1', port: 5432, database, user, password, connectionTimeoutMillis: 10000 });
    await c.connect(); await c.query("SET timezone='UTC'");
    assert.match((await c.query('show server_version')).rows[0].server_version, /^18\./);
    return c;
  }
  async function fingerprints(c, tables) {
    const result = [];
    for (const t of tables) {
      const rows = (await c.query(`select md5(to_jsonb(t)::text) h from ${quote(t.schema)}.${quote(t.name)} t`)).rows.map(r => r.h).sort();
      result.push({ schema: t.schema, name: t.name, count: rows.length, sha256: crypto.createHash('sha256').update(rows.join('\n')).digest('hex') });
    }
    return result;
  }
  const ledger = async c => (await c.query('select id,hash,created_at::text from drizzle.__drizzle_migrations order by created_at,id')).rows;
  const oldTables = source.tables.filter(t => t.schema === 'public');
  for (const name of ['geo_snapshot', 'geo_failure']) {
    const c = await connect(name);
    try {
      assert.deepEqual(await fingerprints(c, source.tables), source.tables);
      assert.deepEqual(await ledger(c), source.migrations);
      const r = report.databases[name] = { restoredTables: source.tables.length, restoredRows: source.tables.reduce((n,t) => n+t.count,0), restoredFingerprintsMatch: true, migrationsBefore: source.migrations.length };
      assert.equal(source.migrations.length, 6);
      if (name === 'geo_failure') {
        const bad = fs.mkdtempSync(path.join(dir, 'failure-migrations-'));
        fs.cpSync('drizzle-saas', bad, { recursive: true });
        fs.appendFileSync(path.join(bad, '0006_geo_readiness.sql'), '\n--> statement-breakpoint\nSELECT 1/0;\n');
        let failed = false;
        try { await migrate(drizzle(c), { migrationsFolder: bad }); } catch (e) { failed = true; assert.equal((e.cause || e).code, '22012'); }
        assert(failed); assert.deepEqual(await ledger(c), source.migrations);
        assert.equal((await c.query("select to_regclass('public.geo_assessments') is null absent")).rows[0].absent, true);
        assert.deepEqual(await fingerprints(c, oldTables), oldTables);
        r.injectedFailure = { sqlstate: '22012', entireMigrationRolledBack: true, originalDataUnchanged: true, ledgerUnchanged: true };
      }
      await migrate(drizzle(c), { migrationsFolder: 'drizzle-saas' });
      assert.equal((await ledger(c)).length, 7);
      assert.deepEqual(await fingerprints(c, oldTables), oldTables);
      const firstLedger = await ledger(c);
      await migrate(drizzle(c), { migrationsFolder: 'drizzle-saas' });
      assert.deepEqual(await ledger(c), firstLedger);
      r.migrationsAfter = 7; r.existingDataUnchanged = true; r.repeatIsNoop = true;
      r.geoRows = (await c.query('select (select count(*)::int from geo_assessments) assessments,(select count(*)::int from geo_profiles) profiles')).rows[0];
      r.geoConstraints = (await c.query("select conname name,pg_get_constraintdef(oid) definition from pg_constraint where conrelid in ('geo_assessments'::regclass,'geo_profiles'::regclass) order by conname")).rows;
      r.geoIndexes = (await c.query("select indexname name,indexdef definition from pg_indexes where tablename in ('geo_assessments','geo_profiles') order by indexname")).rows;
      assert(r.geoConstraints.some(x => x.name === 'geo_assessment_source_fk' && x.definition.includes('tenant_id, site_id, source_audit_id')));
      if (name === 'geo_snapshot') {
        r.relationships = (await c.query('select (select count(*)::int from memberships m left join auth_user u on u.id=m.user_id left join tenants t on t.id=m.tenant_id where u.id is null or t.id is null) orphan_memberships,(select count(*)::int from sites s left join tenants t on t.id=s.tenant_id where t.id is null) orphan_websites,(select count(*)::int from audits a left join sites s on s.id=a.site_id and s.tenant_id=a.tenant_id where s.id is null) orphan_audits')).rows[0];
        assert.deepEqual(r.relationships, source.relationships);
        // Ciphertext only, private export for host-side decryption; no production key enters VM.
        const encrypted = (await c.query('select tenant_id,encrypted_refresh_token from google_accounts')).rows;
        fs.writeFileSync(path.join(dir, 'restored-ciphertexts.json'), JSON.stringify(encrypted), { mode: 0o600 });
      }
    } finally { await c.end(); }
  }
  const app = await connect('geo_snapshot', 'seo_app', credentials.appPassword);
  try {
    const permissions = (await app.query("select rolsuper,rolcreatedb,rolcreaterole,has_schema_privilege(current_user,'public','CREATE') schema_create,has_table_privilege(current_user,'geo_assessments','SELECT,INSERT,UPDATE,DELETE') assessment_dml,has_table_privilege(current_user,'geo_profiles','SELECT,INSERT,UPDATE,DELETE') profile_dml,has_sequence_privilege(current_user,'geo_assessments_id_seq','USAGE') identity_usage from pg_roles where rolname=current_user")).rows[0];
    assert.deepEqual(permissions, { rolsuper: false, rolcreatedb: false, rolcreaterole: false, schema_create: false, assessment_dml: true, profile_dml: true, identity_usage: true });
    let denied = false;
    try { await app.query('CREATE TABLE should_not_be_allowed(id int)'); } catch (e) { assert.equal(e.code, '42501'); denied = true; }
    assert(denied);
    const audit = (await app.query('select id,tenant_id,site_id from audits order by id limit 1')).rows[0];
    const other = (await app.query('select id from tenants where id<>$1 limit 1', [audit.tenant_id])).rows[0];
    await app.query('BEGIN');
    try {
      const row = (await app.query("insert into geo_assessments(tenant_id,site_id,source_audit_id,methodology_version,result) values($1,$2,$3,'release-permission-probe','{}') returning id",[audit.tenant_id,audit.site_id,audit.id])).rows[0];
      assert((await app.query('select id from geo_assessments where id=$1',[row.id])).rows.length === 1);
      await app.query("update geo_assessments set result='{}' where id=$1",[row.id]);
      await app.query('delete from geo_assessments where id=$1',[row.id]);
    } finally { await app.query('ROLLBACK'); }
    for (const tenant of [other.id]) {
      await app.query('BEGIN'); let rejected = false;
      try { await app.query("insert into geo_assessments(tenant_id,site_id,source_audit_id,methodology_version,result) values($1,$2,$3,'release-invalid-reference','{}')",[tenant,audit.site_id,audit.id]); } catch(e) { assert.equal(e.code,'23503'); rejected=true; } finally { await app.query('ROLLBACK'); }
      assert(rejected);
    }
    report.applicationRole = { ...permissions, schemaMutationDenied: true, nativeCrudAllowed: true, crossTenantReferenceRejected: true, probeRowsRolledBack: true, defaultGrantsInherited: true };
  } finally { await app.end(); }
  const fixture = await connect('geo_fixtures');
  try {
    await fixture.query('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO geo_fixture_app');
    await fixture.query('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO geo_fixture_app');
    await migrate(drizzle(fixture), { migrationsFolder: 'drizzle-saas' });
    await fixture.query('GRANT USAGE ON SCHEMA drizzle TO geo_fixture_app');
    await fixture.query('GRANT SELECT ON ALL TABLES IN SCHEMA drizzle TO geo_fixture_app');
    // Backup discovery reads last_value; read-only sequence access, no ledger writes.
    await fixture.query('GRANT SELECT ON ALL SEQUENCES IN SCHEMA drizzle TO geo_fixture_app');
    report.cleanInstall = { migrationCount: (await ledger(fixture)).length, restrictedFixtureRole: true };
    assert.equal(report.cleanInstall.migrationCount, 7);
  } finally { await fixture.end(); }
  fs.writeFileSync(path.join(dir, 'pg18-rehearsal.json'), JSON.stringify(report,null,2), { mode: 0o600 });
  console.log(JSON.stringify({ passed: true, migrationSequence: '0000–0005 restored; 0006 applied', restoreFingerprintMatch: true, failureRollback: true, restrictedRole: true, cleanInstall: true }));
}
main().catch(e => { console.error(JSON.stringify({ passed: false, errorCode: e.code || e.name, message: e.name === 'AssertionError' ? e.message : 'Inspect private operator diagnostics' })); process.exitCode=1; });
