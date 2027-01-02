import test from 'node:test';
import assert from 'node:assert/strict';
import {mac} from '../control-approval.mjs';
import {buildTimeline,exactBrandMonitor,handleWorkspaceTimeline} from '../activity-timeline/service.mjs';
import {activityMarkup,activityScript} from '../activity-timeline/ui.mjs';
const owner='owner@example.test',secret='fixture-secret',now=Date.now(),key=mac(secret,'social-v1:'+owner);
const accounts=[
 {id:mac(key,'facebook:566453709891462'),profile:'ugt',provider:'facebook',username:'UGT verified',expires:now+50000},
 {id:mac(key,'facebook:732739453247112'),profile:'personal',provider:'facebook',username:'Eugine Micah Official',expires:now+50000},
 {id:'ig-eugine',profile:'personal',provider:'instagram',username:'eugine.micah',expires:now+50000},
 {id:mac(key,'facebook:943097435560756'),profile:'personal',provider:'facebook',username:'WAKILI_SENTINEL',expires:now+50000},
 {id:'spoof',profile:'personal',provider:'facebook',username:'Eugine Micah Official',expires:now+50000},
 {id:'wrong-profile',profile:'ugt',provider:'instagram',username:'eugine.micah',expires:now+50000},
];
const sources={
 social:{state:'ready',data:{accounts,recent:accounts.map(a=>({account:a.id,at:now,status:'accepted',kind:'message',replyText:'PRIVATE_BODY_SENTINEL'})),notifications:[]}},
 schedule:{state:'ready',data:{jobs:accounts.map(a=>({account:a.id,profile:a.profile,provider:a.provider,username:a.username,at:now,status:'queued',text:'PRIVATE_BODY_SENTINEL'}))}},
 ops:{state:'ready',data:{config:{socialAccounts:accounts.map(a=>({...a,canReply:true}))},work:accounts.map(a=>({source:'Social triage',socialAccount:a.id,socialProvider:a.provider,created:now,status:'pending'})),audit:accounts.map(a=>({action:'social_send_reply',id:a.id,at:now,actor:'Dot'})),watch:{socialStatus:[]}}}
};
test('exact brand sources separate roles, account ids, private contents and Wakili',()=>{
 const business=buildTimeline('social',sources,now,exactBrandMonitor('ugt',secret,owner));
 const personal=buildTimeline('social',sources,now,exactBrandMonitor('personal',secret,owner));
 assert.equal(business.brand,'ugt');assert.equal(personal.brand,'personal');
 assert.equal(business.events.filter(r=>r.source==='social').length,1);
 assert.equal(personal.events.filter(r=>r.source==='social').length,2);
 assert.equal(personal.events.filter(r=>r.source==='schedule').length,2);
 for(const r of [business,personal])assert.doesNotMatch(JSON.stringify(r),/WAKILI_SENTINEL|PRIVATE_BODY_SENTINEL/);
 assert.doesNotMatch(JSON.stringify(business),/Eugine Micah Official|eugine\.micah/);
 assert.doesNotMatch(JSON.stringify(personal),/UGT verified/);
 const missing=buildTimeline('social',{...sources,social:{state:'unavailable'}},now,exactBrandMonitor('personal',secret,owner));assert.equal(missing.counts,null);assert.equal(missing.events.filter(x=>x.source==='schedule').length,0);
});
test('owner and CSRF gate, no Wakili source read, strict brand scope',async()=>{
 let calls=[];
 const req=(brand,headers={Origin:'https://urbangangtour.co.ke','X-UGT-Workspace':'1'})=>new Request('https://urbangangtour.co.ke/api/control-room/workspace/activity?workspace=social'+(brand===null?'':'&brand='+brand),{method:'POST',headers});
 const current={version:2,email:owner,id:'fixture',exp:now+60000},env={SESSION_SECRET:secret,UGT_RATE_LIMITER:{idFromName:x=>x,get:()=>({fetch:async(url,opts)=>{calls.push(url);const action=JSON.parse(opts.body).action;return Response.json(url.includes('ai-ops')?sources.ops.data:action==='schedule-list'?sources.schedule.data:sources.social.data)}})}};
 assert.equal((await handleWorkspaceTimeline(req('ugt'),null,owner,env)).status,401);
 assert.equal((await handleWorkspaceTimeline(req('person',{}),current,owner,env)).status,403);
 assert.equal((await handleWorkspaceTimeline(req('wakili'),current,owner,env)).status,400);
 assert.equal(calls.length,0);
 const response=await handleWorkspaceTimeline(req('personal'),current,owner,env);
 assert.equal(response.status,200);assert.equal((await response.json()).brand,'personal');assert.equal(calls.length,3);assert.ok(calls.every(x=>!x.includes('mail')&&!x.includes('youtube')));
 const def=await handleWorkspaceTimeline(req(null),current,owner,env);assert.equal(def.status,200);const data=await def.json();assert.equal(data.brand,'ugt');assert.doesNotMatch(JSON.stringify(data),/Eugine Micah Official|WAKILI_SENTINEL/);assert.equal((await handleWorkspaceTimeline(req(''),current,owner,env)).status,400);assert.equal(calls.length,6);
});
test('existing Social workspace monitor has distinct scope and clears old data on switch',()=>{
 const markup=activityMarkup('social');assert.match(markup,/id="ugt-activity-brand"/);assert.match(markup,/value="wakili"/);assert.doesNotMatch(activityMarkup('communications'),/id="ugt-activity-brand"/);
 assert.doesNotThrow(()=>new Function(activityScript));
 assert.match(activityScript,/const mine=\+\+revision/);assert.match(activityScript,/mine!==revision/);
});
