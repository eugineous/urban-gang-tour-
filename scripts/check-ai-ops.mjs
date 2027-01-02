import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {opsAction,definitions,resource} from '../ai-ops/service.mjs';
import {handleOps} from '../ai-ops/gateway.mjs';
const env={SESSION_SECRET:'test-only-secret',CONTROL_ROOM_APPROVER:'owner@example.test'};
const boxes=[{id:'a',provider:'gmail',email:'fixture@gmail.com',addresses:['fixture@gmail.com']},{id:'b',provider:'zoho',email:'admin@example.test',addresses:['admin@example.test']}];
function setup(){
 const m=new Map(),calls=[];
 const storage={getAlarm:async()=>null,setAlarm:async()=>{},get:async k=>m.get(k),put:async(k,v)=>m.set(k,v),delete:async k=>m.delete(k),list:async({prefix,limit})=>new Map([...m].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async fn=>fn(storage)};
 const mail=async p=>{calls.push(p);return Response.json(p.action==='state'?{accounts:boxes}:p.action==='review'?{ticket:'preview-ticket',job:{id:'j'},html:'<p>Preview</p>'}:p.action==='approve'?{job:{id:'j'}}:p.action==='next'?{job:{id:'j',entries:[{status:'accepted'}]}}:{messages:[]})};
 const socialAccounts=[{id:'a'.repeat(64),provider:'instagram',profile:'ugt',username:'fixture',expires:Date.now()+600000,capabilities:{posts:true,comments:true,publish:true}},{id:'b'.repeat(64),provider:'facebook',profile:'personal',username:'unselected',expires:Date.now()+600000}];
 const socialCalls=[];const social=async p=>{socialCalls.push(p);if(p.action==='state')return Response.json({accounts:socialAccounts});const account=socialAccounts.find(a=>a.id===p.allowedAccount);if(p.action==='review'||p.action.endsWith('-review'))return Response.json({from:account.username,to:'fixture-user',text:p.text,ticket:'reviewed'});if(p.action==='approve'||p.action.endsWith('-approve'))return Response.json({status:'accepted'});return Response.json(p.action==='thread'?{account,messages:[],reply:'replyable'}:p.action==='unanswered'?{account,coverage:'signed-webhook-receipts-only',rows:[{ref:'opaque'}]}:p.action==='history-status'?{account,coverage:'provider-visible-conversation-index',rows:[]}:{account,rows:[{ref:'opaque'}],next:'next'})};
 const act=x=>opsAction(storage,env,x,mail,social);
 const owner=(action,p={})=>act({owner:true,action,session:'session',...p});
 const activate=(read=true)=>owner('activate',{mailboxes:boxes.map(b=>({id:b.id,from:b.email,canRead:read}))});
 const authorize=async()=>{const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',verifier='q'.repeat(43),code_challenge=createHash('sha256').update(verifier).digest('base64url');
  const registered=await act({action:'oauth_register',redirect_uris:[redirect_uri],token_endpoint_auth_method:'none'});
  const approved=await owner('oauth_grant',{client_id:registered.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'state',code_challenge,code_challenge_method:'S256'});
  return act({action:'oauth_exchange',client_id:registered.client_id,redirect_uri,resource,grant_type:'authorization_code',code:approved.code,code_verifier:verifier});
 };
 const call=(token,tool,args)=>act({token,tool,args});
 return {storage,m,calls,act,owner,activate,authorize,call,socialAccounts,socialCalls};
}
test('activation selects two mailboxes without exposing a key; OAuth required, revocation and rotation work',async()=>{
 const s=setup();assert.equal((await s.call('no','mailbox')).denied,true);
 const enabled=await s.activate(false);assert.equal(enabled.mailboxes.length,2);assert.ok(!('token' in enabled));assert.equal((await s.owner('state')).config.connected,false);
 const auth=await s.authorize();assert.equal((await s.owner('state')).config.connected,true);
 const m=await s.call(auth.access_token,'mailbox');assert.equal(m.mailboxes.length,2);assert.equal(m.mailboxes[0].readEnabled,false);
 await assert.rejects(s.call(auth.access_token,'inbox',{mailbox_id:'a'}),/not approved/);
 await s.activate(true);assert.equal((await s.call(auth.access_token,'mailbox')).denied,true);
 const next=await s.authorize();assert.deepEqual(await s.call(next.access_token,'inbox',{mailbox_id:'a'}),{messages:[]});assert.deepEqual(await s.call(next.access_token,'inbox',{mailbox_id:'b'}),{messages:[]});
 await assert.rejects(s.call(next.access_token,'inbox',{mailbox_id:'other'}),/authorised mailbox/);
 await s.owner('revoke');assert.equal((await s.call(next.access_token,'mailbox')).denied,true);
});
test('operator drafts within specified mailbox and never dispatches without owner review',async()=>{
 const s=setup();await s.activate();const {access_token:token}=await s.authorize();
 const draft={mailbox_id:'a',to:'x@example.test',body:'Hello',subject:'An inquiry',mailbox:'another',from:'other@example.test'};
 const one=await s.call(token,'queue_email',draft);assert.equal(one.status,'pending');assert.deepEqual(await s.call(token,'queue_email',draft),one);
 const two=await s.call(token,'queue_email',{...draft,mailbox_id:'b'});assert.notEqual(two.id,one.id);
 await assert.rejects(s.call(token,'queue_email',{...draft,mailbox_id:'other'}),/authorised mailbox/);
 await assert.rejects(s.call(token,'approve',{id:one.id}),/Unknown tool/);
 await assert.rejects(s.call(token,'send_next',{id:one.id}),/Unknown tool/);
 await assert.rejects(s.owner('approve',{id:one.id}),/Review/);
 const r=await s.owner('review',{id:one.id});assert.equal(r.item.from,boxes[0].email);assert.equal(r.item.mailbox,'a');
 assert.equal((await s.owner('review',{id:two.id})).item.from,boxes[1].email);
 assert.equal(s.calls.filter(x=>x.action==='next').length,0);
 await s.owner('approve',{id:one.id});await s.owner('send_next',{id:one.id});
 assert.equal(s.calls.filter(x=>x.action==='next').length,1);
 await assert.rejects(s.owner('send_next',{id:one.id}),/Approve/);
});
test('reject unverified senders, unsupported recipients and invalid department',async()=>{
 const s=setup();
 await assert.rejects(s.owner('activate',{mailboxes:[{id:'a',from:'invalid@example.org'}]}),/verified sender/);
 await s.activate();const {access_token:token}=await s.authorize();
 await assert.rejects(s.call(token,'queue_email',{mailbox_id:'a',to:'a@example.test,b@example.test',subject:'X',body:'Y'}),/valid email/);
 await assert.rejects(s.call(token,'queue_email',{mailbox_id:'a',to:'a@example.test',subject:'X',body:'y'.repeat(10001)}),/Invalid/);
 await assert.rejects(s.call(token,'create_work',{department:'Unknown',title:'X',details:'Y'}),/Unknown department/);
 assert.equal((await s.call(token,'create_work',{department:'Bookings',title:'School follow-up',details:'Draft quote'})).status,'pending');
 assert.deepEqual(definitions.filter(x=>/send|approve|publish|delete/i.test(x.name)).map(x=>x.name),['social_send_reply','mail_send_routine_reply','outreach_send_standing','outreach_send_approved']);assert.equal(definitions.find(x=>x.name==='social_send_reply').annotations.readOnlyHint,false);
});
test('gateway refuses anonymous owner and MCP requests, and cross-origin owner actions',async()=>{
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
test('school prospect saves are mailbox scoped and never send or subscribe',async()=>{
 const s=setup();await s.activate(false);let {access_token:token}=await s.authorize();
 await assert.rejects(s.call(token,'save_prospect',{mailbox_id:'a',ref:'fixture',school:'Example School'}),/not approved/);
 await s.activate(true);({access_token:token}=await s.authorize());
 await assert.rejects(s.call(token,'save_prospect',{mailbox_id:'other',ref:'fixture',school:'Example School'}),/authorised mailbox/);
 await s.call(token,'save_prospect',{mailbox_id:'a',ref:'fixture',school:'Example School'});
 await s.call(token,'list_prospects',{mailbox_id:'b'});
 assert.equal(s.calls.find(x=>x.action==='prospect_save').id,'a');
 assert.equal(s.calls.find(x=>x.action==='prospect_list').id,'b');
 assert(!s.calls.some(x=>x.action==='next'||x.action==='newsletter_import'));
});
import {companyTotals,runWatch} from '../ai-ops/watch.mjs';
test('scheduled checks honour read opt-in, department pauses, revocation and duplicate messages',async()=>{
 const s=setup();
 await s.activate();
 const {access_token:token}=await s.authorize();
 const toggle=(department,enabled)=>s.owner('workflow',{department,enabled});
 let reads=0;
 const cycle=()=>runWatch(s.storage,env,async()=>{
  reads++;return {messages:[{from:'principal',subject:'School visit',snippet:'Can we book you?',date:100}]};
 },async url=>url.endsWith('products')?new Response(null,{status:503}):Response.json({}));
 await toggle('checks',true);await cycle();assert.equal(reads,0);
 await s.owner('workflow',{department:'inbox',mailbox:'a'});
 await cycle();await cycle();
 const state=await s.owner('state');
 assert.equal(state.work.length,1);assert.equal(state.work[0].department,'Bookings');
 assert.equal(state.watch.pages.at(-1).warning,'HTTP 503');
 assert.equal(state.watch.pages.at(-2).warning,'Invalid catalogue response');
 await runWatch(s.storage,env,async()=>({messages:[]}),async url=>Response.json({ok:true,events:[],products:[{id:'private-fixture'}]}));
 const pages=(await s.owner('state')).watch.pages;
 assert.equal(pages.at(-2).warning,'No public listings');
 assert.equal(pages.at(-1).count,1);
 assert.equal(pages.at(-1).warning,'');
 assert(!JSON.stringify(pages).includes('private-fixture'));
 await toggle('Bookings',false);
 assert.deepEqual((await s.call(token,'list_work')).work,[]);
 await assert.rejects(s.call(token,'create_work',{department:'Bookings',title:'test',details:'test'}),/paused/);
 await assert.rejects(s.call(token,'business_snapshot'),/not shared/);
 const figures=await companyTotals(async view=>view==='today'?new Response(null,{status:503}):Response.json({ok:true,items:[{key:'orders',count:3,email:'private'}]}));
 await s.owner('snapshot',{figures});await toggle('share',true);
 const shared=await s.call(token,'business_snapshot');
 assert.deepEqual(shared.values,[{department:'Commerce',label:'Paid orders to review',count:3}]);
 await s.owner('revoke');await cycle();assert.equal(reads,2);
 assert.equal((await s.owner('state')).watch.share,false);
});


test('triage ignores ticket acknowledgments and own mail, uses neutral internal partner follow-ups and deduplicates pending cases',async()=>{
 const s=setup();await s.activate();await s.owner('workflow',{department:'checks',enabled:true});await s.owner('workflow',{department:'inbox',mailbox:'a'});
 const messages=[
 {from:'desk@example.test',subject:'Request Received - Event Sponsorship - UGT x Sanlam',snippet:'Your request has been received',date:10},
 {from:'desk@example.test',subject:'Ticket Received - Event Sponsorship - UGT x APA',snippet:'Your ticket number is 10',date:11},
 {from:'fixture@gmail.com',subject:'School event proposal',snippet:'Can we book you?',date:12},
 {from:'partner@example.test',subject:'Re: Event Sponsorship - UGT x Partner',snippet:'We can offer venue support. Could you confirm the dates?',date:13},
 {from:'partner@example.test',subject:'Event Sponsorship - UGT x Partner',snippet:'Could you confirm the dates?',date:14},
 {from:'school@example.test',subject:'School visit',snippet:'Can we book you for a school talent day?',date:15},
 {from:'other@example.test',subject:'School newsletter',snippet:'Monthly bulletin. See the calendar.',date:16},
 ];
 const cycle=()=>runWatch(s.storage,env,async()=>({messages}),async()=>Response.json({ok:true,events:[],products:[]}));
 await cycle();await cycle();const state=await s.owner('state');assert.equal(state.work.length,2);assert(state.work.some(w=>w.title.startsWith('Partner response')));assert(state.work.some(w=>w.title.startsWith('School enquiry')));assert(!JSON.stringify(state.work).includes('Thank you for contacting'));
});


test('triage migration dismisses only superseded automatic pending work; rechecks real replies and retains manual work',async()=>{
 const s=setup();await s.activate();await s.owner('workflow',{department:'checks',enabled:true});await s.owner('workflow',{department:'inbox',mailbox:'a'});
 const {mac,seal,unseal}=await import('../control-approval.mjs');const key=mac(env.SESSION_SECRET,'ugt-ai-ops:v1');
 const w=unseal(key,await s.storage.get('watch'));w.seen=['old-triage'];await s.storage.put('watch',seal(key,w));
 for(const [id,source] of [['old-auto','Inbox rules'],['manual','Owner']])await s.storage.put('work:'+id,seal(key,{id,type:'work',mailbox:'a',department:'Communications',source,status:'pending',created:1,title:'Partner enquiry · Request Received - sponsorship'}));
 await runWatch(s.storage,env,async()=>({messages:[{from:'desk@example.test',subject:'Request Received - sponsorship',snippet:'Your ticket has been received',date:10},{from:'partner@example.test',subject:'Re: sponsorship',snippet:'We can offer venue support. Can you send dates?',date:11}]}),async()=>Response.json({ok:true,events:[],products:[]}));
 const state=await s.owner('state');assert.equal(state.work.find(w=>w.id==='old-auto').status,'dismissed');assert.equal(state.work.find(w=>w.id==='manual').status,'pending');assert.equal(state.work.filter(w=>w.title.startsWith('Partner response')).length,1);
});

test('direct social and mail history are owner-scoped, epoch-bound, and replies opt-in',async()=>{
 const s=setup(),[a,b]=s.socialAccounts;await s.activate();let {access_token:token}=await s.authorize();
 assert.deepEqual(await s.call(token,'social_accounts'),{accounts:[]});
 await assert.rejects(s.call(token,'social_inbox',{account_id:a.id}),/authorised social/);
 await s.call(token,'mail_history',{mailbox_id:'a',contact:'friend@example.test'});assert.equal(s.calls.at(-1).action,'history');
 await s.owner('activate',{socialAccounts:[{id:a.id}]});assert.equal((await s.call(token,'mailbox')).denied,true);({access_token:token}=await s.authorize());
 assert.deepEqual((await s.call(token,'social_accounts')).accounts.map(x=>x.id),[a.id]);
 await assert.rejects(s.call(token,'social_inbox',{account_id:b.id}),/authorised social/);
 await s.call(token,'social_inbox',{account_id:a.id,cursor:'opaque',allowedAccount:b.id});
 const call=s.socialCalls.at(-1);assert.equal(call.allowedAccount,a.id);assert.equal(call.allowedProvider,a.provider);assert.equal(call.allowedProfile,a.profile);
 assert.equal((await s.call(token,'social_thread',{account_id:a.id,ref:'opaque'})).reply,undefined);assert.equal(s.socialCalls.at(-1).session,call.session);
 await assert.rejects(s.call(token,'social_review_reply',{account_id:a.id,kind:'message',ref:'opaque',text:'Hi'}),/not authorised replies/);
 await s.owner('activate',{socialAccounts:[{id:a.id,canReply:true}]});assert.equal((await s.call(token,'social_accounts')).denied,true);({access_token:token}=await s.authorize());
 assert.equal((await s.call(token,'social_thread',{account_id:a.id,ref:'opaque'})).reply,'replyable');
 const review=await s.call(token,'social_review_reply',{account_id:a.id,kind:'message',ref:'replyable',text:'Hello fixture!'});
 assert.equal(review.text,'Hello fixture!');
 await assert.rejects(s.call(token,'social_send_reply',{account_id:a.id,kind:'message',ticket:review.ticket,confirm:false}),/confirm the exact reply/);
 assert.equal((await s.call(token,'social_send_reply',{account_id:a.id,kind:'message',ticket:review.ticket,confirm:true})).status,'accepted');
 assert.equal(s.socialCalls.at(-1).allowedAccount,a.id);assert.equal(s.socialCalls.at(-1).action,'approve');
 await assert.rejects(s.call(token,'social_send_reply',{account_id:b.id,kind:'message',ticket:review.ticket,confirm:true}),/authorised social/);
 await s.owner('revoke');assert.equal((await s.call(token,'social_accounts')).denied,true)
});

test('OAuth consent discloses exact per-mailbox routine sending opt-in; legacy and nonread grants stay disabled',async()=>{
 const calls=[];
 let config={mailboxes:[{from:'owner@example.test',canRead:true,canRoutineReply:true},{from:'admin@example.test',canRead:true},{from:'draft@example.test',canRead:false,canRoutineReply:true},{from:'bad<name>@example.test',canRead:true,canRoutineReply:'true'}],socialAccounts:[]};
 const e={...env,UGT_RATE_LIMITER:{idFromName:x=>x,get:()=>({fetch:async(_,p)=>{calls.push(JSON.parse(p.body));return Response.json({config})}})}};
 const live={fetch:async()=>Response.json({ok:true,scope:'super_admin',email:env.CONTROL_ROOM_APPROVER})};
 const req=()=>new Request('https://urbangangtour.co.ke/api/ai-ops/oauth/authorize?redirect_uri=https%3A%2F%2Fchatgpt.com%2Fconnector_platform_oauth_redirect');
 const current={email:env.CONTROL_ROOM_APPROVER,token:'fixture',id:'fixture'};
 const result=await handleOps(req(),current,live,e,{});
 assert.equal(result.status,200);assert.match(result.headers.get('Cache-Control'),/no-store/);
 const html=await result.text();
 assert.match(html,/owner@example.test \(read, draft and routine inbound reply sending enabled\)/);
 assert.match(html,/admin@example.test \(read and draft; routine sending disabled\)/);
 assert.match(html,/draft@example.test \(draft only; routine sending disabled\)/);
 assert.match(html,/bad&lt;name&gt;@example.test \(read and draft; routine sending disabled\)/);
 assert.match(html,/24\/7/);assert.doesNotMatch(html,/07:00 and 20:00 EAT/);assert.match(html,/All other outgoing email.*requires separate owner approval/);
 assert.match(html,/never send bulk mail or retry uncertain delivery/);
 assert.equal((html.match(/routine inbound reply sending enabled/g)||[]).length,1);
 assert.deepEqual(calls.map(c=>c.action),['state']);
 config={mailboxes:[],socialAccounts:[]};
 const empty=await (await handleOps(req(),current,live,e,{})).text();assert.match(empty,/Authorised mailboxes: None\./);
 const anonymous=await (await handleOps(req(),null,live,e,{})).text();assert.doesNotMatch(anonymous,/owner@example.test|routine inbound reply sending enabled/);
});

test('unanswered receipts require per-account reply consent, use one bounded read and never send',async()=>{
 const s=setup(),[a,b]=s.socialAccounts;await s.owner('activate',{socialAccounts:[{id:a.id}]});let {access_token:token}=await s.authorize();
 await assert.rejects(s.call(token,'social_unanswered',{account_id:a.id}),/not authorised replies/);
 await s.owner('activate',{socialAccounts:[{id:a.id,canReply:true}]});assert.equal((await s.call(token,'social_unanswered',{account_id:a.id})).denied,true);({access_token:token}=await s.authorize());
 await assert.rejects(s.call(token,'social_unanswered',{account_id:b.id}),/authorised social/);
 const result=await s.call(token,'social_unanswered',{account_id:a.id});assert.equal(result.rows.length,1);assert.equal(s.socialCalls.at(-1).action,'unanswered');assert.equal(s.socialCalls.at(-1).allowedUsername,a.username);assert.equal(s.socialCalls.filter(x=>x.action==='unanswered').length,1);assert(!s.socialCalls.some(x=>['review','approve'].includes(x.action)));
 await s.owner('revoke');assert.equal((await s.call(token,'social_unanswered',{account_id:a.id})).denied,true);
});

test('history start queues all exact OAuth-authorised accounts and status is scoped read-only',async()=>{
 const s=setup(),[a,b]=s.socialAccounts;await s.owner('activate',{socialAccounts:[{id:a.id},{id:b.id}]});const {access_token:token}=await s.authorize();
 const result=await s.call(token,'social_history_start',{});assert.equal(result.jobs.length,2);assert(result.jobs.every(j=>j.status==='queued'));assert(!s.socialCalls.some(x=>x.action==='history-step'));
 const status=await s.call(token,'social_history_status',{account_id:a.id});assert.equal(status.coverage,'provider-visible-conversation-index');assert.equal(s.socialCalls.at(-1).allowedUsername,a.username);
 await assert.rejects(s.call(token,'social_history_status',{account_id:'wrong'}),/authorised social/);await s.owner('revoke');assert.equal((await s.call(token,'social_history_start',{})).denied,true);
});
