import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const origin='https://urbangangtour.co.ke',runtime=(await build({entryPoints:['finance-ledger/gateway.mjs'],bundle:true,format:'esm',platform:'node',write:false})).outputFiles[0].text;
const worker=`
 import {financeStorage,handleFinance} from './finance-runtime.mjs';
 export class SharedRateLimiter {constructor(state,env){this.state=state;this.env=env}fetch(req){if(new URL(req.url).hostname!=='finance-ledger.internal')return new Response('base unchanged');return financeStorage(this.state.storage,req,this.env)}}
 export default {fetch(req,env){const current=req.headers.get('X-Fixture-Session')==='owner'?{email:'owner@example.test',version:2,token:'fixture'}:null;return handleFinance(req,current,env)}};
`;
const mf=new Miniflare(convertV4MiniflareOptions({name:'finance-ledger-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{CONTROL_ROOM_APPROVER:'owner@example.test',SESSION_SECRET:'fixture-secret'},modules:[{type:'ESModule',path:'entry.mjs',contents:worker},{type:'ESModule',path:'finance-runtime.mjs',contents:runtime}]}));
const rec={id:'mock:sourceA',event:'Fixture',date:'2026-12-01',amountMinor:100061,kind:'cash-in',status:'confirmed',source:'Fixture statement',description:'Fixture receipt'};
const body=(action,data={})=>JSON.stringify({action,...data});
const request=(action,data={},owner=true,source=origin)=>mf.dispatchFetch(origin+'/admin/finance-ledger/action',{method:'POST',headers:{'Content-Type':'application/json',Origin:source,'X-UGT-Finance':'1',...(owner?{'X-Fixture-Session':'owner'}:{})},body:body(action,data)});
async function read(r){assert.equal(r.status,200,await r.clone().text());return r.json()}
try{
 assert.equal((await request('state',{},false)).status,401);
 assert.equal((await request('state',{},true,'https://elsewhere.test')).status,403);
 const empty=await read(await request('state'));assert.equal(empty.records.length,0);
 const preview=await read(await request('preview',{records:[rec]}));assert.equal(preview.added,1);assert.equal((await read(await request('state'))).records.length,0);
 const commit={records:[rec],digest:preview.digest,expectedRevision:preview.revision};
 const [a,b]=await Promise.all([request('import',commit).then(read),request('import',commit).then(read)]);
 assert.equal(a.added+b.added,1);const persisted=await read(await request('state'));assert.equal(persisted.records.length,1);assert.equal(persisted.totals.cashInMinor,100061);
 await read(await request('archive',{id:rec.id,archived:true,reason:'Test archival',expectedVersion:1,expectedRevision:persisted.revision}));
 assert.equal((await read(await request('state'))).totals.cashInMinor,0);
 assert.equal((await read(await request('history'))).entries.length,2);
 const batch=Array.from({length:40},(_,i)=>({...rec,id:'mock:bulk-'+i,source:'Row '+i,amountMinor:10000+i}));
 const importPreview=await read(await request('preview',{records:batch}));await read(await request('import',{records:batch,digest:importPreview.digest,expectedRevision:importPreview.revision}));
 const before=await read(await request('state'));
 const patches=batch.map((r,i)=>({id:r.id,metadata:{company:'Urban Gang Tour',eventId:'evt-bulk',sector:'high-school',receiptCode:'A'+String(i).padStart(9,'0'),receiptRole:'principal',proofType:'mpesa-statement',proofRef:'Fixture unique source row '+i,paymentStatus:'received'}}));
 const event={eventId:'evt-bulk',name:'School fixture',company:'Urban Gang Tour',sector:'high-school',contractMinor:100000,contractSource:'Source fixture',budgetMinor:40000,budgetSource:'Budget fixture',services:'Hosting'};
 const ep=await read(await request('enrich-preview',{reason:'Fixture profiles',events:[event]}));await read(await request('enrich',{reason:'Fixture profiles',events:[event],digest:ep.digest,expectedRevision:ep.revision}));
 const update={patches,reason:'Fixture 40-row evidence enrichment'};
 const mp=await read(await request('enrich-preview',update));assert.equal(mp.changed,40);assert.equal(mp.conflicts.length,0);
 const commit2={...update,digest:mp.digest,expectedRevision:mp.revision};
 const [c,d]=await Promise.all([request('enrich',commit2).then(read),request('enrich',commit2).then(read)]);assert.equal(c.changed+d.changed,40);
 const after=await read(await request('state'));assert.deepEqual(after.totals,before.totals);assert.equal(after.events.length,1);assert.equal(after.records.filter(r=>r.metadata?.receiptCode).length,40);
 const history=await read(await request('history'));const seq=history.entries[0].sequence;assert.equal(history.entries[0].detailCount,40);
 let cursor=0,count=0;while(cursor!==null){const h=await read(await request('history-detail',{sequence:seq,offset:cursor}));count+=h.entries.length;cursor=h.nextOffset}assert.equal(count,40);
 const tooMany=await request('enrich-preview',{reason:'Bounded fixture',patches:[...patches,{id:'extra',metadata:{company:'X'}}]});assert.equal(tooMany.status,400);
 console.log('Isolated Workerd accounting v2 passed: 40-transaction chunk + separate profile, exact-once concurrent retry, 40 immutable snapshots, old cash preserved, capacity limit.');
}finally{await mf.dispose()}
