import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mac,seal} from '../control-approval.mjs';
const origin='https://urbangangtour.co.ke',owner='fixture@example.org',secret='local-fixture-only';
const fixture=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {protectControlRoom,withApprovals} from './control-room.mjs';
 class Base{async fetch(){return new Response(null,{status:404})}}
 export const SharedRateLimiter=withApprovals(Base);
 export default protectControlRoom({fetch:async r=>new URL(r.url).pathname==='/api/admin/me'?Response.json({ok:true,scope:'super_admin',email:'fixture@example.org'}):new Response('fixture')});
 `},bundle:true,platform:'node',format:'esm',write:false});
let sent=0;
const mf=new Miniflare(convertV4MiniflareOptions({name:'ai-ops-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{SESSION_SECRET:secret,CONTROL_ROOM_APPROVER:owner,GOOGLE_OAUTH_CLIENT_ID:'fixture',GOOGLE_OAUTH_CLIENT_SECRET:'fixture',ADMIN_ACCESS_CODE:'fixture'},modules:[{type:'ESModule',path:'entry.mjs',contents:fixture.outputFiles[0].text}],outboundService:async request=>{
 const url=new URL(request.url);
 if(url.pathname.endsWith('/token'))return Response.json({refresh_token:'mock-refresh',access_token:'mock-access',expires_in:3600});
 if(url.pathname.endsWith('/profile'))return Response.json({emailAddress:'booking@example.org'});
 if(url.pathname.endsWith('/sendAs'))return Response.json({sendAs:[{sendAsEmail:'booking@example.org',verificationStatus:'accepted'}]});
 if(url.pathname.endsWith('/send')){sent++;return Response.json({id:'fixture-accepted'})}
 return new Response(null,{status:403});
}}));
const cookie='__Host-tour-staff='+seal(secret,{kind:'__Host-tour-staff',id:'session-example',owner:mac(secret,'owner:'+owner),email:owner,token:'fixture-token',exp:Date.now()+900000});
const post=async(path,data,headers)=>{const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});const body=await r.json().catch(()=>({}));return {status:r.status,body}};
const o=(action,data={})=>post('/admin/ai-ops/action',{action,...data},{Origin:origin,cookie,'X-UGT-AI-Ops':'1'});
const m=(action,data={})=>post('/admin/mail/action',{action,...data},{Origin:origin,cookie,'X-Tour-Mail':'1'});
try{
 assert.equal((await mf.dispatchFetch(origin+'/admin/ai-ops',{redirect:'manual'})).status,303);
 assert.equal((await post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},{})).status,401);
 assert.equal((await mf.dispatchFetch(origin+'/admin/ai-ops',{headers:{cookie}})).status,200);
 const connect=await m('connect',{provider:'gmail',code:'fixture-code-12345'});assert.equal(connect.status,200,JSON.stringify(connect.body));
 const account=connect.body.account;assert.ok(account.addresses.includes('booking@example.org'));
 const issue=await o('activate',{mailboxes:[{id:account.id,from:'booking@example.org',canRead:true}]});assert.equal(issue.status,200,JSON.stringify(issue.body));assert.equal(issue.body.active,true);assert.equal(issue.body.token,undefined);
 const resource=origin+'/api/ai-ops/mcp',redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',scope='ugt.operations';
 const metadata=await mf.dispatchFetch(origin+'/.well-known/oauth-protected-resource/api/ai-ops/mcp');assert.equal((await metadata.json()).resource,resource);
 const reg=await post('/api/ai-ops/oauth/register',{redirect_uris:[redirect_uri],token_endpoint_auth_method:'none'},{});assert.equal(reg.status,201);
 assert.equal((await post('/api/ai-ops/oauth/register',{redirect_uris:['https://evil.example/']},{})).status,400);
 const verifier='a'.repeat(64),challenge=createHash('sha256').update(verifier).digest('base64url');
 const args={client_id:reg.body.client_id,redirect_uri,resource,scope,response_type:'code',state:'fixture-state',code_challenge:challenge,code_challenge_method:'S256'};
 const consent=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/authorize?'+new URLSearchParams(args),{headers:{cookie}});assert.equal(consent.status,200);assert.match(await consent.text(),/Authorize ChatGPT/);
 assert.equal((await post('/api/ai-ops/oauth/authorize',args,{})).status,401);
 const grant=await post('/api/ai-ops/oauth/authorize',args,{Origin:origin,cookie,'X-UGT-AI-Ops':'1'});assert.equal(grant.status,200,JSON.stringify(grant.body));
 const callback=new URL(grant.body.redirect);assert.equal(callback.searchParams.get('iss'),origin);assert.equal(callback.searchParams.get('state'),'fixture-state');
 const code=callback.searchParams.get('code');
 const exchange=async params=>{const r=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params).toString()});return {status:r.status,body:await r.json()}};
 const form={grant_type:'authorization_code',client_id:args.client_id,redirect_uri,resource,code,code_verifier:verifier};
 assert.equal((await exchange({...form,code_verifier:'b'.repeat(64)})).status,400);
 assert.equal((await exchange({...form,resource:'https://evil.example'})).status,400);
 const access=await exchange(form);assert.equal(access.status,200,JSON.stringify(access.body));
 assert.equal((await exchange(form)).status,400);
 const refreshed=await exchange({grant_type:'refresh_token',client_id:args.client_id,resource,refresh_token:access.body.refresh_token});assert.equal(refreshed.status,200);
 assert.equal((await exchange({grant_type:'refresh_token',client_id:args.client_id,resource,refresh_token:access.body.refresh_token})).status,400);
 const token=refreshed.body.access_token,headers={authorization:'Bearer '+token};
 const mcp=(method,params)=>post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method,params},headers);
 const list=await mcp('tools/list');assert.equal(list.status,200);assert.equal(list.body.result.tools.length,7);
 const draft=await mcp('tools/call',{name:'queue_email',arguments:{mailbox_id:account.id,to:'recipient@example.org',subject:'Fixture only',body:'No actual email'}});
 assert.equal(draft.status,200);assert.equal(draft.body.result.isError,false,JSON.stringify(draft.body));
 const id=JSON.parse(draft.body.result.content[0].text).id;assert.equal(sent,0);
 const review=await o('review',{id});assert.equal(review.status,200,JSON.stringify(review.body));assert.equal(sent,0);assert.match(review.body.html,/No actual email/);
 const approve=await o('approve',{id});assert.equal(approve.status,200,JSON.stringify(approve.body));assert.equal(sent,0);
 const send=await o('send_next',{id});assert.equal(send.status,200,JSON.stringify(send.body));assert.equal(send.body.job.entries[0].status,'accepted',JSON.stringify(send.body));assert.equal(sent,1);
 assert.notEqual((await o('send_next',{id})).status,200);assert.equal(sent,1);
 assert.equal((await o('revoke')).status,200);assert.equal((await mcp('tools/list')).status,401);
 console.log('Pass: real Worker routing + OAuth authorization code/PKCE + encrypted Durable Object + Mail Studio mocked Gmail send; no real emails.');
}finally{await mf.dispose()}
