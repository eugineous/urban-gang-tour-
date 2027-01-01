import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const artifact=await readFile(process.argv[2],'utf8');
const checklist=process.argv[3]?await readFile(process.argv[3],'utf8'):null;
const payment=process.argv[4]?await readFile(process.argv[4],'utf8'):null;
const origin='https://urbangangtour.co.ke';
const entry=`
 import {retainedPipelinePromo} from './ugt-pipeline-promo-retained-runtime.mjs';
 ${checklist?"import {retainedChecklist} from './ugt-checklist-retained-runtime.mjs';":''}
 ${payment?"import {retainedPayment} from './ugt-payment-retained-runtime.mjs';":''}
 export default {async fetch(req,env,ctx){
  const mode=req.headers.get('X-Fixture-Role')||'none';
  const current=mode==='none'?null:{email:'fixture@example.invalid',token:'fixture-token'};
  const live={fetch:async r=>{if(new URL(r.url).pathname!=='/api/admin/me'||r.headers.get('Cookie')!=='ugt_admin=fixture-token')throw Error('bad session provenance');return Response.json({ok:true,email:mode==='mismatch'?'someone@example.invalid':'fixture@example.invalid',scope:mode==='owner'?'super_admin':mode==='strange'?'unknown_role':'crew_admin',perms:mode==='pipeline'?['ops_pipeline']:mode==='promo'?['ops_promos']:mode==='allowed'||mode==='overflow'||mode==='broken'||mode==='strange'?['ops_pipeline','ops_promos']:[]})}};
  let opens=0;
  const deps={openPool:()=>{opens++;if(mode==='broken')throw Error('fixture outage');return {connect:async()=>({query:async(sql,args)=>{
      if(sql.startsWith('SELECT l.*,')||sql.startsWith('SELECT p.*,'))return {rows:mode==='overflow'?Array.from({length:501},(_,i)=>({id:i+1})):[]};
      if(sql.startsWith('WITH changed AS (UPDATE ops_leads l SET stage=')){
       if(args[3]!=='a'.repeat(32))return {rows:[]};
       if(args[0]!=='contacted'||args[2]!==1||args[4]!=='fixture@example.invalid')throw Error('incorrect mutation values or actor');
       return {rows:[{id:1,stage:'contacted',revision:'b'.repeat(32)}]};
      }
      if(sql.startsWith('WITH changed AS (DELETE FROM ops_promos'))return {rows:[]};
      throw Error('unexpected fixture SQL, DDL or seed');
    },release(){}}),end:async()=>{}}}};
  ${checklist?`const prior=await retainedChecklist(req,current,live,env,ctx,{openPool:()=>{throw Error('Unexpected checklist database access')}});if(prior instanceof Response)return prior;if(prior?.forward)req=prior.forward;`:''}
  ${payment?`const pay=await retainedPayment(req,current,live,env,ctx,{openPool:()=>{throw Error('Unexpected payment database access')}});if(pay instanceof Response)return pay;if(pay?.forward)req=pay.forward;`:''}
  const result=await retainedPipelinePromo(req,current,live,env,ctx,deps);
  if(result instanceof Response){const h=new Headers(result.headers);h.set('X-Fixture-Opens',String(opens));return new Response(result.body,{status:result.status,headers:h});}
  if(result?.forward)return Response.json({forward:await result.forward.text(),contentType:result.forward.headers.get('content-type'),url:result.forward.url,method:result.forward.method,role:result.forward.headers.get('X-Fixture-Role')});
  return new Response('unrelated request');
 }};
`;
const mf=new Miniflare(convertV4MiniflareOptions({name:'pipeline-promo-module-fixture',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'entry.mjs',contents:entry},{type:'ESModule',path:'ugt-pipeline-promo-retained-runtime.mjs',contents:artifact},...(checklist?[{type:'ESModule',path:'ugt-checklist-retained-runtime.mjs',contents:checklist}]:[]),...(payment?[{type:'ESModule',path:'ugt-payment-retained-runtime.mjs',contents:payment}]:[])],outboundService:async()=>{throw Error('No external network allowed in fixture')}}));
const get=(view,role='allowed',method='GET',path='/api/admin/ops')=>mf.dispatchFetch(origin+path+'?view='+view,{method,headers:{'X-Fixture-Role':role}});
const post=(body,role='allowed',from=origin,path='/api/admin/ops')=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:from,'Content-Type':'application/json','X-Fixture-Role':role},body});
const move=(revision='a'.repeat(32))=>JSON.stringify({kind:'lead.move',data:{id:1,stage:'contacted',lostReason:'',expectedRevision:revision}});
try{
 for(const view of ['leads','promos']){
  assert.equal((await get(view,'none')).status,401);
  const denied=await get(view,view==='leads'?'promo':'pipeline');assert.equal(denied.status,403);assert.equal(denied.headers.get('X-Fixture-Opens'),'0');
  assert.equal((await get(view,'mismatch')).status,503);
  assert.equal((await get(view,'strange')).status,403);
  const allowed=await get(view,view==='leads'?'pipeline':'promo');assert.equal(allowed.status,200);assert.deepEqual(await allowed.json(),{ok:true,rows:[],complete:true});assert.match(allowed.headers.get('cache-control'),/no-store/);
  assert.equal((await get(view,'owner')).status,200);
  assert.equal((await get(view,'overflow')).status,409);
  assert.equal((await get(view,'broken')).status,503);
  assert.equal((await get(view,'allowed','HEAD')).status,405);
  assert.equal((await get('%20'+view+'%20')).status,400);
  assert.equal((await get(view,'allowed','GET','/api/admin/ops/')).status,200);
 }
 if(payment)assert.equal((await post(JSON.stringify({kind:'payment.record',data:{}}),'promo')).status,403);
 if(checklist)assert.equal((await post(JSON.stringify({kind:'checklist.item.toggle',data:{}}),'promo')).status,403);
 assert.equal((await post(move(),'none')).status,401);assert.equal((await post(move(),'promo')).status,403);
 assert.equal((await post(move(),'allowed','https://example.invalid')).status,403);
 assert.equal((await post(JSON.stringify({kind:'lead.move',data:{id:1,stage:'contacted'}}))).status,409);
 assert.equal((await post(move('c'.repeat(32)))).status,409);
 const saved=await post(move(),'pipeline');assert.equal(saved.status,200);assert.equal((await saved.json()).row.revision,'b'.repeat(32));
 assert.equal((await post(JSON.stringify({kind:'promo.delete',data:{id:2,expectedRevision:'a'.repeat(32)}}),'promo')).status,409);
 for(const path of ['/api/admin/%6fps','/api/admin/ops%2f','/api//admin/ops','/api/admin/%256fps'])assert.equal((await post(move(),'allowed',origin,path)).status,400,path);
 const prefix=new TextEncoder().encode('{"kind":"lead.move","data":{"note":"');const suffix=new TextEncoder().encode('"}}');const utf=new Uint8Array(prefix.length+1+suffix.length);utf.set(prefix);utf[prefix.length]=255;utf.set(suffix,prefix.length+1);assert.equal((await post(utf)).status,400);
 assert.equal((await post('{invalid')).status,400);assert.equal((await post(JSON.stringify({kind:['lead.move'],data:{}}))).status,400);
 for(const kind of [' lead.move','lead.move ','lead.unknown','promo.unknown','promo.save'+'x'.repeat(80),' '.repeat(80)+'lead.move'])assert.equal((await post(JSON.stringify({kind,data:{}}))).status,400,kind);
 const other=' { "kind":"tourEvent.save", "data":{"label":"Nairobi 😎","note":"'+ 'x'.repeat(1024*900)+'"} } ';
 const forwarded=await (await post(other,'promo')).json();assert.equal(forwarded.forward,other);assert.equal(forwarded.contentType,'application/json');assert.equal(forwarded.url,origin+'/api/admin/ops');assert.equal(forwarded.role,'promo');assert.equal(forwarded.method,'POST');
 assert.equal((await post('{"kind":"other.kind","data":"'+ 'x'.repeat(1024*1024)+'"}')).status,413);
 assert.equal(await (await get('events')).text(),'unrelated request');
 console.log('PASS exact compiled pipeline/promo Workerd guard, scoped authorization, no DDL, bounded forwarding, explicit conflict/overflow; SHA '+createHash('sha256').update(artifact).digest('hex')+(checklist?' with exact checklist bridge':'')+(payment?' and exact payment bridge':''));
}finally{await mf.dispose()}
