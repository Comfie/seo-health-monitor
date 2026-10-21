/* eslint-disable @typescript-eslint/no-require-imports -- isolated validation driver */
// Reuse the existing GEO behavioral assertions against native PostgreSQL, not PGlite.
// Run after phase3a-pg18-rehearsal.cjs on an empty geo_fixtures database only.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { Client } = require('pg');
async function main() {
  assert.equal(process.env.GEO_REHEARSAL_CONFIRM, 'isolated-postgres18-only');
  const credentials = JSON.parse(fs.readFileSync(path.join(process.env.GEO_REHEARSAL_PRIVATE, 'local-databases.json')));
  const config = { host: '127.0.0.1', port: 5432, database: 'geo_fixtures', user: 'geo_fixture_app', password: credentials.fixturePassword };
  const c = new Client(config); await c.connect();
  try {
    assert.match((await c.query('show server_version')).rows[0].server_version,/^18\./);
    assert.equal((await c.query('select count(*)::int n from auth_user')).rows[0].n,0, 'Native fixtures require an empty isolated database');
    assert.equal((await c.query('select count(*)::int n from drizzle.__drizzle_migrations')).rows[0].n,7);
    assert.equal((await c.query("select has_schema_privilege(current_user,'public','CREATE') allowed")).rows[0].allowed,false);
  } finally { await c.end(); }
  const target = 'tests/geo-native-release.test.ts';
  let source = fs.readFileSync('tests/geo-routes.test.ts','utf8');
  source = source.replace('import { PGlite } from "@electric-sql/pglite";', 'import { Pool } from "pg";');
  source = source.replace('import { drizzle } from "drizzle-orm/pglite";', 'import { drizzle } from "drizzle-orm/node-postgres";');
  source = source.replace('import { migrate } from "drizzle-orm/pglite/migrator";','');
  source = source.replace('new PGlite()', 'new Pool(JSON.parse(process.env.GEO_NATIVE_FIXTURE_CONFIG!))');
  source = source.replace('await migrate(drizzle(client), { migrationsFolder: "drizzle-saas" }); ', '');
  source = source.replace('await client.close()', 'await client.end()');
  source = source.replace('}, 60_000);','}, 180_000);');
  assert(!source.includes('new PGlite')); assert(!source.includes('await migrate'));
  fs.writeFileSync(target,source,{flag:'wx',mode:0o600});
  try {
    const result = spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run',target,'--testTimeout=60000'], { env:{...process.env,GEO_NATIVE_FIXTURE_CONFIG:JSON.stringify(config)},stdio:'inherit' });
    assert.equal(result.status,0,'Native PostgreSQL GEO route assertions failed');
  } finally { fs.unlinkSync(target); }
}
main().catch(e=>{console.error(JSON.stringify({passed:false,code:e.code||e.name,message:e.name==='AssertionError'?e.message:'Private isolated validation failed'}));process.exitCode=1;});
