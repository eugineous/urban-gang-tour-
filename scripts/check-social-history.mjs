import test from 'node:test';
import assert from 'node:assert/strict';
import {mac,seal,unseal} from '../control-approval.mjs';
import {historyAction,classifyHistory,historyPrefix,historyRowPrefix} from '../social/historical.mjs';
import {startHistoricalJobs,runHistoricalJobs} from '../ai-ops/history.mjs';
class Store{rows=new Map();alarm=null;queue=Promise.resolve();async get(k){return this.rows.get(k)}async put(k,v){this.rows.set(k,v)}async delete(k){this.rows.delete(k)}async list({prefix='',limit=Infinity,startAfter=''}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)&&k>startAfter).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit))}async getAlarm(){return this.alarm}async setAlarm(t){this.alarm=t}transaction(fn){const r=this.queue.then(()=>fn(this));this.queue=r.catch(()=>{});return r}}
const DAY=86400000,PACE=600000,key=mac('fixture','history'),a={id:'a'.repeat(64),provider:'facebook',profile:'ugt',username:'owned',userId:'123',expires:Date.now()+30*DAY},job='12345678-1234-1234-1234-123456789abc';
const check=(condition,msg)=>{if(!condition)throw Error(msg)};
const scope={allowedAccount:a.id,allowedProfile:a.profile,allowedProvider:a.provider,allowedUsername:a.username};
const safeGet=async(tx,k)=>{const v=await tx.get(k);return v&&v.until>Date.now()?unseal(key,v.box):null},safePut=(tx,k,v,until=Date.now()+30*DAY)=>tx.put(k,{until,box:seal(key,v)});
function clock(t){let now=Date.now();t.mock.method(Date,'now',()=>now);return {advance:n=>now+=n,now:()=>now};}
async function fixture(t){
 const time=clock(t),s=new Store();await safePut(s,'account:'+a.id,{...a,expires:time.now()+30*DAY});
 const calls=[],messages=new Map();
 const h={storage:s,get:safeGet,put:safePut,mac,key,check,accountView:x=>({id:x.id,profile:x.profile,provider:x.provider,username:x.username}),reference:x=>seal(key,x),openRef:x=>unseal(key,x),alarm:async()=>{},accountGraph:async(_,path,params)=>{calls.push(params);return params.after?{data:[{id:'c3'}]}:{data:[{id:'c1',unread_count:2},{id:'c2'}],paging:{next:'https://ignored.example',cursors:{after:'cursor-2'}}}},listMessages:async(_,id)=>messages.get(id)||[],eligible:(_,m)=>m.at>=Date.now()-DAY,recordedDm:async()=>null};
 const m=(id,at,own=false)=>({id,at,fromId:own?'123':'999',toIds:[own?'999':'123'],text:'PRIVATE BODY'});
 messages.set('c1',[m('m1',time.now()-2*DAY)]);messages.set('c2',[m('m2',time.now()-1000,true)]);messages.set('c3',[m('m3',time.now()-1000)]);
 const step=()=>historyAction({action:'history-step',job,...scope},a,h),status=cursor=>historyAction({action:'history-status',cursor,...scope},a,h);
 return {s,h,calls,messages,step,status,time};
}
test('historical scan resumes exact provider cursor, classifies old inbound review-only, unread unknown and never stores transcript',async t=>{
 const f=await fixture(t);let r=await f.step();assert.equal(r.state,'running');assert.equal(r.counts.examined,2);assert.equal(r.counts.oldInbound,1);assert.equal(r.counts.ownLatest,1);assert.equal(r.counts.unreadKnown,1);assert.equal(r.counts.unreadMessages,2);assert.equal(f.calls[0].fields,'id,updated_time');
 assert.equal((await f.step()).counts.examined,2);assert.equal(f.calls.length,1);f.time.advance(PACE+1);
 r=await f.step();assert.equal(r.state,'provider-pages-complete');assert.equal(r.counts.currentInbound,1);assert.equal(f.calls[1].after,'cursor-2');
 const page=await f.status();assert.equal(page.rows.length,3);assert.equal(page.rows.filter(x=>x.unread===null).length,2);assert.equal(page.providerContinuation,'exhausted');assert(!JSON.stringify(page).includes('PRIVATE BODY'));assert(!JSON.stringify([...f.s.rows]).includes('PRIVATE BODY'));assert.equal(unseal(key,page.rows[0].ref).kind,'conversation');
 await assert.rejects(historyAction({action:'history-status',...scope,allowedUsername:'wrong'},a,f.h),/Exact historical/);
});
test('empty pages with valid continuation resume, then five empty pages stop incomplete, repeated cursor never loops',async t=>{
 const f=await fixture(t);let n=0;
 f.h.accountGraph=async()=>({data:[],paging:{next:'ignored',cursors:{after:'next-'+(++n)}}});
 for(let i=0;i<5;i++){if(i)f.time.advance(PACE+1);const r=await f.step();assert.equal(r.state,i===4?'provider-continuation-unavailable':'running');}
 assert.equal(n,5);assert.equal((await f.status()).providerContinuation,'unknown');
});
test('invalid continuation retains incomplete state and prior dispatch uncertain cannot be eligible',async t=>{
 const f=await fixture(t);f.h.accountGraph=async()=>({data:[{id:'c1'}],paging:{next:'opaque-but-no-cursor'}});
 f.h.recordedDm=async()=>({status:'unknown'});const r=await f.step();assert.equal(r.state,'provider-continuation-unavailable');assert.equal(r.counts.attempted,1);
 assert.equal((await f.status()).rows[0].attempt,'unknown');
});
test('bounded work persists a pending page and backoff without losing exact cursor',async t=>{
 const f=await fixture(t);f.h.accountGraph=async()=>({data:Array.from({length:8},(_,i)=>({id:'c'+i})),paging:{next:'ignored',cursors:{after:'later'}}});let reads=0;
 f.h.listMessages=async(_,id)=>{reads++;if(id==='c2'&&reads===3){const e=Error('rate');e.retryAfterMs=30*60000;throw e;}return [{id:'m'+id,at:f.time.now()-1000,fromId:'999',toIds:['123'],text:'PRIVATE BODY'}]};
 let r=await f.step();assert.equal(r.state,'provider-paused');assert.equal(r.counts.examined,2);assert(r.nextCheckAt>=f.time.now()+30*60000);
 f.time.advance(30*60000+1);r=await f.step();assert.equal(r.counts.examined,6);assert.equal(r.state,'running');assert.equal(reads,7);
});
test('background job resumes after short access token expiry under exact approved epoch, revocation stops reads',async t=>{
 const time=clock(t),s=new Store(),cfg={hash:'epoch',socialAccounts:[a]},grant={epoch:'epoch',expires:time.now()+3600000,resource:'resource'},get=async(tx,k)=>tx.get(k),put=(tx,k,v)=>tx.put(k,v);
 await put(s,'config',cfg);await put(s,'oauth-access:hash',grant);await put(s,'connection',{epoch:'epoch',expires:time.now()+20*DAY});
 const args={storage:s,get,put,key,mac,config:cfg,grant,hash:'hash',selected:[a],randomUUID:()=>job,now:time.now()};
 const started=await startHistoricalJobs(args);assert.equal(started.jobs.length,1);assert(s.alarm>time.now());
 for(let i=0;i<5;i++)await put(s,'social-history-job:'+String(i).repeat(64),{status:'queued',account:{id:String(i).repeat(64)}});
 let calls=0;const h={get,put,key,mac,resource:'resource',cloudCutoff:time.now()+20*DAY,social:async p=>{calls++;assert.equal(p.allowedUsername,a.username);assert.equal(p.job,job);return {account:a,state:'running',coverage:'provider-visible-conversation-index',nextCheckAt:time.now()+PACE}}};
 await runHistoricalJobs(s,{},h);assert.equal(calls,1);time.advance(2*3600000);await s.delete('oauth-access:hash');await runHistoricalJobs(s,{}, {...h,now:time.now()});assert.equal(calls,2);await s.delete('config');time.advance(PACE+1);await runHistoricalJobs(s,{}, {...h,now:time.now()});assert.equal(calls,2);
});

test('duplicate conversation IDs in same provider page count once and conflicting unread is unknown',async t=>{
 const f=await fixture(t);f.h.accountGraph=async()=>({data:[{id:'c1',unread_count:2},{id:'c1',unread_count:3},{id:'c1',unread_count:3}]});let reads=0;const original=f.h.listMessages;f.h.listMessages=async(...args)=>{reads++;return original(...args);};
 const r=await f.step();assert.equal(r.counts.examined,1);assert.equal(r.counts.oldInbound,1);assert.equal(r.counts.unreadKnown,0);assert.equal(reads,1);assert.equal((await f.status()).rows.length,1);
});
