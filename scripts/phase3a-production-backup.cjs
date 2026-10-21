/* eslint-disable @typescript-eslint/no-require-imports -- operator-only Node script */
// Production is SELECT-only. No migrations, application runtime, token refresh or writes.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const quote = value => '"' + value.replaceAll('"', '""') + '"';
async function processRun(binary, args, options) {
  const child = spawn(binary, args, options);
  return new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(Object.assign(new Error('Private process log contains diagnostics'), { code: 'BACKUP_PROCESS_FAILED' }))); });
}
async function main() {
  if (process.env.GEO_BACKUP_CONFIRM !== 'railway-production-readonly-backup') throw Object.assign(new Error(), { code: 'EXPLICIT_CONFIRMATION_REQUIRED' });
  const settings = JSON.parse(fs.readFileSync(process.env.GEO_SOURCE_VARIABLES_FILE, 'utf8'));
  if (settings.RAILWAY_PROJECT_ID !== '6682ee67-83a0-4251-a282-cabcccb26091' || settings.RAILWAY_SERVICE_ID !== '4b213dae-47d8-49a5-b67e-a07fdd2bf9ce' || settings.RAILWAY_ENVIRONMENT_NAME !== 'production') throw Object.assign(new Error(), { code: 'SOURCE_SCOPE_MISMATCH' });
  const url = new URL(settings.DATABASE_PUBLIC_URL);
  if (url.username !== 'postgres' || url.pathname !== '/railway') throw Object.assign(new Error(), { code: 'OPERATOR_SOURCE_REQUIRED' });
  // Encrypt the public-proxy connection. Provider self-signed certificates use sslmode=require.
  if (!url.searchParams.has('sslmode')) url.searchParams.set('sslmode', 'require');
  const nodeUrl = new URL(url);
  // pg currently aliases require to verify-full unless libpq compatibility is explicit.
  // This provider uses a self-signed certificate; require still mandates encrypted transport.
  nodeUrl.searchParams.set('uselibpqcompat', 'true');
  const folder = path.join(os.homedir(), 'secure', 'backups', 'geo-phase3a-' + new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 }); fs.chmodSync(folder, 0o700);
  const client = new Client({ connectionString: nodeUrl.href, connectionTimeoutMillis: 10000, options: '-c default_transaction_read_only=on -c statement_timeout=120000 -c lock_timeout=10000 -c idle_in_transaction_session_timeout=180000' });
  await client.connect();
  try {
    await client.query("SET timezone='UTC'");
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const info = (await client.query("select current_setting('server_version') version,current_database() database,current_user role,current_setting('transaction_read_only') read_only,(select ssl from pg_stat_ssl where pid=pg_backend_pid()) tls")).rows[0];
    if (!info.version.startsWith('18.') || info.read_only !== 'on' || !info.tls) throw Object.assign(new Error(), { code: 'SOURCE_SECURITY_OR_VERSION_MISMATCH' });
    const snapshot = (await client.query('select pg_export_snapshot() snapshot')).rows[0].snapshot;
    const tables = (await client.query("select table_schema schema,table_name name from information_schema.tables where table_type='BASE TABLE' and table_schema in ('public','drizzle') order by table_schema,table_name")).rows;
    const fingerprints = [];
    for (const table of tables) {
      const rows = (await client.query(`select md5(to_jsonb(t)::text) h from ${quote(table.schema)}.${quote(table.name)} t`)).rows.map(r => r.h).sort();
      fingerprints.push({ ...table, count: rows.length, sha256: crypto.createHash('sha256').update(rows.join('\n')).digest('hex') });
    }
    const migrations = (await client.query('select id,hash,created_at::text from drizzle.__drizzle_migrations order by created_at,id')).rows;
    const relationships = (await client.query('select (select count(*)::int from memberships m left join auth_user u on u.id=m.user_id left join tenants t on t.id=m.tenant_id where u.id is null or t.id is null) orphan_memberships,(select count(*)::int from sites s left join tenants t on t.id=s.tenant_id where t.id is null) orphan_websites,(select count(*)::int from audits a left join sites s on s.id=a.site_id and s.tenant_id=a.tenant_id where s.id is null) orphan_audits')).rows[0];
    const role = (await client.query("select rolsuper,rolcreatedb,rolcreaterole,has_schema_privilege('seo_app','public','CREATE') schema_create from pg_roles where rolname='seo_app'")).rows[0];
    const deletionLedger = (await client.query('select * from account_deletion_records order by id')).rows;
    fs.writeFileSync(path.join(folder, 'deletion-ledger.json'), JSON.stringify(deletionLedger), { mode: 0o600, flag: 'wx' });
    const archive = path.join(folder, 'production.dump.partial');
    const out = fs.openSync(archive, 'wx', 0o600); const err = fs.openSync(path.join(folder, 'pg-dump.stderr'), 'wx', 0o600);
    try {
      await processRun('/opt/homebrew/opt/libpq@18/bin/pg_dump', ['--format=custom', '--no-owner', '--snapshot=' + snapshot], { env: { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGSSLMODE: url.searchParams.get('sslmode') || 'require', PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=120000 -c lock_timeout=10000', PGCONNECT_TIMEOUT: '10' }, stdio: ['ignore', out, err] });
    } finally { fs.closeSync(out); fs.closeSync(err); }
    await client.query('COMMIT');
    const final = path.join(folder, 'production.dump'); fs.renameSync(archive, final);
    const toc = fs.openSync(path.join(folder, 'archive-toc.txt'), 'wx', 0o600);
    try { await processRun('/opt/homebrew/opt/libpq@18/bin/pg_restore', ['--list', final], { stdio: ['ignore', toc, 'ignore'] }); } finally { fs.closeSync(toc); }
    const report = { createdAt: new Date().toISOString(), folder, file: final, source: info, tlsMode: 'require: encrypted transport; provider self-signed certificate is not CA-verified', consistentExportedSnapshot: true, bytes: fs.statSync(final).size, archiveSha256: crypto.createHash('sha256').update(fs.readFileSync(final)).digest('hex'), tables: fingerprints, migrations, relationships, applicationRole: role, archiveFormatVerified: true, productionRecordWrites: false };
    fs.writeFileSync(path.join(folder, 'verification-private.json'), JSON.stringify(report, null, 2), { mode: 0o600, flag: 'wx' });
    fs.writeFileSync('/private/tmp/seo-geo-release-private/backup-location.json', JSON.stringify({ folder, file: final }), { mode: 0o600 });
    console.log(JSON.stringify({ backupCreated: true, folder, bytes: report.bytes, sha256: report.archiveSha256, postgres: info.version, readOnly: info.read_only, tls: info.tls, tables: fingerprints.length, migrations: migrations.length, relationships, applicationRole: role }));
  } finally { await client.end(); }
}
main().catch(error => { console.error(JSON.stringify({ backupCreated: false, errorCode: error.code || error.name || 'BACKUP_FAILED', privateDiagnosticsOnly: true })); process.exitCode = 1; });
