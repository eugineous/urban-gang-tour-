import test from 'node:test';
import assert from 'node:assert/strict';
import {socialAction} from '../social/service.mjs';
import {opsAction,definitions,resource} from '../ai-ops/service.mjs';
import {mac,seal,unseal} from '../control-approval.mjs';
import {createHash} from 'node:crypto';
const env={SESSION_SECRET:'fixture-local-only',CONTROL_ROOM_APPROVER:'owner@example.test'};
const key=mac(env.SESSION_SECRET,'social-v1:owner@example.test'),aid='a'.repeat(64),bid='b'.repeat(64);
function store(){const rows=new Map();const s={get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),delete:async k=>rows.delete(k),list:async({prefix='',limit=100}={})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async f=>f(s),getAlarm:async()=>null,setAlarm:async()=>{}};return {rows,s}}
function socialFixture(provider='instagram'){
 const {s,rows}=store(),fb=provider==='facebook',now=Date.now();
 const a={id:aid,provider,userId:'123',scopedId:'123',username:'fixture',profile:'ugt',token:'test-token',proof:'test-proof',connectionId:'generation-1',expires:now+86400000*30,capabilities:{posts:true,comments:true,publish:true}};
 rows.set('account:'+aid,{until:0,box:seal(key,a)});
 const act=(action,args={})=>socialAction(s,env,{action,session:'fixture',allowedAccount:aid,allowedProvider:provider,allowedProfile:'ugt',...args});
 let mode='ok',dispatch=0;const api=async(url,opt={})=>{const p=decodeURIComponent(new URL(url).pathname).replace('/v27.0/','');
   if(p==='me/conversations'||p==='123/conversations'){if(mode==='malformed-inbox')return Response.json({unexpected:true});return Response.json({data:[{id:'conv',updated_time:new Date(now).toISOString()}]})}
   if(p==='conv'||p==='conv/messages'){if(mode==='malformed-thread')return Response.json({unexpected:true});const details={id:'message1',created_time:new Date(now).toISOString(),from:{id:'777',username:'guest',name:'guest'},to:{data:mode==='group'?[{id:'123'},{id:'999'}]:mode==='foreign'?[{id:'999'}]:[{id:'123'}]},...(mode==='media'?{}:{message:'Hello'})};return Response.json(fb?{data:[details]}:{messages:{data:[details]}})}
   if(p==='message1')return Response.json({id:'message1',created_time:new Date(now).toISOString(),from:{id:'777',username:'guest'},to:{data:mode==='group'?[{id:'123'},{id:'999'}]:mode==='foreign'?[{id:'999'}]:[{id:'123'}]},...(mode==='media'?{}:{message:'Hello'})});
   if(p==='123/published_posts')return Response.json({unexpected:true});
   if(p==='123/messages'){dispatch++;return mode==='unknown'?new Response('',{status:504}):Response.json({message_id:'provider-message-123',recipient_id:'777'})}
   throw Error('Unexpected fixture path '+p);
 };
 return {rows,s,act,api,setMode:v=>mode=v,dispatch:()=>dispatch};
}
for(const p of ['instagram','facebook'])test(p+' malformed lists are not empty successes; non-text/group/foreign DMs cannot be answered',async t=>{
 const f=socialFixture(p);t.mock.method(globalThis,'fetch',f.api);f.setMode('malformed-inbox');await assert.rejects(f.act('inbox',{id:aid}),/did not return conversations/);
 f.setMode('ok');const ref=(await f.act('inbox',{id:aid})).rows[0].ref;
 f.setMode('malformed-thread');await assert.rejects(f.act('thread',{ref}),/did not return conversation messages/);
 for(const mode of ['media','group','foreign']){f.setMode(mode);const result=await f.act('thread',{ref});assert.equal(result.reply,null,mode);if(mode==='foreign')assert.equal(result.messages.length,0)}
 if(p==='facebook')await assert.rejects(f.act('facebook-posts',{id:aid}),/did not return posts/);
 assert.equal(f.dispatch(),0);
});
for(const p of ['instagram','facebook'])test(p+' accepted message persists exact provider ID and unknown send does not retry',async t=>{
 const f=socialFixture(p);t.mock.method(globalThis,'fetch',f.api);const ref=(await f.act('inbox',{id:aid})).rows[0].ref;
 const draft=await f.act('review',{ref:(await f.act('thread',{ref})).reply,text:'Thank you!'});
 const send=await f.act('approve',{ticket:draft.ticket,confirm:true});assert.equal(send.status,'accepted');assert.equal(send.providerReplyId,'provider-message-123');
 const r=(await f.act('thread',{ref}));assert.equal(r.reply,null);assert.equal(r.attempt.status,'accepted');assert.equal(r.attempt.providerReplyId,'provider-message-123');
 assert.equal((await f.act('approve',{ticket:draft.ticket,confirm:true})).providerReplyId,'provider-message-123');assert.equal(f.dispatch(),1);
 const record=[...f.rows].find(([k])=>k.startsWith('dispatch:'));assert.equal(unseal(key,record[1].box).providerReplyId,'provider-message-123');
});
test('unknown delivery is recorded, composer cannot resend, connector metadata never invites retry',async t=>{
 const f=socialFixture();t.mock.method(globalThis,'fetch',f.api);const ref=(await f.act('inbox',{id:aid})).rows[0].ref;
 const draft=await f.act('review',{ref:(await f.act('thread',{ref})).reply,text:'Thank you!'});f.setMode('unknown');
 assert.equal((await f.act('approve',{ticket:draft.ticket,confirm:true})).status,'unknown');
 const reopened=await f.act('thread',{ref});assert.equal(reopened.reply,null);assert.equal(reopened.attempt.status,'unknown');
 assert.equal((await f.act('approve',{ticket:draft.ticket,confirm:true})).status,'unknown');assert.equal(f.dispatch(),1);
 assert.equal(definitions.find(x=>x.name==='social_send_reply').annotations.idempotentHint,false);
});
function opsFixture(){
 const {s}=store(),when=Date.now()+3600000,account={id:aid,provider:'facebook',profile:'ugt',username:'Fixture UGT',expires:when+86400000,capabilities:{publish:true}},calls=[];
 const social=async p=>{calls.push(p);if(p.action==='state')return Response.json({accounts:[account]});
 if(p.action==='schedule-review'){const x=p.targets[0];return Response.json({jobs:[{id:'review-job',account:aid,provider:'facebook',profile:'ugt',username:'Fixture UGT',text:x.text,at:x.at,image:x.image||'',link:x.link||'',aiGenerated:x.aiGenerated,status:'queued',ticket:'review-ticket'}]})}
 if(p.action==='schedule-approve')return Response.json({id:'review-job',account:aid,provider:'facebook',profile:'ugt',username:'Fixture UGT',status:'queued'});
 throw Error('Unexpected operation '+p.action)};
 const act=x=>opsAction(s,env,x,async()=>Response.json({accounts:[]}),social),owner=(action,p={})=>act({owner:true,action,session:'owner-session',...p});
 const auth=async()=>{await owner('activate',{socialAccounts:[{id:aid,canReply:true}]});const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',code_verifier='v'.repeat(43),code_challenge=createHash('sha256').update(code_verifier).digest('base64url');const {client_id}=await act({action:'oauth_register',redirect_uris:[redirect_uri]});const {code}=await owner('oauth_grant',{client_id,redirect_uri,resource,response_type:'code',state:'s',code_challenge_method:'S256',code_challenge});return (await act({action:'oauth_exchange',client_id,redirect_uri,resource,grant_type:'authorization_code',code,code_verifier})).access_token};
 return {account,when,calls,owner,auth,act};
}
test('Dot queues public post privately; exact owner reviews and schedules once, not the connector',async()=>{
 const f=opsFixture(),token=await f.auth(),tool=(tool,args)=>f.act({token,tool,args}),draft={account_id:aid,text:'School tour recap',at:f.when,ai_generated:false};
 await assert.rejects(tool('social_queue_publication',{...draft,account_id:bid}),/authorised social account/);
 const first=await tool('social_queue_publication',draft);assert.equal(first.status,'pending');assert.deepEqual(await tool('social_queue_publication',draft),first);
 assert(!f.calls.some(c=>c.action.startsWith('schedule-')));
 await assert.rejects(tool('social_approve_publication',{id:first.id,confirm:true}),/Unknown tool/);
 await assert.rejects(f.owner('social_approve_publication',{id:first.id,confirm:true}),/Review/);
 const review=await f.owner('social_review_publication',{id:first.id});assert.equal(review.job.text,draft.text);assert.equal(review.job.username,f.account.username);assert.equal(review.job.at,draft.at);
 await assert.rejects(f.owner('social_approve_publication',{id:first.id,confirm:false}),/confirm/i);
 assert.equal((await f.owner('social_approve_publication',{id:first.id,confirm:true})).job.status,'queued');
 assert.equal(f.calls.filter(c=>c.action==='schedule-approve').length,1);
 const work=(await f.owner('state')).work.find(w=>w.id===first.id);assert.equal(work.status,'scheduled');assert.equal(work.job,'review-job');
 await assert.rejects(f.owner('social_approve_publication',{id:first.id,confirm:true}),/Review/);
});

test('owner-approved publication is actually placed in the existing Social Operator schedule, not a second scheduler',async t=>{
 const {s:ops}=store(),f=socialFixture('facebook'),mail=async()=>Response.json({accounts:[]}),now=Date.now(),posts=[];
 t.mock.method(globalThis,'fetch',async(url,opt={})=>{const p=new URL(url).pathname;if(p==='/v27.0/me')return Response.json({id:'123',name:'fixture'});if(p==='/v27.0/123/feed'){posts.push(JSON.parse(opt.body));return Response.json({id:'post-fixture'})}throw Error('Unexpected fixture request')});
 const social=async p=>Response.json(await socialAction(f.s,env,p)),act=x=>opsAction(ops,env,x,mail,social),owner=(action,p={})=>act({owner:true,action,session:'owner',...p});
 await owner('activate',{socialAccounts:[{id:aid,canReply:true}]});const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',code_verifier='v'.repeat(43),code_challenge=createHash('sha256').update(code_verifier).digest('base64url');const {client_id}=await act({action:'oauth_register',redirect_uris:[redirect_uri]});const {code}=await owner('oauth_grant',{client_id,redirect_uri,resource,response_type:'code',state:'s',code_challenge_method:'S256',code_challenge});const {access_token:token}=await act({action:'oauth_exchange',client_id,redirect_uri,resource,grant_type:'authorization_code',code,code_verifier});
 const {id}=await act({token,tool:'social_queue_publication',args:{account_id:aid,text:'Real queue fixture',at:now+120000,ai_generated:false}});
 assert.equal((await f.act('schedule-list')).jobs.length,0);const {job}=await owner('social_review_publication',{id});
 assert.equal(job.username,'fixture');assert.equal(job.text,'Real queue fixture');assert.equal((await f.act('schedule-list')).jobs.length,0);
 await assert.rejects(owner('social_approve_publication',{id,confirm:true,session:'different'}),/Review/);
 const confirmed=await owner('social_approve_publication',{id,confirm:true});assert.equal(confirmed.job.id,job.id);
 const actual=(await f.act('schedule-list')).jobs;assert.equal(actual.length,1);assert.equal(actual[0].status,'queued');assert.equal(actual[0].text,'Real queue fixture');assert.equal(posts.length,0);
 const realNow=Date.now;try{Date.now=()=>now+120000;const {socialAlarm}=await import('../social/service.mjs');await socialAlarm(f.s,env);await socialAlarm(f.s,env);}finally{Date.now=realNow}
 assert.deepEqual(posts,[{message:'Real queue fixture',published:true}]);assert.equal((await f.act('schedule-list')).jobs[0].status,'accepted');
});
test('publication permission revocation and failed scheduling fail closed',async()=>{
 const f=opsFixture(),token=await f.auth(),draft={account_id:aid,text:'Revocation fixture',at:f.when,ai_generated:false},r=await f.act({token,tool:'social_queue_publication',args:draft});
 await f.owner('social_review_publication',{id:r.id});await f.owner('revoke');
 await assert.rejects(f.owner('social_approve_publication',{id:r.id,confirm:true}),/Review/);assert(!f.calls.some(c=>c.action==='schedule-approve'));
 assert.equal((await f.act({token,tool:'social_queue_publication',args:draft})).denied,true);
});
test('lost scheduling response is recorded as unconfirmed and no automatic retry occurs',async()=>{
 const {s:ops}=store(),f=socialFixture('facebook'),mail=async()=>Response.json({accounts:[]});let approvals=0;
 const social=async p=>{const r=await socialAction(f.s,env,p);if(p.action==='schedule-approve'){approvals++;throw Error('Fixture response lost')}return Response.json(r)};
 const act=x=>opsAction(ops,env,x,mail,social),owner=(action,p={})=>act({owner:true,action,session:'owner',...p});
 await owner('activate',{socialAccounts:[{id:aid,canReply:true}]});const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',code_verifier='v'.repeat(43),code_challenge=createHash('sha256').update(code_verifier).digest('base64url');const {client_id}=await act({action:'oauth_register',redirect_uris:[redirect_uri]});const {code}=await owner('oauth_grant',{client_id,redirect_uri,resource,response_type:'code',state:'s',code_challenge_method:'S256',code_challenge});const {access_token:token}=await act({action:'oauth_exchange',client_id,redirect_uri,resource,grant_type:'authorization_code',code,code_verifier});
 const {id}=await act({token,tool:'social_queue_publication',args:{account_id:aid,text:'Lost response fixture',at:Date.now()+120000,ai_generated:false}});await owner('social_review_publication',{id});
 await assert.rejects(owner('social_approve_publication',{id,confirm:true}),/could not be confirmed/);
 assert.equal((await owner('state')).work.find(w=>w.id===id).status,'approval-unknown');
 assert.equal((await f.act('schedule-list')).jobs.length,1);
 await assert.rejects(owner('social_approve_publication',{id,confirm:true}),/Review/);assert.equal(approvals,1);
});
