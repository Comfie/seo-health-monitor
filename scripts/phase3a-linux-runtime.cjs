/* eslint-disable @typescript-eslint/no-require-imports -- isolated Linux runtime verification */
// Real HTTP web/worker flow. Only synthetic identities in fixed loopback geo_fixtures.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { Client } = require('pg');
const { hashPassword } = require('better-auth/crypto');
const pause = ms => new Promise(r=>setTimeout(r,ms));
async function main() {
  assert.equal(process.env.GEO_REHEARSAL_CONFIRM,'isolated-postgres18-only');
  assert.equal(process.platform,'linux'); assert(process.getuid() !== 0);
  const dir = process.env.GEO_REHEARSAL_PRIVATE;
  const credentials = JSON.parse(fs.readFileSync(path.join(dir,'local-databases.json')));
  const url = new URL('postgresql://geo_fixture_app@127.0.0.1:5432/geo_fixtures'); url.password=credentials.fixturePassword;
  const db = new Client({connectionString:url.href}); await db.connect();
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'geo-linux-http-')); fs.chmodSync(root,0o700);
  const app = path.join(root,'app'); fs.cpSync('.next/standalone',app,{recursive:true,filter:p=>!path.basename(p).startsWith('.env')});
  fs.cpSync('.next/static',path.join(app,'.next/static'),{recursive:true}); fs.cpSync('public',path.join(app,'public'),{recursive:true});
  const origin='https://geo-release.example.test'; const base='http://127.0.0.1:3064';
  const secret=()=>crypto.randomBytes(32).toString('hex');
  // Complete allowlist: never inherit Railway credentials or configured provider keys.
  const env = {PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',PORT:'3064',HOSTNAME:'127.0.0.1',PHASE2_ENABLED:'true',PHASE2_UNIFIED:'true',PHASE2_DATABASE_URL:url.href,PHASE2_ORIGIN:origin,APP_URL:origin,APP_SECRET:secret(),PHASE2_AUTH_SECRET:secret(),AUTH_PASSWORD:secret(),PHASE2_REGISTRATION:'closed',PHASE2_WORKER:'off',EMAIL_TRANSPORT:'resend',RESEND_API_KEY:'isolated-invalid-no-email-sent',EMAIL_FROM:'release@example.invalid',EMAIL_RECIPIENT_ALLOWLIST:'nobody@example.invalid',DATABASE_PATH:path.join(root,'unused.sqlite'),PHASE2_LIMIT_PAGES_PER_SCAN:'1',PHASE2_LIMIT_AUDITS_PER_MONTH:'10',PHASE2_LIMIT_AI_PER_MONTH:'0',PHASE2_LIMIT_PAGESPEED_PER_MONTH:'0',PHASE2_GLOBAL_AI_USD_PER_DAY:'0',PHASE2_GLOBAL_PAGESPEED_PER_DAY:'0',PHASE2_PAGESPEED_PAGES_PER_AUDIT:'0',PHASE2_GLOBAL_MAX_RUNNING:'1',PHASE2_WORKER_CONCURRENCY:'1'};
  const log = fs.openSync(path.join(dir,'linux-http-runtime-private.log'),'w',0o600);
  let web,worker; const report={commit:'1a071fa3a227cb9525349d6957da9adfb69e40f2',platform:process.platform,arch:process.arch,node:process.version,uid:process.getuid(),target:'loopback PostgreSQL 18 synthetic geo_fixtures',providerCalls:0,assertions:[]};
  const check=(condition,label)=>{assert(condition,label);report.assertions.push(label);};
  async function request(route,cookie='',body,method=body===undefined?'GET':'POST') {
    // Loopback transport is HTTP; do not advertise TLS to a plaintext local socket.
    // Canonical Origin still exercises HTTPS CSRF configuration; cookies are explicit.
    return fetch(base+route,{method,redirect:'manual',headers:{host:'geo-release.example.test',origin,'content-type':'application/json',cookie},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(60000)});
  }
  try {
    check((await db.query('select current_database() db')).rows[0].db==='geo_fixtures','fixed isolated database');
    const password=secret()+'!Aa'; const customers=[];
    for (let n=0;n<2;n++) {
      const user=crypto.randomUUID(),tenant=crypto.randomUUID(),email=`linux-release-${crypto.randomUUID()}@example.invalid`;
      await db.query('insert into auth_user(id,name,email,email_verified,created_at,updated_at) values($1,$2,$3,true,now(),now())',[user,'Linux synthetic tenant',email]);
      await db.query('insert into auth_account(id,account_id,user_id,provider_id,password,created_at,updated_at) values($1,$2,$2,\'credential\',$3,now(),now())',[crypto.randomUUID(),user,await hashPassword(password)]);
      await db.query('insert into tenants(id,name,personal_user_id) values($1,$2,$3)',[tenant,'Linux synthetic tenant',user]);
      await db.query("insert into memberships(tenant_id,user_id,role) values($1,$2,'owner')",[tenant,user]);
      customers.push({user,tenant,email});
    }
    web=spawn(process.execPath,['server.js'],{cwd:app,env,stdio:['ignore',log,log]});
    let ready=false;
    for(let i=0;i<90;i++){try{if((await request('/api/health')).ok){ready=true;break;}}catch{} await pause(1000);}
    check(ready,'Linux standalone readiness');
    for(const c of customers){const r=await request('/api/beta/auth/sign-in/email','',{email:c.email,password});check(r.status===200,'real HTTP sign-in');c.cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');check(!!c.cookie,'session cookie issued');}
    const [a,b]=customers;
    check((await request('/api/beta/geo?website=1')).status===401,'anonymous GEO denied');
    let r=await request('/api/beta/websites',a.cookie,{url:'https://example.com/',displayName:'Linux public example crawl'});check(r.status===201,'website added with tenant session');const site=(await r.json()).website.id;
    r=await request('/api/beta/audits',a.cookie,{websiteId:site});check(r.status===202,'existing SEO job admitted');const audit=(await r.json()).audit.id;
    worker=spawn(process.execPath,['--conditions=react-server','dist/beta-worker.mjs'],{cwd:process.cwd(),env,stdio:['ignore',log,log]});
    let state;
    for(let i=0;i<180;i++){state=(await db.query('select status,pages_scanned from audits where id=$1',[audit])).rows[0];if(['completed','failed','cancelled'].includes(state.status))break;await pause(1000);}
    check(state.status==='completed','independent Linux worker completed safe public crawl');check(state.pages_scanned<=1,'one-page crawl limit');
    const rows=(await db.query('select id,result from geo_assessments where source_audit_id=$1',[audit])).rows;check(rows.length===1,'worker committed GEO with SEO');const first=rows[0].id;
    r=await request('/api/beta/geo',a.cookie,{websiteId:site});check(r.status===200,'GEO assessment HTTP');check((await r.json()).id===first,'repeat assessment reuses source');
    for(const format of ['json','pdf','csv','md','fix']){
      r=await request(`/api/beta/geo/${first}/export?format=${format}`,a.cookie);check(r.status===200,format+' report HTTP');check(r.headers.get('cache-control')==='private, no-store',format+' report private');const bytes=Buffer.from(await r.arrayBuffer());check(bytes.length>100,format+' report populated');if(format==='pdf')check(bytes.subarray(0,5).toString()==='%PDF-','PDF signature');
      check((await request(`/api/beta/geo/${first}/export?format=${format}`,b.cookie)).status===404,format+' foreign tenant denied');
    }
    check((await request(`/api/beta/geo/${first}`,b.cookie)).status===404,'foreign assessment denied');
    check((await request(`/api/beta/websites/${site}/geo-profile`,b.cookie,{name:'Forbidden'},'PUT')).status===404,'foreign profile update denied');
    r=await request(`/api/beta/websites/${site}/geo-profile`,a.cookie,{name:'Owner confirmed synthetic example'},'PUT');check(r.status===200,'owner profile confirmation');
    r=await request('/api/beta/geo',a.cookie,{websiteId:site});check(r.status===200,'assessment after confirmation');const second=(await r.json()).id;check(second!==first,'new immutable profile revision');
    check((await request(`/api/beta/geo/compare?a=${first}&b=${second}`,a.cookie)).status===200,'history comparison HTTP');
    r=await request('/api/beta/account/export',a.cookie,{password});check(r.status===200,'account export HTTP');const exported=await r.json();check(exported.geoAssessments.length===2&&exported.geoProfiles.length===1,'account export includes owned GEO');
    r=await request(`/beta/geo?website=${site}`,a.cookie);check(r.status===200,'production GEO page renders');check((await r.text()).includes('GEO Readiness'),'production GEO HTML content');
    const usage=(await db.query("select kind,sum(units)::int units from usage_records where tenant_id=$1 group by kind",[a.tenant])).rows;check(usage.length===1&&usage[0].kind==='audit'&&usage[0].units===1,'GEO reruns incur no crawl or provider usage');
    r=await request('/api/beta/account/delete',a.cookie,{password,confirmation:'DELETE MY ACCOUNT'});check(r.status===200,'synthetic account deletion HTTP');
    check((await db.query('select count(*)::int n from geo_assessments where tenant_id=$1',[a.tenant])).rows[0].n===0,'deletion removes GEO');
    check((await db.query('select count(*)::int n from tenants where id=$1',[b.tenant])).rows[0].n===1,'deletion preserves other tenant');
    report.publicCrawl={url:'https://example.com/',pages:state.pages_scanned,source:'actual secure HTTP crawler in standalone worker',readiness:rows[0].result.score,coverage:rows[0].result.coverage};
    report.passed=true;fs.writeFileSync(path.join(dir,'linux-http-verification.json'),JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify({passed:true,assertions:report.assertions.length,publicCrawl:report.publicCrawl}));
  } finally {
    for(const child of [worker,web])if(child){child.kill('SIGTERM');await Promise.race([new Promise(r=>child.once('exit',r)),pause(25000)]);if(child.exitCode===null)child.kill('SIGKILL');}
    fs.closeSync(log);await db.end();
  }
}
main().catch(e=>{console.error(JSON.stringify({passed:false,code:e.code||e.name,message:e.name==='AssertionError'?e.message:'Inspect private isolated runtime log'}));process.exitCode=1;});
