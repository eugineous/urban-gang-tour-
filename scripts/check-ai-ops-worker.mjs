import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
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
 const issue=await o('issue',{mailbox:account.id,from:'booking@example.org'});assert.equal(issue.status,200,JSON.stringify(issue.body));
 const token=issue.body.token,headers={authorization:'Bearer '+token};
 const mcp=(method,params)=>post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method,params},headers);
 const list=await mcp('tools/list');assert.equal(list.status,200);assert.equal(list.body.result.tools.length,7);
 const draft=await mcp('tools/call',{name:'queue_email',arguments:{to:'recipient@example.org',subject:'Fixture only',body:'No actual email'}});
 assert.equal(draft.status,200);assert.equal(draft.body.result.isError,false,JSON.stringify(draft.body));
 const id=JSON.parse(draft.body.result.content[0].text).id;assert.equal(sent,0);
 const review=await o('review',{id});assert.equal(review.status,200,JSON.stringify(review.body));assert.equal(sent,0);assert.match(review.body.html,/No actual email/);
 const approve=await o('approve',{id});assert.equal(approve.status,200,JSON.stringify(approve.body));assert.equal(sent,0);
 const send=await o('send_next',{id});assert.equal(send.status,200,JSON.stringify(send.body));assert.equal(send.body.job.entries[0].status,'accepted',JSON.stringify(send.body));assert.equal(sent,1);
 assert.notEqual((await o('send_next',{id})).status,200);assert.equal(sent,1);
 assert.equal((await o('revoke')).status,200);assert.equal((await mcp('tools/list')).status,401);
 console.log('Pass: real Worker routing + encrypted Durable Object + Mail Studio mocked Gmail send; no real emails.');
}finally{await mf.dispose()}
