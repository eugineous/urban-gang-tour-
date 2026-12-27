// Dry-build the real driver in a clean directory. No credentials or database I/O.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFile,mkdtemp,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

const dir=await mkdtemp(join(tmpdir(),'tour-driver-'));
const compatibilityDate='2024-09-23';
const compatibilityFlags=['nodejs_compat','cache_option_enabled'];
try {
  await copyFile('lib/server/supabase-postgres.ts',join(dir,'supabase-postgres.ts'));
  await symlink(resolve('node_modules'),join(dir,'node_modules'),'junction');
  await writeFile(join(dir,'worker.ts'),`
    import {supabasePool} from './supabase-postgres';
    export default {
      async fetch(){
        process.env.SUPABASE_DB_URL='postgres://urban_gang_app.xuepwyrillybipkgyjxk:dummy@aws-1-eu-west-1.pooler.supabase.com:6543/postgres';
        const pool=supabasePool();
        try {
          // Construct only. Never call connect() or query().
          const client=new pool.Client(pool.options);
          return Response.json({
            tls:pool.options.ssl.rejectUnauthorized===true,
            workerSocket:typeof client.connection.stream.startTls==='function',
            sessionGuard:typeof pool.options.onConnect==='function'
          });
        } finally { await pool.end(); }
      }
    };
  `);
  execFileSync(process.execPath,[resolve('node_modules/wrangler/bin/wrangler.js'),
    'deploy','worker.ts','--name','pg-probe','--dry-run','--compatibility-date',compatibilityDate,
    '--compatibility-flags',...compatibilityFlags,'--outdir','bundle'],{
    cwd:dir,env:{PATH:process.env.PATH,HOME:dir,WRANGLER_SEND_METRICS:'false'},timeout:60000
  });
  const runtime=new Miniflare(convertV4MiniflareOptions({
    host:'127.0.0.1',workers:[{
      name:'pg-probe',modules:true,modulesRoot:dir,scriptPath:join(dir,'bundle/worker.js'),
      compatibilityDate,compatibilityFlags,outboundService:()=>new Response(null,{status:503})
    }]
  }));
  try {
    const res=await runtime.dispatchFetch('http://localhost/');
    assert.equal(res.status,200);
    assert.deepEqual(await res.json(),{tls:true,workerSocket:true,sessionGuard:true});
    console.log('Worker driver construction passed. No database connection opened.');
  } finally {await runtime.dispose();}
} finally {await rm(dir,{recursive:true,force:true});}
