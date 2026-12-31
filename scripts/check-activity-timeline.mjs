import assert from 'node:assert/strict';
import {buildTimeline,handleWorkspaceTimeline} from '../activity-timeline/service.mjs';
import {activityMarkup,activityCss,activityScript} from '../activity-timeline/ui.mjs';
const now=Date.now(),owner='owner@example.test',secret='fixture-secret-only',personal='PERSONAL_PRIVATE_SENTINEL',body='PRIVATE_CONTENT_SENTINEL';
const fixtures={
 mail:{accounts:[{id:'mailbox',email:'author@urbangangtour.co.ke',provider:'zoho',access:secret}],providers:[{name:'gmail',ready:false}],jobs:[{id:'job',subject:body,body,from:'author@urbangangtour.co.ke',created:now-5000,entries:[{email:'customer@private.test',status:'accepted',at:now-2000},{email:'other@example.test',status:'unknown',at:now-1000},{email:'third@example.test',status:'ready'}]}]},
 ops:{config:{connected:true,token:secret},work:[{id:'task',department:'Communications',type:'email',subject:body,body,created:now-100,status:'pending'},{id:'task2',department:'Events',type:'work',title:body,details:body,created:now-800,status:'completed'}],audit:[{action:'queue_email',id:'task',at:now-300,actor:'Dot'},{action:'social_send_reply',id:'official',at:now-100},{action:'social_send_reply',id:'personal',at:now-200},{action:'work dismissed',id:'unknown',at:now-700},{action:'operator enabled',id:secret,at:now-800}]},
 social:{accounts:[{id:'official',profile:'ugt',username:'UGT fixture',provider:'facebook',expires:now+10000,capabilities:{comments:true,publish:true}},{id:'personal',profile:'personal',username:personal,provider:'instagram',expires:now+10000}],recent:[{account:'official',kind:'message',status:'accepted',at:now-5000},{account:'official',kind:'message',status:'pending',at:now-900},{account:'personal',kind:'message',status:'accepted',at:now-300},{account:'detached',kind:'comment',status:'accepted',at:now-100}],notifications:[{account:'official',kind:'message',at:now-300},{account:'personal',kind:personal,at:now-100}]},
 schedule:{jobs:[{profile:'ugt',provider:'facebook',username:'UGT fixture',text:body,status:'queued',at:now+100000},{profile:'personal',provider:'instagram',username:personal,text:personal,status:'accepted',at:now-1}]},
 youtube:{accounts:[{profile:'ugt',channel:{title:'UGT channel',id:'private-id'},capabilities:{writesEnabled:false},checkedAt:now-100},{profile:'personal',channel:{title:personal},checkedAt:now-100}]}
};
const inputs=Object.fromEntries(Object.entries(fixtures).map(([k,data])=>[k,{state:'ready',data}]));
const comm=buildTimeline('communications',{mail:inputs.mail,ops:inputs.ops},now);
assert.equal(comm.counts.accepted,1);assert.equal(comm.counts.attention,1);assert.equal(comm.counts.waiting,2);assert.ok(comm.events.some(e=>e.status==='Provider accepted'&&e.detail.includes('not confirmed')));
assert.equal(comm.events.filter(e=>e.source==='ops'&&e.state==='completed').length,0);
const soc=buildTimeline('social',{social:inputs.social,schedule:inputs.schedule,youtube:inputs.youtube,ops:inputs.ops},now);
assert.equal(soc.counts.accepted,1);assert.equal(soc.events.filter(e=>e.source==='social'&&e.state==='accepted').length,1);assert.ok(soc.events.some(e=>e.state==='attempting'));assert.ok(soc.events.some(e=>e.source==='schedule'&&e.state==='queued'));assert.ok(soc.events.some(e=>e.source==='ops'&&e.title==='social send reply'));assert.equal(soc.events.filter(e=>e.source==='ops').length,1);
const ops=buildTimeline('ai-ops',{mail:inputs.mail,ops:inputs.ops,social:inputs.social},now);
assert.ok(ops.events.some(e=>e.source==='ops'&&e.state==='completed'));assert.equal(ops.events.filter(e=>e.title==='operator enabled').length,1);
for(const data of [comm,soc,ops]){const raw=JSON.stringify(data);for(const value of [body,personal,secret,'customer@private.test','author@urbangangtour.co.ke','private-id'])assert.ok(!raw.includes(value),value+' leaked');assert.ok(data.events.every(e=>e.href.startsWith('/admin/')))}
const none=buildTimeline('communications',{},now);assert.equal(none.counts,null);assert.equal(none.notes.length,2);
const partial=buildTimeline('communications',{mail:inputs.mail},now);assert.equal(partial.notes.length,1);assert.equal(partial.counts.accepted,1);
const many={...fixtures.mail,jobs:[{created:now-1000,entries:Array.from({length:100},()=>({email:'a@example.test',status:'accepted',at:now}))}]};assert.equal(buildTimeline('communications',{mail:{state:'ready',data:many}},now).events.length,80);
let calls=[];const current={version:2,email:owner,id:'signed-session-verified-by-wrapper',exp:now+60000};const env={SESSION_SECRET:secret,UGT_RATE_LIMITER:{idFromName:x=>x,get:id=>({fetch:async(url,opt)=>{const d=JSON.parse(opt.body);calls.push([id,url,d]);assert.ok(['state','schedule-list'].includes(d.action));assert.ok(d.session.length===64);const key=id==='control-ai-ops-v1'?'ops':id==='control-mail-v1'?'mail':id==='control-youtube-v1'?'youtube':d.action==='schedule-list'?'schedule':'social';if(key==='ops')assert.equal(d.owner,true);return Response.json(fixtures[key])}})}};
const base='https://urbangangtour.co.ke/api/control-room/workspace/activity';
const req=(workspace,headers={'Origin':'https://urbangangtour.co.ke','X-UGT-Workspace':'1'})=>new Request(base+'?workspace='+workspace,{method:'POST',headers,body:'{}'});
assert.equal((await handleWorkspaceTimeline(req('social'),{...current,version:1},owner,env)).status,401);assert.equal((await handleWorkspaceTimeline(req('social'),{...current,email:'crew@example.test'},owner,env)).status,401);
assert.equal((await handleWorkspaceTimeline(req('social'),{...current,exp:now-1},owner,env)).status,401);
assert.equal((await handleWorkspaceTimeline(req('social',{}),current,owner,env)).status,403);assert.equal(calls.length,0);
const response=await handleWorkspaceTimeline(req('social'),current,owner,env);assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(calls.length,4);assert.ok(calls.every(x=>!x[0].includes('whatsapp')));assert.equal((await response.json()).counts.accepted,1);
assert.equal((await handleWorkspaceTimeline(req('operations'),current,owner,env)).status,400);
const badEnv={...env,UGT_RATE_LIMITER:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({error:'provider unavailable'},{status:402})})}};
const failed=await (await handleWorkspaceTimeline(req('communications'),current,owner,badEnv)).json();assert.equal(failed.counts,null);assert.equal(failed.notes.length,2);
assert.ok(activityMarkup('communications').includes('data-activity-workspace="communications"'));assert.ok(activityMarkup('system').includes('data-activity-workspace="ai-ops"'));assert.equal(activityMarkup('events'),'');assert.ok(activityCss.includes('@media(max-width:700px)'));new Function(activityScript);
console.log('PASS: real-state shapes, official social only, masked private fields, actual statuses/times, partial/missing counts, bounded rows, owner/CSRF, no external writes, UI fragment parse.');
