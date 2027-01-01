import test from 'node:test';
import assert from 'node:assert/strict';
import {mac,seal,unseal} from '../control-approval.mjs';
import {socialAction,socialWebhook} from '../social/service.mjs';
import {signedInboundReceipt,resolveReceipt,retainUnanswered,unansweredQueue,unansweredPrefix} from '../social/unanswered-queue.mjs';
class Store{rows=new Map();alarm=undefined;queue=Promise.resolve();async get(k){return this.rows.get(k)}async put(k,v){this.rows.set(k,v)}async delete(k){this.rows.delete(k)}async list({prefix='',limit=Infinity}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit))}async getAlarm(){return this.alarm}async setAlarm(t){this.alarm=t}transaction(fn){const r=this.queue.then(()=>fn(this));this.queue=r.catch(()=>{});return r}}
const env={SESSION_SECRET:'synthetic-only',CONTROL_ROOM_APPROVER:'owner@example.org'},key=mac(env.SESSION_SECRET,'social-v1:'+env.CONTROL_ROOM_APPROVER),secret='fixture-only-app-secret-1234';
async function fixture(provider='instagram'){
 const s=new Store(),now=Date.now(),a={id:'a'.repeat(64),provider,profile:'ugt',userId:'12345',scopedId:'54321',username:'fixture',token:'token-fixture',expires:now+86400000,capabilities:{messages:true}};
 const act=(action,args={})=>socialAction(s,env,{action,session:'fixture',...args});
 await act('configure',{provider,appId:'1234567',secret,confirm:true});await s.put('account:'+a.id,{until:0,box:seal(key,a)});
 const hook=await act('webhook-configure',{provider,signingSecret:secret,confirm:true});
 const url='https://urbangangtour.co.ke/api/social/webhook/'+provider;
 assert.equal((await socialWebhook(s,new Request(url+'?hub.mode=subscribe&hub.challenge=12345&hub.verify_token='+hook.token),env)).status,200);
 const event=(sender='99999',mid='m1',at=now)=>({sender:{id:sender},recipient:{id:a.userId},timestamp:at,message:{mid,text:'UNTRUSTED WEBHOOK TEXT'}});
 const post=(events,sign=secret,entry=a.userId)=>{const body=JSON.stringify({object:provider==='facebook'?'page':'instagram',entry:[{id:entry,messaging:events}]});return socialWebhook(s,new Request(url,{method:'POST',body,headers:{'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+mac(sign,body)}}),env)};
 const scoped={id:a.id,allowedAccount:a.id,allowedProfile:a.profile,allowedProvider:provider,allowedUsername:a.username};
 const record=async()=>{let x=await s.get(unansweredPrefix+a.id);return x?unseal(key,x.box):null};
 const msg=(sender='99999',mid='m1',at=now)=>({id:mid,created_time:new Date(at).toISOString(),from:{id:sender,name:'Provider Person'},to:{data:[{id:sender===a.userId?'99999':a.userId}]},message:'VERIFIED PROVIDER TEXT'});
 const calls=[];
 const mock=async(url,opt)=>{let u=new URL(url);calls.push(u.pathname);assert.notEqual(opt?.method,'POST');if(u.pathname.endsWith('/conversations')){assert.equal(u.searchParams.get('user_id'),'99999');return Response.json({data:[{id:'conv',participants:{data:[{id:a.userId},{id:'99999'}]}}]})}if(u.pathname.endsWith('/conv/messages'))return Response.json({data:[msg()]});if(u.pathname.endsWith('/conv'))return Response.json({messages:{data:[{id:'m1',created_time:new Date(now).toISOString()}]}});if(u.pathname.endsWith('/m1'))return Response.json(msg());throw Error('Unexpected provider request');};
 return {s,a,act,now,event,post,scoped,record,msg,mock,calls};
}
test('signed webhook metadata deduplicates and fails closed on invalid signature, wrong recipient, echo and expired receipt',async()=>{
 const f=await fixture();assert.equal((await f.post([f.event()],'wrong')).status,403);assert.equal(await f.record(),null);
 await f.post([f.event()],secret,'55555');assert.equal(await f.record(),null);
 const echo=f.event();echo.message.is_echo=true;await f.post([echo,f.event('99999','old',f.now-86400001)]);assert.equal(await f.record(),null);
 await f.post([f.event(),f.event()]);await f.post([f.event('99999','older',f.now-1000)]);
 const r=await f.record();assert.equal(r.rows.length,1);assert.equal(r.rows[0].mid,'m1');assert(!JSON.stringify(r).includes('UNTRUSTED'));assert(!JSON.stringify([...f.s.rows]).includes('99999'));
});
for(const p of ['instagram','facebook'])test(p+' returns current provider-verified opaque conversation only; exact account grant required',async()=>{
 const f=await fixture(p);await f.post([f.event()]);const before=globalThis.fetch;globalThis.fetch=f.mock;
 try{
  await assert.rejects(f.act('unanswered',{...f.scoped,allowedUsername:'wrong'}),/exact|authorised|Select|Account permission changed/i);assert.equal(f.calls.length,0);
  const read=await f.act('unanswered',f.scoped);assert.equal(read.coverage,'signed-webhook-receipts-only');assert.equal(read.counts.ready,1);assert.equal(read.rows.length,1);assert.equal(read.rows[0].preview,'VERIFIED PROVIDER TEXT');
  assert.equal(unseal(key,read.rows[0].ref).conversation,'conv');assert(!JSON.stringify(read.rows).includes('UNTRUSTED WEBHOOK TEXT'));assert(!JSON.stringify(await f.record()).includes('VERIFIED PROVIDER TEXT'));assert(!('reply' in read.rows[0]));
  const second=await f.act('unanswered',f.scoped);assert.equal(second.rows.length,0);assert.equal(second.counts.ready,1);
 }finally{globalThis.fetch=before}
});
test('missing provider visibility stays pending, not an empty inbox or inferred reply',async()=>{
 const f=await fixture();await f.post([f.event()]);let calls=0;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;return Response.json({data:[]})};
 try{const r=await f.act('unanswered',f.scoped);assert.equal(r.counts.pending,1);assert.equal(r.rows.length,0);assert.equal(calls,1);assert.match(r.note,/does not mean/);}finally{globalThis.fetch=old}
});
test('provider reconciliation rejects wrong parties, old history, prior attempts, and recognizes newer outbound',async()=>{
 const a={id:'id',profile:'ugt',provider:'facebook',userId:'12345'},now=Date.now(),row={sender:'99999',mid:'m1',at:now-1000};
 const m={id:'m1',at:now-1000,fromId:'99999',toIds:['12345'],name:'Fixture',text:'hello'};
 const h={accountGraph:async()=>({data:[{id:'conv',participants:{data:[{id:'12345'},{id:'99999'}]}}]}),listMessages:async()=>[m],eligible:()=>true,recordedDm:async()=>null,reference:()=> 'opaque'};
 assert.equal((await resolveReceipt(a,row,h,now)).status,'ready');
 assert.equal((await resolveReceipt(a,row,{...h,recordedDm:async()=>({status:'unknown'})},now)).status,'attempted');
 assert.equal((await resolveReceipt(a,row,{...h,listMessages:async()=>[{...m,fromId:'12345',toIds:['99999'],at:now}]},now)).status,'answered');
 assert.equal((await resolveReceipt(a,row,{...h,listMessages:async()=>[{...m,fromId:'12345',toIds:['99999'],at:now-2000}]},now)).status,'pending-provider');
 assert.equal((await resolveReceipt(a,row,{...h,listMessages:async()=>[{...m,fromId:'77777'}]},now)).status,'pending-provider');
 assert.equal((await resolveReceipt(a,row,{...h,accountGraph:async()=>({data:[{id:'conv',is_owner:false}]})},now)).status,'pending-provider');
 assert.equal((await resolveReceipt(a,row,{...h,eligible:()=>false},now)).status,'manual-review');
});
test('provider polls claim at most three receipts, concurrent poll does not duplicate claims and throttle is retained',async()=>{
 const f=await fixture();await f.post(Array.from({length:3},(_,i)=>f.event(String(90000+i),'msg'+i,f.now+i)));
 const before=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return Response.json({error:{code:4,message:'rate limit'}},{status:429,headers:{'Retry-After':'120'}})};
 try{let r=await Promise.all([f.act('unanswered',f.scoped),f.act('unanswered',f.scoped)]);assert.equal(calls,1);assert.equal(r[0].counts.pending,3);assert.equal((await f.act('unanswered',f.scoped)).rows.length,0);assert.equal(calls,1);}finally{globalThis.fetch=before}
});
