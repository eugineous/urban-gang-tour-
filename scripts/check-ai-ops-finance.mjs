import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {opsStorage,resource} from '../ai-ops/service.mjs';
import {handleOps} from '../ai-ops/gateway.mjs';
import {financeStorage} from '../finance-ledger/service.mjs';
const env={SESSION_SECRET:'isolated-fixture-only',CONTROL_ROOM_APPROVER:'owner@example.test'};
function storage(){
 let db=new Map(),queue=Promise.resolve();
 const access=m=>({get:async k=>m.get(k),put:async(k,v)=>m.set(k,v),delete:async k=>m.delete(k),list:async({prefix,limit})=>new Map([...m].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});
 return { ...Object.fromEntries(['get','put','delete','list'].map(k=>[k,(...a)=>access(db)[k](...a)])),getAlarm:async()=>null,setAlarm:async()=>{},size:()=>db.size, transaction:fn=>{const task=queue.then(async()=>{const staged=new Map(db),result=await fn(access(staged));db=staged;return result});queue=task.catch(()=>{});return task}};
}
function setup(){
 const ops=storage(),ledger=storage(),calls=[];
 const e={...env,UGT_RATE_LIMITER:{idFromName:x=>x,get:id=>({fetch:async(url,p)=>{
   if(id==='control-ai-ops-v1')return opsStorage(ops,new Request(url,p),e);
   if(id==='control-finance-ledger-v1'){calls.push(JSON.parse(p.body));return financeStorage(ledger,new Request(url,p),e);}
   if(id==='control-mail-v1')return Response.json({accounts:[{id:'mail',provider:'gmail',email:'fixture@gmail.com',addresses:['fixture@gmail.com']}]});
   return Response.json({accounts:[]});
 }})}};
 const direct=async p=>{const r=await opsStorage(ops,new Request('https://ai-ops.internal/action',{method:'POST',body:JSON.stringify(p)}),e);return {status:r.status,data:await r.json()}};
 const owner=(action,p={})=>direct({owner:true,action,session:'fixture',...p});
 const authorize=async()=>{const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',verifier='q'.repeat(43),code_challenge=createHash('sha256').update(verifier).digest('base64url');
  const r=(await direct({action:'oauth_register',redirect_uris:[redirect_uri]})).data;
  const a=(await owner('oauth_grant',{client_id:r.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'fixture',code_challenge,code_challenge_method:'S256'})).data;
  return (await direct({action:'oauth_exchange',client_id:r.client_id,redirect_uri,resource,grant_type:'authorization_code',code:a.code,code_verifier:verifier})).data.access_token;
 };
 const live={fetch:async()=>Response.json({ok:true,scope:'super_admin',email:env.CONTROL_ROOM_APPROVER})};
 const rpc=async(token,method,params)=>{const r=await handleOps(new Request('https://urbangangtour.co.ke/api/ai-ops/mcp',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),null,live,e,{});const j=r.status===401?null:await r.json();return {status:r.status,j,data:j?.result?.content?.[0]?.text?JSON.parse(j.result.content[0].text):null,error:j?.result?.isError||!!j?.error};};
 const tool=(token,name,args)=>rpc(token,'tools/call',{name,arguments:args});
 return {ops,ledger,calls,e,direct,owner,authorize,rpc,tool};
}
const record={id:'fixture:one',event:'Example school',date:'2026-07-01',kind:'cash-in',status:'unresolved',amountMinor:100001,source:'fixture receipt',description:'Awaiting evidence',note:''};
test('finance defaults denied, old OAuth token invalidated, new grant only exposes bounded finance tools',async()=>{
 const s=setup();await s.owner('activate',{mailboxes:[{id:'mail',from:'fixture@gmail.com',canRead:true}]});
 const token=await s.authorize();assert.ok(token);
 assert.equal((await s.owner('state')).data.config.financeLedger,false);
 assert.equal((await s.rpc(token,'tools/list')).j.result.tools.some(t=>t.name.startsWith('finance_ledger')),false);
 assert.equal((await s.tool(token,'finance_ledger_read',{section:'summary'})).error,true);
 assert.equal(s.calls.length,0);
 assert.equal((await s.direct({token:'x'.repeat(43),tool:'finance_ledger_read',args:{section:'records'}})).status,401);
 assert.equal((await s.owner('finance_grant',{enabled:'true'})).status,400);
 assert.equal((await s.owner('finance_grant',{enabled:true})).data.changed,true);
 assert.equal((await s.rpc(token,'tools/list')).status,401);
 const next=await s.authorize();assert.ok(next);
 assert.equal((await s.rpc(next,'tools/list')).j.result.tools.filter(t=>t.name.startsWith('finance_ledger')).length,3);
 assert.equal((await s.tool(next,'finance_ledger_read',{section:'summary'})).data.revision,0);
 await s.owner('workflow',{department:'Finance',enabled:false});
 assert.equal((await s.tool(next,'finance_ledger_read',{section:'records'})).error,true);
 await s.owner('finance_grant',{enabled:false});
 assert.equal((await s.rpc(next,'tools/list')).status,401);
});
test('signed DO import and enrichment require exact live preview, preserve unresolved cash, reject changed revision',async()=>{
 const s=setup();assert.equal((await s.owner('activate',{financeLedger:true})).status,200);
 const token=await s.authorize();const payload_json=JSON.stringify({records:[record]});
 const preview=(await s.tool(token,'finance_ledger_preview',{kind:'import',payload_json})).data;
 assert.equal(preview.revision,0);assert.equal(preview.totals.cashInMinor,0);assert.equal(preview.totals.unresolved,1);assert.equal(s.ledger.size(),0);
 const args={kind:'import',payload_json,digest:preview.digest,expected_revision:preview.revision,confirm:true};
 assert.equal((await s.tool(token,'finance_ledger_apply',{...args,confirm:false})).error,true);
 assert.equal((await s.tool(token,'finance_ledger_apply',{...args,digest:'0'.repeat(64)})).error,true);
 assert.equal((await s.tool(token,'finance_ledger_apply',{...args,payload_json:JSON.stringify({records:[{...record,status:'confirmed'}]})})).error,true);
 assert.equal((await s.tool(token,'finance_ledger_apply',{...args,expected_revision:1})).error,true);
 assert.equal((await s.tool(token,'finance_ledger_apply',args)).data.saved,true);
 assert.equal((await s.tool(token,'finance_ledger_apply',args)).error,true);
 const read=(await s.tool(token,'finance_ledger_read',{section:'records'})).data;assert.equal(read.rows.length,1);assert.equal(read.rows[0].status,'unresolved');assert.equal(read.revision,1);
 const enrich=JSON.stringify({patches:[{id:record.id,metadata:{company:'Urban Gang Tour'}}],events:[],reason:'Fixture classification'});
 const ep=await s.tool(token,'finance_ledger_preview',{kind:'enrich',payload_json:enrich});assert.equal(ep.error,false,JSON.stringify(ep));assert.equal(ep.data.conflicts.length,0);
 const other=JSON.stringify({records:[{...record,id:'fixture:two',source:'Second',amountMinor:123,status:'confirmed'}]});
 const op=(await s.tool(token,'finance_ledger_preview',{kind:'import',payload_json:other})).data;
 assert.equal((await s.tool(token,'finance_ledger_apply',{kind:'import',payload_json:other,digest:op.digest,expected_revision:op.revision,confirm:true})).data.saved,true);
 assert.equal((await s.tool(token,'finance_ledger_apply',{kind:'enrich',payload_json:enrich,digest:ep.data.digest,expected_revision:ep.data.revision,confirm:true})).error,true);
 assert.equal((await s.tool(token,'finance_ledger_read',{section:'records',offset:1,expected_revision:1})).error,true);
 assert.equal((await s.tool(token,'finance_ledger_preview',{kind:'import',payload_json:JSON.stringify({records:[record],action:'archive'})})).error,true);
 assert.equal((await s.tool(token,'finance_ledger_apply',{kind:'correct',payload_json,digest:preview.digest,expected_revision:2,confirm:true})).error,true);
 const ep2=(await s.tool(token,'finance_ledger_preview',{kind:'enrich',payload_json:enrich})).data;
 assert.equal((await s.tool(token,'finance_ledger_apply',{kind:'enrich',payload_json:enrich,digest:ep2.digest,expected_revision:ep2.revision,confirm:true})).data.saved,true);
 const totals=(await s.tool(token,'finance_ledger_read',{section:'summary'})).data.totals;assert.equal(totals.cashInMinor,123);assert.equal(totals.unresolved,1);
});
