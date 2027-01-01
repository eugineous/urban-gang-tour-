// Run with Node+Miniflare, isolated PGlite. This fixture supplies the SQL
// adapter via a local binding; it cannot test the production driver or provider.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const artifact=await readFile(process.argv[2],'utf8'),checklist=await readFile(process.argv[3],'utf8');
const source=await readFile(new URL('../lib/server/ops.ts',import.meta.url),'utf8');
const schema=['ops_events','ops_doc_counters','ops_documents','ops_payments','audit_log'].map(name=>{const m=source.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\n\\);'));assert(m);return m[0]}).join('\n');
const pg=new PGlite();
const origin='https://urbangangtour.co.ke';
let sqlCount=0,postCount=0,dropCommit=false;
const entry=`
 import {retainedChecklist} from './checklist.mjs';
 import {retainedPayment} from './payment.mjs';
 export default {async fetch(req,env,ctx){
  const role=req.headers.get('X-Fixture-Role');
  const current=role==='none'?null:{email:'fixture@example.invalid',token:'fixture-token'};
  const live={fetch:async r=>{
   if(new URL(r.url).pathname!=='/api/admin/me'||r.headers.get('Cookie')!=='ugt_admin=fixture-token')throw Error('bad provenance');
   if(role==='unavailable')return new Response('',{status:503});
   return Response.json({ok:true,email:role==='wrong-email'?'other@example.invalid':'fixture@example.invalid',scope:role==='owner'?'super_admin':'crew_admin',perms:role==='payments'?['ops_payments']:role==='invoices'?['ops_invoices']:role==='checklists'?['ops_checklists']:[]})
  }};
  const deps={now:()=>new Date('2026-12-31T21:30:00Z'),openPool:()=>({connect:async()=>({query:async(sql,args=[])=>{
   const r=await env.SQL.fetch('https://fixture.invalid/query',{method:'POST',body:JSON.stringify({sql,args})});
   if(!r.ok)throw Error('fixture SQL failed');return r.json();
  },release(){}}),end:async()=>{}})};
  const check=await retainedChecklist(req,current,live,env,ctx,deps);
  if(check instanceof Response)return check;if(check?.forward)req=check.forward;
  const payment=await retainedPayment(req,current,live,env,ctx,deps);
  if(payment instanceof Response)return payment;if(payment?.forward)req=payment.forward;
  return Response.json({forward:await req.text(),method:req.method,url:req.url});
 }}
`;
await pg.exec(schema);
await pg.query("INSERT INTO ops_events(name) VALUES ('fixture event'),('fixture other')");
const inv=(await pg.query("INSERT INTO ops_documents(doc_type,doc_number,event_id,bill_to,lines,status) VALUES ('invoice','FIXTURE-INV',1,$1,$2,'sent') RETURNING id",[JSON.stringify({name:'Fixture School'}),JSON.stringify([{label:'Fixture event',qty:1,amount:100}])])).rows[0].id;
const mf=new Miniflare(convertV4MiniflareOptions({name:'payment-retained-fixture',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'entry.mjs',contents:entry},{type:'ESModule',path:'checklist.mjs',contents:checklist},{type:'ESModule',path:'payment.mjs',contents:artifact}],serviceBindings:{SQL:async request=>{
 const {sql,args}=await request.json();sqlCount++;if(sql.startsWith('INSERT INTO ops_payments'))postCount++;
 try{const result=await pg.query(sql,args);if(sql==='COMMIT'&&dropCommit){dropCommit=false;return new Response('fixture lost committed response',{status:503})}return Response.json(result)}catch{return new Response('fixture SQL failed',{status:500})}
}},outboundService:async()=>{throw Error('External network prohibited')}}));
const dep={kind:'payment.record',data:{eventId:1,amount:100,method:'mpesa',reference:'FIXTURE-WORKER'}};
const invoice={kind:'payment.record',data:{...dep.data,invoiceId:inv,reference:'FIXTURE-INV-PAID'}};
const send=(body,role='payments',from=origin,path='/api/admin/ops')=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:from,'Content-Type':'application/json','X-Fixture-Role':role},body:typeof body==='string'?body:JSON.stringify(body)});
try{
 assert.equal((await send(dep,'none')).status,401);assert.equal((await send(dep,'invoices')).status,403);assert.equal((await send(invoice,'payments')).status,403);assert.equal((await send(dep,'checklists')).status,403);assert.equal((await send(dep,'unavailable')).status,503);assert.equal((await send(dep,'wrong-email')).status,503);assert.equal((await send(dep,'owner','https://evil.invalid')).status,403);
 assert.equal((await send({...dep,data:{...dep.data,reference:''}})).status,400);
 for(const kind of [['payment.record'],' payment.record','payment.record ','payment.record'+'x'.repeat(80),'payment.unknown'])assert.equal((await send({...dep,kind})).status,400);
 for(const path of ['/api/admin/%6fps','/api/admin/ops%2f','/api//admin/ops','/api/admin/%256fps'])assert.equal((await send(dep,'owner',origin,path)).status,400,path);
 assert.equal(sqlCount,0,'denied/invalid cases must never open payment SQL');
 const newResponse=await send(dep,'payments',origin,'/api/admin/ops/');assert.equal(newResponse.status,200);assert.equal(newResponse.headers.get('cache-control'),'private, no-store');const first=await newResponse.json();assert.equal(first.replayed,false);assert.equal(first.paymentRecordVersion,1);assert.equal(first.row.paid_on,'2027-01-01');
 const replay=await (await send({...dep,data:{...dep.data,reference:' fixture-worker '}})).json();assert.equal(replay.replayed,true);assert.equal(replay.paymentRecordVersion,1);assert.equal(replay.row.id,first.row.id);assert.equal(postCount,1);
 const conflict=await send({...dep,data:{...dep.data,eventId:2}});assert.equal(conflict.status,409);assert.deepEqual(await conflict.json(),{error:'payment_reference_requires_reconciliation'});
 const paid=await (await send(invoice,'invoices')).json();assert.equal(paid.invoiceStatus,'paid');assert.equal(paid.receipt.doc_number,'UGT-RCT-2027-001');
 const paidAgain=await (await send(invoice,'invoices')).json();assert.equal(paidAgain.replayed,true);assert.equal(paidAgain.receipt.id,paid.receipt.id);assert.equal(postCount,2);
 dropCommit=true;
 const lost={...dep,data:{...dep.data,reference:'FIXTURE-LOST-WORKER'}};
 const unknown=await send(lost,'payments');assert.equal(unknown.status,503);assert.deepEqual(await unknown.json(),{error:'payment_outcome_unconfirmed_reconcile_reference'});
 const lostReplay=await (await send(lost,'payments')).json();assert.equal(lostReplay.replayed,true);assert.equal(postCount,3);
 const other=' { "kind": "event.save", "data": {"name":"Fixture 😎"} } ';
 const forwarded=await (await send(other)).json();assert.equal(forwarded.forward,other);assert.equal(forwarded.method,'POST');assert.equal(forwarded.url,origin+'/api/admin/ops');
 const checklistResponse=await send({kind:'checklist.item.toggle',data:{id:1}},'checklists');assert.equal(checklistResponse.status,400);
 assert.equal(Number((await pg.query('SELECT count(*) AS n FROM ops_payments')).rows[0].n),3);
 assert.equal(Number((await pg.query("SELECT count(*) AS n FROM ops_documents WHERE doc_type='receipt'")).rows[0].n),1);
 console.log('PASS Workerd composed checklist/payment dispatcher role/origin/path normalization, identical forwarding, SQL replay/receipt; payment SHA '+createHash('sha256').update(artifact).digest('hex')+' checklist SHA '+createHash('sha256').update(checklist).digest('hex'));
}finally{await mf.dispose();await pg.close()}
