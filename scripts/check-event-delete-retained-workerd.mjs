import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const artifacts=await Promise.all(process.argv.slice(2,6).map(p=>readFile(p,'utf8')));
assert.equal(artifacts.length,4);
const hashes=artifacts.map(a=>createHash('sha256').update(a).digest('hex'));
assert.deepEqual(hashes,['7699e628fe0b7cd7f25ed4950a6fd29e6c63f8d21c3000cbf6caf00247c1b47f','dc97d4ac30af79ef702814bdf90e0be0fbfd33a0f557146b6bd5da0ae49aded0','34562d08afb398473294c7e56cd2c7c1ac6cff9a34cde21b9de82ab98ded92aa','794528a207b4eccb4299e2c2f636e5727d808186ebc7f05c1bd10c630ac9e92b']);
const source=await readFile(new URL('../lib/server/ops.ts',import.meta.url),'utf8');
const names=['ops_events','ops_budgets','ops_documents','ops_payments','ops_crew_payouts','ops_expenses','ops_checklist_items','ops_leads','audit_log'];
const pg=new PGlite();
await pg.exec(names.map(n=>{const m=source.match(new RegExp('CREATE TABLE IF NOT EXISTS '+n+' \\([\\s\\S]*?\\n\\);'));assert(m,n);return m[0]}).join('\n'));
await pg.exec("INSERT INTO ops_events(name) VALUES ('Fixture protected'),('Fixture empty'),('Fixture lost');INSERT INTO ops_expenses(event_id,label,amount) VALUES(1,'Fixture expense',100)");
const entry=`
import {retainedChecklist} from './checklist.mjs';
import {retainedPayment} from './payment.mjs';
import {retainedPipelinePromo} from './pipeline.mjs';
import {retainedEventDelete} from './event.mjs';
export default {async fetch(req,env,ctx){
 const mode=req.headers.get('X-Fixture-Role');
 const current=mode==='none'?null:{email:'fixture@example.invalid',token:'fixture-token'};
 const live={fetch:async r=>{if(new URL(r.url).pathname!=='/api/admin/me'||r.headers.get('Cookie')!=='ugt_admin=fixture-token')throw Error('bad fixture provenance');return Response.json({ok:true,email:mode==='mismatch'?'other@example.invalid':'fixture@example.invalid',scope:mode==='owner'?'super_admin':'crew_admin',perms:['ops_payments','ops_payouts','ops_expenses','ops_contacts','ops_pipeline','ops_promos']})}};
 const deps={openPool:()=>({connect:async()=>({query:async(sql,args=[])=>{const r=await env.SQL.fetch('https://fixture.invalid/query',{method:'POST',body:JSON.stringify({sql,args})});if(!r.ok)throw Error('fixture SQL failed');return r.json()},release(){}}),end:async()=>{}})};
 for(const dispatch of [retainedChecklist,retainedPayment,retainedPipelinePromo,retainedEventDelete]){const result=await dispatch(req,current,live,env,ctx,deps);if(result instanceof Response)return result;if(result?.forward)req=result.forward}
 return Response.json({forward:await req.text(),method:req.method,url:req.url});
}}
`;
let sqlCount=0,dropCommit=false;
const mf=new Miniflare(convertV4MiniflareOptions({name:'event-delete-four-guards',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'entry.mjs',contents:entry},...['event','checklist','payment','pipeline'].map((n,i)=>({type:'ESModule',path:n+'.mjs',contents:artifacts[i]}))],serviceBindings:{SQL:async request=>{sqlCount++;const {sql,args}=await request.json();try{const result=await pg.query(sql,args);if(sql==='COMMIT'&&dropCommit){dropCommit=false;return new Response('fixture lost commit',{status:503})}return Response.json(result)}catch{return new Response('fixture SQL failed',{status:500})}}},outboundService:async()=>{throw Error('External network prohibited')}}));
const origin='https://urbangangtour.co.ke',body=id=>({kind:'event.delete',data:{id}});
const send=(d,role='owner',from=origin,path='/api/admin/ops')=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:from,'Content-Type':'application/json','X-Fixture-Role':role},body:typeof d==='string'?d:JSON.stringify(d)});
try{
 assert.equal((await send(body(1),'none')).status,401);
 assert.equal((await send(body(1),'crew')).status,403);
 assert.equal((await send(body(1),'owner','https://other.invalid')).status,403);
 assert.equal((await send(body(1),'mismatch')).status,503);
 for(const d of [{kind:['event.delete'],data:{id:1}},{kind:'event.delete ',data:{id:1}},body(0),body('1.5')])assert.equal((await send(d)).status,400);
 for(const path of ['/api/admin/%6fps','/api/admin/ops%2f','/api//admin/ops','/api/admin/%256fps'])assert.equal((await send(body(1),'owner',origin,path)).status,400);
 assert.equal(sqlCount,0);
 assert.equal((await send(body(1))).status,409);
 const good=await send(body(2),'owner',origin,'/api/admin/ops/');assert.equal(good.status,200);assert.equal((await good.json()).eventDeleteGuardVersion,1);
 assert.equal((await send(body(2))).status,404);
 dropCommit=true;assert.equal((await send(body(3))).status,503);assert.equal((await send(body(3))).status,404);
 assert.equal(Number((await pg.query('SELECT count(*) n FROM ops_events')).rows[0].n),1);
 assert.equal(Number((await pg.query('SELECT count(*) n FROM ops_expenses')).rows[0].n),1);
 assert.equal(Number((await pg.query("SELECT count(*) n FROM audit_log WHERE actor='fixture@example.invalid' AND action='ops.event.delete'")).rows[0].n),2);
 const untouched=' { "kind": "event.save", "data": {"name":"Fixture 😎"} } ';
 assert.equal((await (await send(untouched)).json()).forward,untouched);
 console.log('PASS exact Workerd four-guard chain with actual isolated SQL: protected history, owner-only, retry/unknown, audit and unrelated forwarding; no live DB.');
}finally{await mf.dispose();await pg.close()}
