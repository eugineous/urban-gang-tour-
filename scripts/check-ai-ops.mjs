import test from 'node:test';
import assert from 'node:assert/strict';
import {opsAction,definitions} from '../ai-ops/service.mjs';
import {handleOps} from '../ai-ops/gateway.mjs';
const env={SESSION_SECRET:'test-only-secret',CONTROL_ROOM_APPROVER:'owner@example.test'};
function setup(){
 const m=new Map(),calls=[];
 const storage={get:async k=>m.get(k),put:async(k,v)=>m.set(k,v),delete:async k=>m.delete(k),list:async({prefix,limit})=>new Map([...m].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async fn=>fn(storage)};
 const from='booking@example.test',mail=async p=>{calls.push(p);return Response.json(p.action==='state'?{accounts:[{id:'a',provider:'gmail',addresses:[from]}]}:p.action==='review'?{ticket:'preview-ticket',job:{id:'j'},html:'<p>Preview</p>'}:p.action==='approve'?{job:{id:'j'}}:p.action==='next'?{job:{id:'j',entries:[{status:'accepted'}]}}:{messages:[]})};
 const act=x=>opsAction(storage,env,x,mail);
 const owner=(action,p={})=>act({owner:true,action,session:'session',...p});
 const issue=canRead=>owner('issue',{mailbox:'a',from,canRead});
 const call=(token,tool,args)=>act({token,tool,args});
 return {m,calls,act,owner,issue,call};
}
test('operator starts denied, can be revoked or rotated; secret not persisted',async()=>{
 const s=setup();assert.equal((await s.call('no','mailbox')).denied,true);
 const one=await s.issue(false);assert.equal(one.token.length,43);assert.ok(!JSON.stringify([...s.m]).includes(one.token));
 assert.equal((await s.call(one.token,'mailbox')).readEnabled,false);
 await assert.rejects(s.call(one.token,'inbox'),/not approved/);
 const two=await s.issue(true);assert.equal((await s.call(one.token,'mailbox')).denied,true);assert.deepEqual(await s.call(two.token,'inbox'),{messages:[]});
 await s.owner('revoke');assert.equal((await s.call(two.token,'mailbox')).denied,true);
});
test('operator can draft but never dispatch or change mailbox',async()=>{
 const s=setup(),{token}=await s.issue(true);
 const draft={to:'x@example.test',body:'Hello',subject:'An inquiry',mailbox:'another',from:'other@example.test'};
 const one=await s.call(token,'queue_email',draft);
 assert.equal(one.status,'pending');assert.deepEqual(await s.call(token,'queue_email',draft),one);
 await assert.rejects(s.call(token,'approve',{id:one.id}),/Unknown tool/);
 await assert.rejects(s.call(token,'send_next',{id:one.id}),/Unknown tool/);
 await assert.rejects(s.owner('approve',{id:one.id}),/Review/);
 const r=await s.owner('review',{id:one.id});assert.equal(r.item.from,'booking@example.test');assert.equal(r.item.mailbox,'a');
 assert.equal(s.calls.filter(x=>x.action==='next').length,0);
 await s.owner('approve',{id:one.id});await s.owner('send_next',{id:one.id});
 assert.equal(s.calls.filter(x=>x.action==='next').length,1);
 await assert.rejects(s.owner('send_next',{id:one.id}),/Approve/);
 assert.equal((await s.owner('state')).work[0].status,'accepted');
});
test('reject multiple recipients, excessive input and invalid department',async()=>{
 const s=setup(),{token}=await s.issue(false);
 await assert.rejects(s.call(token,'queue_email',{to:'a@example.test,b@example.test',subject:'X',body:'Y'}),/valid email/);
 await assert.rejects(s.call(token,'queue_email',{to:'a@example.test',subject:'X',body:'y'.repeat(10001)}),/Invalid/);
 await assert.rejects(s.call(token,'create_work',{department:'Unknown',title:'X',details:'Y'}),/Unknown department/);
 assert.equal((await s.call(token,'create_work',{department:'Bookings',title:'School follow-up',details:'Draft quote'})).status,'pending');
 assert.ok(!definitions.some(x=>/send|approve|publish|delete/i.test(x.name)));
});
test('gateway refuses anonymous owner and MCP requests; rejects cross origin',async()=>{
 const calls=[];
 const e={...env,UGT_RATE_LIMITER:{idFromName:x=>x,get:()=>({fetch:async(_,p)=>{calls.push(p);return Response.json({ok:true})}})}};
 const live={fetch:async()=>Response.json({ok:true,scope:'super_admin',email:env.CONTROL_ROOM_APPROVER})};
 const req=(path,opts={})=>new Request('https://urbangangtour.co.ke'+path,opts);
 assert.equal((await handleOps(req('/admin/ai-ops'),null,live,e,{})).status,303);
 assert.equal((await handleOps(req('/api/ai-ops/mcp',{method:'POST'}),null,live,e,{})).status,401);
 assert.equal((await handleOps(req('/api/ai-ops/mcp',{method:'POST',headers:{Origin:'https://example.test'}}),null,live,e,{})).status,403);
 assert.equal((await handleOps(req('/admin/ai-ops/action',{method:'POST',headers:{Origin:'https://example.test'}}),{email:env.CONTROL_ROOM_APPROVER},live,e,{})).status,403);
 assert.equal(calls.length,0);
 const owner=await handleOps(req('/admin/ai-ops'),{email:env.CONTROL_ROOM_APPROVER,token:'test'},live,e,{});
 assert.equal(owner.status,200);assert.match(await owner.text(),/AI Operations/);
});
