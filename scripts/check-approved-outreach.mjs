import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mac,seal,unseal} from '../control-approval.mjs';
import {opsAction,resource,cloudCallback} from '../ai-ops/service.mjs';
import {mailAction} from '../mail/service.mjs';
const from='admin@urbangangtour.co.ke',owner='owner@example.invalid',id='b'.repeat(64),env={SESSION_SECRET:'outreach-fixture-only',CONTROL_ROOM_APPROVER:owner,ZOHO_CLIENT_ID:'fixture',ZOHO_CLIENT_SECRET:'fixture'};
function storage(){const rows=new Map();let tail=Promise.resolve(),alarm=null;const s={get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),delete:async k=>rows.delete(k),list:async({prefix='',limit=100})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:f=>{const result=tail.then(()=>f(s));tail=result.catch(()=>{});return result},getAlarm:async()=>alarm,setAlarm:async v=>{alarm=v}};return s;}
async function setup(t,{unknown=false,prior=false,rawHit=null,partial=false,malformed=false,now=Date.parse('2027-01-02T09:00:00Z')}={}){
 t.mock.timers.enable({apis:['Date'],now});
 const ops=storage(),mail=storage(),key=mac(env.SESSION_SECRET,'mail-v1:'+owner),opKey=mac(env.SESSION_SECRET,'ugt-ai-ops:v1');
 await mail.put('box:'+id,{until:0,box:seal(key,{id,provider:'zoho',email:from,addresses:[from],accountId:'123',access:'fixture-token',refresh:'fixture-refresh',expires:Date.now()+600000})});
 const sent=[];t.mock.method(globalThis,'fetch',async(url,opt={})=>{const u=new URL(url);assert.match(u.hostname,/^mail\.zoho\./);if(u.pathname==='/api/accounts/123/messages/search'){return Response.json({...(malformed?{}:{status:{code:200}}),data:rawHit?[rawHit]:prior?[{messageId:'123456789',folderId:'1',fromAddress:from,toAddress:'contact1@fixture.example',subject:'Prior message',receivedTime:Date.now()-1000}]:[],...(partial?{hasMore:true}:{})})}if(u.pathname==='/api/accounts/123/folders')return Response.json({status:{code:200},data:[{folderId:'1',folderType:'Sent'}]});assert.equal(u.pathname,'/api/accounts/123/messages');assert.equal(opt.method,'POST');sent.push(JSON.parse(opt.body));if(unknown)throw Error('Provider transport severed');return Response.json({status:{code:200},data:{messageId:'1709876190693100009'}})});
 const bridge=async p=>{try{return Response.json(await mailAction(mail,env,p))}catch(e){return Response.json({error:e.message},{status:400})}};
 const act=p=>opsAction(ops,env,p,bridge,async()=>Response.json({accounts:[]}));
 const own=(action,p={})=>act({action,owner:true,session:'fixture-owner',...p});
 await own('activate',{mailboxes:[{id,from,canRead:true}]});
 async function auth(redirect_uri=cloudCallback){const verifier='q'.repeat(43),code_challenge=createHash('sha256').update(verifier).digest('base64url');
 const c=await act({action:'oauth_register',redirect_uris:[redirect_uri]});
 const g=await own('oauth_grant',{client_id:c.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'fixture-state',code_challenge,code_challenge_method:'S256'});
 return (await act({action:'oauth_exchange',client_id:c.client_id,redirect_uri,resource,grant_type:'authorization_code',code:g.code,code_verifier:verifier})).access_token}
 const token=await auth(),call=(tool,args,alternate=token)=>act({token:alternate,tool,args});
 const queue=async(n=1,kind='company',recipient='contact'+n+'@fixture.example')=>{const r=await call('queue_email',{mailbox_id:id,to:recipient,subject:'Fixture subject '+n,body:'Synthetic outreach draft '+n+'. Not a real organization.'});return {id:r.id,kind,organization:'Fixture '+n,source:'https://fixture.example/contact/'+n}};
 const approve=async rows=>own('outreach_grant',{mailbox_id:id,rows,confirm:true,expectedRevision:(await own('state')).accessRevision});
 const send=(r,alternate=token)=>call('outreach_send_approved',{work_id:r.id,confirm:true},alternate);
 return {ops,mail,key,opKey,own,auth,call,queue,approve,send,sent};
}
test('exact owner batch only: unapproved and native token denied; one synthetic Zoho acceptance and no duplicate',async t=>{
 const s=await setup(t),r=await s.queue();await assert.rejects(s.send(r),/Outreach denied/);assert.equal(s.sent.length,0);
 await s.approve([r]);const native=await s.auth('https://chatgpt.com/connector_platform_oauth_redirect');await assert.rejects(s.send(r,native),/Outreach denied/);
 const result=await s.send(r);assert.equal(result.status,'accepted');assert.equal(s.sent.length,1);assert.equal(s.sent[0].fromAddress,from);assert.equal(s.sent[0].toAddress,'contact1@fixture.example');assert.match(s.sent[0].content,/Synthetic outreach draft 1/);
 await assert.rejects(s.send(r),/Outreach denied/);assert.equal(s.sent.length,1);
 const work=(await s.own('state')).work.find(w=>w.id===r.id);assert.equal(work.status,'accepted');assert.ok(work.job);
});
test('strict category five each, distinct recipient and organization, HTTPS source and no arbitrary body',async t=>{
 const s=await setup(t);const rows=[];for(let i=1;i<=6;i++)rows.push(await s.queue(i));await assert.rejects(s.approve(rows),/Outreach denied/);
 await assert.rejects(s.approve([{...rows[0],source:'http://fixture.example'}]),/Outreach denied/);
 await assert.rejects(s.approve([rows[0],{...rows[1],organization:rows[0].organization}]),/Outreach denied/);
 const r=await s.queue(20,'international-school','contact1@fixture.example');await assert.rejects(s.approve([rows[0],r]),/Outreach denied/);
 await s.approve([rows[0]]);await assert.rejects(s.call('outreach_send_approved',{work_id:rows[0].id,confirm:true,body:'injected'}),/Outreach denied/);assert.equal(s.sent.length,0);
});
test('revocation, pause and changed draft forbid sends, never mutate approved content',async t=>{
 const s=await setup(t),r=await s.queue();await s.approve([r]);await s.own('workflow',{department:'Communications',enabled:false});await assert.rejects(s.send(r),/Outreach denied/);
 await s.own('workflow',{department:'Communications',enabled:true});
 const k='work:'+r.id,w=unseal(s.opKey,await s.ops.get(k));await s.ops.put(k,seal(s.opKey,{...w,body:'changed'}));await assert.rejects(s.send(r),/Outreach denied/);
 await s.ops.put(k,seal(s.opKey,w));await s.own('outreach_revoke');await assert.rejects(s.send(r),/Outreach denied/);assert.equal(s.sent.length,0);
});
test('ambiguous transport recorded and blocked forever instead of automatic retry',async t=>{
 const s=await setup(t,{unknown:true}),r=await s.queue();await s.approve([r]);const outcome=await s.send(r);assert.equal(outcome.status,'outreach-unknown');assert.equal(s.sent.length,1);await assert.rejects(s.send(r),/Outreach denied/);assert.equal(s.sent.length,1);
 await s.own('outreach_revoke');const later=await s.queue(2,'company','contact1@fixture.example');await assert.rejects(s.approve([later]),/Outreach denied/);
});
test('mail storage rejects forged outreach envelope and opted out recipients',async t=>{
 const s=await setup(t),r=await s.queue();await s.approve([r]);
 await assert.rejects(mailAction(s.mail,env,{action:'outreach_review',outreachId:r.id,expires:Date.now()+1000,proof:'invalid',id,from,to:'contact1@fixture.example',subject:'x',body:'x'}),/Outreach grant unavailable/);
 await s.mail.put('stop:'+mac(env.SESSION_SECRET,'optout:contact1@fixture.example'),true);
 const outcome=await s.send(r);assert.equal(outcome.status,'outreach-unknown');assert.equal(s.sent.length,0);
});
test('midnight EAT invalidates old grant; revoked batch count never resets',async t=>{
 const s=await setup(t,{now:Date.parse('2027-01-02T20:55:00Z')}),r=await s.queue();await s.approve([r]);t.mock.timers.setTime(Date.parse('2027-01-02T21:00:00Z'));await assert.rejects(s.send(r),/Outreach denied/);assert.equal(s.sent.length,0);
});

test('existing correspondence or incomplete provider page stops cold outreach',async t=>{const s=await setup(t,{prior:true}),r=await s.queue();await s.approve([r]);const result=await s.send(r);assert.equal(result.status,'outreach-unknown');assert.equal(s.sent.length,0);});

test('five company and five school dispatches per EAT day, revoked batch cannot reset either cap',async t=>{const s=await setup(t),rows=[];for(let i=1;i<=10;i++)rows.push(await s.queue(i,i<=5?'company':'international-school'));await s.approve(rows);for(const row of rows){assert.equal((await s.send(row)).status,'accepted');t.mock.timers.setTime(Date.now()+1100)}assert.equal(s.sent.length,10);await s.own('outreach_revoke');const extra=await s.queue(11);await assert.rejects(s.approve([extra]),/Outreach denied/);for(const kind of ['company','international-school'])assert.equal(unseal(s.opKey,await s.ops.get('outreach:count:2027-01-02:'+kind)),5);assert.equal(s.sent.length,10);});

for(const [name,opts] of [['malformed non-draft raw hit',{rawHit:{messageId:'broken'}}],['unmatched raw hit',{rawHit:{fromAddress:'stranger@example.invalid',toAddress:'other@example.invalid',receivedTime:1,messageId:'123'}}],['explicit partial search',{partial:true}],['missing affirmative provider status',{malformed:true}]])test('raw coverage fails closed: '+name,async t=>{const s=await setup(t,opts),r=await s.queue();await s.approve([r]);const result=await s.send(r);assert.equal(result.status,'outreach-unknown');assert.equal(s.sent.length,0);});
