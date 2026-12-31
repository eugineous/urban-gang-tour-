import test from 'node:test';import assert from 'node:assert/strict';
import {opsAlarm as sourceOpsAlarm,opsAction,resource} from '../ai-ops/service.mjs';import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';
const opsAlarm=process.env.UGT_AI_OPS_COMPILED?(await import(pathToFileURL(resolve(process.env.UGT_AI_OPS_COMPILED)).href)).opsAlarm:sourceOpsAlarm;import {socialAction} from '../social/service.mjs';
import {mac,seal,unseal} from '../control-approval.mjs';
import {emptyWatch} from '../ai-ops/watch.mjs';
const env={SESSION_SECRET:'fixture',CONTROL_ROOM_APPROVER:'owner@example.org'};
const sk=mac(env.SESSION_SECRET,'social-v1:'+env.CONTROL_ROOM_APPROVER),ok=mac(env.SESSION_SECRET,'ugt-ai-ops:v1');
class Store{
 rows=new Map();alarm=null;
 async get(k){return this.rows.get(k)}async put(k,v){this.rows.set(k,v)}async delete(k){this.rows.delete(k)}
 async list({prefix='',limit=100,reverse=false}={}){const rows=[...this.rows].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>a.localeCompare(b));return new Map((reverse?rows.reverse():rows).slice(0,limit))}
 async getAlarm(){return this.alarm}async setAlarm(t){this.alarm=t}async transaction(f){return f(this)}
}
const grant=(id,provider,profile,canReply=true)=>({id,provider,profile,username:provider+' fixture',canReply});
const fb=grant('a'.repeat(64),'facebook','ugt'),ig=grant('b'.repeat(64),'instagram','personal'),other=grant('c'.repeat(64),'facebook','personal',false);
function setup(){
 const ops=new Store(),social=new Store(),now=Date.now(),stamp=new Date(now-60000).toISOString(),scans=[],reads=[];
 const save=(k,v)=>ops.put(k,seal(ok,v)),load=async k=>{const v=await ops.get(k);return v&&unseal(ok,v)};
 const config={hash:'fixture-epoch',expires:null,socialAccounts:[fb,ig,other],mailboxes:[]};
 save('config',config);save('watch',{...emptyWatch(),checks:true,paused:['Website operations'],revision:'v1'});
 for(const [g,id] of [[fb,'123'],[ig,'456'],[other,'999']])social.put('account:'+g.id,{until:0,box:seal(sk,{...g,userId:id,token:'fixture-'+id,proof:'proof',expires:now+30*86400000,capabilities:{posts:true,comments:true}})});
 let mode='ok',revoke=false;
 const ns={idFromName:n=>n,get:n=>({fetch:async (url,o)=>{
  assert.equal(n,'control-social-v1');const d=JSON.parse(o.body);scans.push(d);assert.equal(d.action,'triage');
  if(revoke)await save('config',{...config,hash:'replaced'});
  try{return Response.json(await socialAction(social,env,d))}catch{return Response.json({error:'unavailable'},{status:400})}
 }})};
 const mock=async(url,o={})=>{
  assert.equal(o.method||'GET','GET');const u=new URL(url),f=u.hostname==='graph.facebook.com',own=f?'123':'456',post=f?'123_111':'222',path=decodeURIComponent(u.pathname).replace('/v27.0/','');
  assert.equal(o.headers.Authorization,'Bearer fixture-'+own);reads.push(path);
  if(mode==='fail')return Response.json({error:{code:10}},{status:403});
  if(path===own+'/conversations'||path==='me/conversations')return Response.json({data:[{id:'conv1',updated_time:stamp},{id:'conv2',updated_time:stamp}]});
  const message=(id,ownReply=false)=>({id,created_time:stamp,from:{id:ownReply?own:'777'},to:{data:[{id:ownReply?'777':own}]},message:'Private incoming content'});
  if(path==='conv1/messages')return Response.json({data:[message('msg1')]});
  if(path==='conv2/messages')return Response.json({data:[message('msg2',true)]});
  if(path==='conv1'||path==='conv2')return Response.json({messages:{data:[{id:path==='conv1'?'msg1':'msg2',created_time:stamp}]}});
  if(path==='msg1'||path==='msg2')return Response.json(message(path,path==='msg2'));
  if(path===own+(f?'/published_posts':'/media'))return Response.json({data:[{id:post}]});
  if(path===post)return Response.json(f?{id:post,from:{id:own},is_published:true,message:'Post'}:{id:post,owner:{id:own},caption:'Post',is_comment_enabled:true});
  if(path===post+'/comments')return Response.json({data:['789','790'].map(id=>f?{id,from:{id:'777',name:'guest'},message:'Private comment',can_comment:true,created_time:stamp}:{id,from:{id:'777',username:'guest'},text:'Private comment',timestamp:stamp,hidden:false,media:{id:post}})});
  if(path==='789'+(f?'/comments':'/replies'))return Response.json({data:[]});
  if(path==='790'+(f?'/comments':'/replies'))return Response.json({data:[{id:'reply',from:{id:own,username:'fixture'}}]});
  throw Error('Unexpected URL '+path);
 };
 return {ops,social,save,load,config,scans,reads,mock,now,alarm:()=>opsAlarm(ops,{...env,UGT_RATE_LIMITER:ns}),work:async()=>[...(await ops.list({prefix:'work:'})).values()].map(v=>unseal(ok,v)),fail:()=>mode='fail',revoke:()=>revoke=true};
}
test('actual scheduled alarm rotates only explicit grants, queues true latest unanswered observations, dedupes, preserves source failure',async t=>{
 const f=setup();t.mock.method(globalThis,'fetch',f.mock);
 await f.alarm();assert.equal(f.scans.length,1);assert.equal(f.scans[0].id,fb.id);assert.equal(f.reads.length,8);
 let w=await f.work();assert.equal(w.length,2);assert(w.every(x=>x.source==='Social triage'&&x.status==='pending'&&x.socialAccount===fb.id));
 assert(!JSON.stringify(w).includes('Private incoming content'));assert(!JSON.stringify(w).includes('Private comment'));assert(w.some(x=>x.title.includes('message'))&&w.some(x=>x.title.includes('comment')));
 assert.equal((await f.load('watch')).socialStatus[0].messages,'checked-bounded');
 await f.alarm();assert.equal(f.scans[1].id,ig.id);assert.equal((await f.work()).length,4);
 await f.alarm();assert.equal(f.scans[2].id,fb.id);assert.equal((await f.work()).length,4);
 f.fail();await f.alarm();assert.equal((await f.work()).length,4);assert.equal((await f.load('watch')).socialStatus[0].messages,'unavailable');
 assert.equal((await f.load('watch')).socialStatus[0].comments,'unavailable');
 assert(!f.scans.some(x=>x.id===other.id));assert.equal(f.ops.alarm>f.now,true);
});
test('disabled triage, paused communications and revoked epoch do not queue or read unauthorized accounts',async t=>{
 const f=setup();t.mock.method(globalThis,'fetch',f.mock);
 await f.save('watch',{...emptyWatch(),checks:true,paused:['Website operations'],socialTriage:false,revision:'v2'});await f.alarm();assert.equal(f.scans.length,0);
 await f.save('watch',{...emptyWatch(),checks:true,paused:['Website operations','Communications'],revision:'v3'});await f.alarm();assert.equal(f.scans.length,0);
 await f.save('watch',{...emptyWatch(),checks:true,paused:['Website operations'],revision:'v4'});f.revoke();await f.alarm();assert.equal(f.scans.length,1);assert.equal((await f.work()).length,0);
 await assert.rejects(socialAction(f.social,env,{action:'triage',id:fb.id,session:'fixture'}),/authorized triage/i);
});

import {buildTimeline} from '../activity-timeline/service.mjs';
test('business timeline includes triage review and bounded status without personal or delivery claims',()=>{const now=Date.now(),data={social:{state:'ready',data:{accounts:[fb,ig],recent:[],notifications:[]}},ops:{state:'ready',data:{config:{socialAccounts:[fb,ig]},work:[{source:'Social triage',socialAccount:fb.id,socialProvider:'facebook',status:'pending',created:now,details:'Private text'},{source:'Social triage',socialAccount:ig.id,socialProvider:'instagram',status:'pending',created:now,details:'Personal text'}],watch:{socialStatus:[{id:fb.id,provider:'facebook',at:now,messages:'checked-bounded',comments:'unavailable'},{id:ig.id,provider:'instagram',at:now,messages:'checked-bounded',comments:'checked-bounded'}]},audit:[]}}};const v=buildTimeline('social',data,now),events=v.events.filter(x=>/triage|reply review/.test(x.title));assert.equal(events.length,2);assert(events.some(x=>x.state==='pending'));assert(events.some(x=>x.state==='unknown'));assert.equal(v.counts.accepted,0);assert(!JSON.stringify(events).includes('instagram fixture'));assert(!JSON.stringify(events).includes('Private text'));assert(!JSON.stringify(events).includes('Personal text'));});

test('MCP work list hides historical social triage from removed or read-only grant',async t=>{const f=setup();t.mock.method(globalThis,'fetch',f.mock);await f.alarm();await f.alarm();const token='x'.repeat(43),epoch='new-epoch';await f.save('config',{...f.config,hash:epoch,socialAccounts:[{...fb,canReply:false},ig]});await f.save('oauth-access:'+mac(ok,token),{epoch,expires:Date.now()+60000,resource});const v=await opsAction(f.ops,env,{token,action:'tool',tool:'list_work',args:{}},async()=>{throw Error('not called')});assert(v.work.length===2&&v.work.every(x=>x.socialAccount===ig.id));});

test('existing dispatch attempts are excluded even if provider still shows an inbound item; no comment capability is not a zero count',async t=>{const f=setup();t.mock.method(globalThis,'fetch',f.mock);for(const [source,kind] of [['msg1','message'],['comment:789','comment']])await f.social.put('dispatch:'+mac(sk,fb.id+':'+source),{until:Date.now()+86400000,box:seal(sk,{account:fb.id,kind,status:'unknown'})});await f.alarm();assert.equal((await f.work()).length,0);const igrow=await f.social.get('account:'+ig.id),a=unseal(sk,igrow.box);await f.social.put('account:'+ig.id,{until:0,box:seal(sk,{...a,capabilities:{posts:true,comments:false}})});await f.alarm();const w=await f.work();assert.equal(w.length,1);assert.equal(w[0].socialAccount,ig.id);assert.equal((await f.load('watch')).socialStatus[0].comments,'not-authorized');});
