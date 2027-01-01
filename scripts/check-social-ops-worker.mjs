// Focused actual Workerd gateway/DO fixture; synthetic owner session is supplied
// here instead of exercising unrelated full-Control-Room/SQL authentication.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const origin='https://urbangangtour.co.ke',owner='fixture@example.test',secret='synthetic-fixture-secret',aid='a'.repeat(64);
const fixture=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {handleOps} from './ai-ops/gateway.mjs';
 import {opsStorage,opsAlarm} from './ai-ops/service.mjs';
 import {handleSocial,socialStorage} from './social/gateway.mjs';
 import {socialAlarm} from './social/service.mjs';
 import {mac,seal} from './control-approval.mjs';
 export class SharedRateLimiter {
  constructor(state,env){this.state=state;this.env=env}
  async fetch(req){const u=new URL(req.url),s=this.state.storage,e=this.env;
   if(u.hostname==='ai-ops.internal'){await s.put('fixture-kind','ops');return opsStorage(s,req,e)}
   if(u.hostname==='social.internal'){
    await s.put('fixture-kind','social');
    if(u.pathname==='/fixture-seed'){const key=mac(e.SESSION_SECRET,'social-v1:'+e.CONTROL_ROOM_APPROVER),id='a'.repeat(64);await s.put('account:'+id,{until:0,box:seal(key,{id,provider:'facebook',userId:'123',scopedId:'123',username:'UGT fixture',profile:'ugt',token:'fixture-token',proof:'fixture-proof',connectionId:'fixture-generation',expires:Date.now()+30*86400000,capabilities:{posts:true,comments:true,publish:true}})});return Response.json({ok:true})}
    return socialStorage(s,req,e)
   }
   if(u.hostname==='mail.internal')return Response.json({accounts:[]});return new Response(null,{status:404})
  }
  async alarm(){const k=await this.state.storage.get('fixture-kind');if(k==='ops')return opsAlarm(this.state.storage,this.env);if(k==='social')return socialAlarm(this.state.storage,this.env)}
 }
 export default {async fetch(req,env,ctx){const p=new URL(req.url).pathname,role=req.headers.get('X-Fixture-Role'),current=role==='owner'?{email:env.CONTROL_ROOM_APPROVER,id:'fixture-owner',token:'fixture-owner-token',exp:Date.now()+900000}:role==='staff'?{email:'staff@example.test',id:'fixture-staff',token:'fixture-staff-token'}:null;
  const live={fetch:async()=>Response.json({ok:true,scope:role==='staff'?'crew_admin':'super_admin',email:current?.email})};
  if(p==='/__fixture_seed'&&role==='owner'){const ns=env.UGT_RATE_LIMITER;return ns.get(ns.idFromName('control-social-v1')).fetch('https://social.internal/fixture-seed')}
  if(p.startsWith('/admin/social'))return handleSocial(req,current,live,env,ctx);
  return handleOps(req,current,live,env,ctx);
 }};
 `},bundle:true,platform:'node',format:'esm',write:false});
let sends=0,clock=Date.now(),providerCalls=[];
const mf=new Miniflare(convertV4MiniflareOptions({name:'social-ai-ops-fixture',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{SESSION_SECRET:secret,CONTROL_ROOM_APPROVER:owner},modules:[{type:'ESModule',path:'entry.mjs',contents:fixture.outputFiles[0].text}],outboundService:async req=>{
 const u=new URL(req.url);providerCalls.push({path:u.pathname,method:req.method});if(u.hostname!=='graph.facebook.com')throw Error('Unapproved fixture provider');
 const now=new Date(clock).toISOString();
 if(u.pathname==='/v27.0/123/conversations'){
  if(!u.searchParams.has('after'))return Response.json({data:[],paging:{next:'https://graph.facebook.com/v27.0/123/conversations?after=fixture-next&access_token=do-not-forward'}});
  assert.equal(u.searchParams.get('after'),'fixture-next');
  assert(!u.searchParams.has('access_token'));
  return Response.json({data:[{id:'fixture-conversation',updated_time:now}]});
 }
 if(u.pathname==='/v27.0/fixture-conversation/messages')return Response.json({data:[{id:'fixture-message',created_time:now,from:{id:'777',name:'Fixture contact'},to:{data:[{id:'123'}]},message:'Hello'}]});
 if(u.pathname==='/v27.0/123/messages'){sends++;assert.deepEqual(await req.json(),{messaging_type:'RESPONSE',recipient:{id:'777'},message:{text:'Thank you!'}});return Response.json({message_id:'fixture-accepted',recipient_id:'777'})}
 throw Error('Unexpected provider test path '+u.pathname);
}}));
const post=async(path,data,headers={})=>{const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});return {status:r.status,body:await r.json().catch(()=>({}))}};
const ownerHeaders={'X-Fixture-Role':'owner',Origin:origin,'X-UGT-AI-Ops':'1'},o=(action,data={})=>post('/admin/ai-ops/action',{action,...data},ownerHeaders),social=(action,data={})=>post('/admin/social/action',{action,...data},{'X-Fixture-Role':'owner',Origin:origin,'X-Tour-Social':'1'});
const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body};
try{
 assert.equal((await mf.dispatchFetch(origin+'/__fixture_seed',{headers:{'X-Fixture-Role':'owner'}})).status,200);
 assert.equal((await post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'})).status,401);
 assert.equal((await post('/admin/ai-ops/action',{action:'state'},{...ownerHeaders,'X-Fixture-Role':'staff'})).status,403);
 assert.equal((await post('/admin/ai-ops/action',{action:'state'},{...ownerHeaders,Origin:'https://invalid.example'})).status,403);
 const initial=ok(await o('state'));const enabled=ok(await o('configure_access',{enabled:true,expectedRevision:initial.accessRevision,expectedWorkflowRevision:initial.workflowRevision,mailboxes:[],socialAccounts:[{id:aid,provider:'facebook',profile:'ugt',username:'UGT fixture',canReply:true}],financeLedger:false,workflows:{checks:false,share:false,socialTriage:false,mailbox:null}}));assert.equal(enabled.active,true);assert.equal(enabled.permissionsChanged,true);
 const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',resource=origin+'/api/ai-ops/mcp',code_verifier='x'.repeat(43),code_challenge=createHash('sha256').update(code_verifier).digest('base64url');
 const reg=await post('/api/ai-ops/oauth/register',{redirect_uris:[redirect_uri]});assert.equal(reg.status,201);
 const {client_id}=reg.body,args={client_id,redirect_uri,resource,response_type:'code',state:'fixture',code_challenge_method:'S256',code_challenge,scope:'ugt.operations'};
 const grant=ok(await post('/api/ai-ops/oauth/authorize',args,ownerHeaders));const code=new URL(grant.redirect).searchParams.get('code');
 const exch=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id,redirect_uri,resource,code,code_verifier}).toString()});assert.equal(exch.status,200);const {access_token}=await exch.json();
 const mcp=async(method,params)=>post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method,params},{Authorization:'Bearer '+access_token});
 const call=async(name,args={})=>{const r=ok(await mcp('tools/call',{name,arguments:args})).result;assert.equal(r.isError,false,JSON.stringify(r));return JSON.parse(r.content[0].text)};
 const listed=ok(await mcp('tools/list')).result.tools.map(t=>t.name);assert(listed.includes('social_queue_publication'));assert(!listed.includes('social_approve_publication'));
 assert.deepEqual((await call('social_accounts')).accounts.map(x=>[x.id,x.connected]),[[aid,true]]);const authorised=ok(await o('state'));const monitoring=ok(await o('configure_access',{enabled:true,expectedRevision:authorised.accessRevision,expectedWorkflowRevision:authorised.workflowRevision,mailboxes:[],socialAccounts:[{id:aid,provider:'facebook',profile:'ugt',username:'UGT fixture',canReply:true}],financeLedger:false,workflows:{checks:false,share:true,socialTriage:false,mailbox:null}}));assert.equal(monitoring.permissionsChanged,false);assert.equal(monitoring.connected,true);
 const inbox=await call('social_inbox',{account_id:aid}),thread=await call('social_thread',{account_id:aid,ref:inbox.rows[0].ref});assert(thread.reply);assert.equal(inbox.pagesChecked,2);assert.equal(inbox.coverage,'provider-end');
 const review=await call('social_review_reply',{account_id:aid,kind:'message',ref:thread.reply,text:'Thank you!'});assert.equal(sends,0);
 const sent=await call('social_send_reply',{account_id:aid,kind:'message',ticket:review.ticket,confirm:true});assert.equal(sent.status,'accepted');assert.equal(sent.providerReplyId,'fixture-accepted');
 const fresh=await call('social_thread',{account_id:aid,ref:inbox.rows[0].ref});assert.equal(fresh.reply,null);assert.equal(fresh.attempt.status,'accepted');
 assert.equal((await call('social_send_reply',{account_id:aid,kind:'message',ticket:review.ticket,confirm:true})).providerReplyId,'fixture-accepted');assert.equal(sends,1);
 const before=providerCalls.length,at=Date.now()+3600000,draft=await call('social_queue_publication',{account_id:aid,text:'Fixture post',at,ai_generated:false});assert.equal(draft.status,'pending');assert.equal(providerCalls.length,before);
 assert.equal(ok(await social('schedule-list')).jobs.length,0);
 const publicReview=ok(await o('social_review_publication',{id:draft.id}));assert.equal(publicReview.job.username,'UGT fixture');assert.equal(publicReview.job.text,'Fixture post');
 assert.equal(ok(await social('schedule-list')).jobs.length,0);
 assert.notEqual((await o('social_approve_publication',{id:draft.id,confirm:false})).status,200);
 const approved=ok(await o('social_approve_publication',{id:draft.id,confirm:true}));assert.equal(approved.job.status,'queued');
 assert.equal(ok(await social('schedule-list')).jobs[0].id,approved.job.id);assert.equal(providerCalls.length,before);
 const end=ok(await o('state'));ok(await o('configure_access',{enabled:false,expectedRevision:end.accessRevision}));assert.equal((await mcp('tools/list')).status,401);assert.equal(sends,1);
 console.log('PASS actual Workerd AI Operations/Social gateways, private OAuth, separate Durable Objects, Meta DM receipt/dedupe, owner-only exact schedule and revocation; simulated providers only.');
}finally{await mf.dispose()}
