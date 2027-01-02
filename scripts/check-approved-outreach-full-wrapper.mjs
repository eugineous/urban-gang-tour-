import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const origin='https://urbangangtour.co.ke',owner='fixture@example.invalid',from='admin@urbangangtour.co.ke',account='b'.repeat(64),secret='mock-only';
const b=await build({stdin:{resolveDir:process.cwd(),contents:`
import {protectControlRoom,withApprovals} from './control-room.mjs';
import {SharedRateLimiter as Base} from './shared-rate-limit.mjs';
import {mac,seal} from './control-approval.mjs';
const owner='fixture@example.invalid',from='admin@urbangangtour.co.ke',id='b'.repeat(64),origin='https://urbangangtour.co.ke';
export class SharedRateLimiter extends withApprovals(Base){async fetch(req){if(new URL(req.url).hostname==='mail.internal'){const s=this.approvalState.storage;if(!await s.get('box:'+id))await s.put('box:'+id,{until:0,box:seal(mac(this.mailEnv.SESSION_SECRET,'mail-v1:'+owner),{id,provider:'zoho',email:from,addresses:[from],accountId:'123',access:'mock-token',refresh:'mock-refresh',expires:Date.now()+600000})})}return super.fetch(req)}}
export default protectControlRoom({fetch:async()=>Response.json({ok:true,scope:'super_admin',email:owner})});
`},bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'forbid-unused-postgres',setup(b){b.onResolve({filter:/^pg$/},()=>({path:'pg',namespace:'no-db'}));b.onLoad({filter:/.*/,namespace:'no-db'},()=>({contents:'export class Pool { constructor(){ throw Error("unexpected PostgreSQL attempt") } }',loader:'js'}));}}]});
let sends=0,authCode='',authProviderRequests=0;
const mf=new Miniflare(convertV4MiniflareOptions({name:'outreach-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{SESSION_SECRET:secret,CONTROL_ROOM_APPROVER:owner,ZOHO_CLIENT_ID:'fixture',ZOHO_CLIENT_SECRET:'fixture',GOOGLE_OAUTH_CLIENT_ID:'fixture',ADMIN_ACCESS_CODE:'fixture-only-code',RESEND_API_KEY:'fixture-only'},modules:[{type:'ESModule',path:'entry.mjs',contents:b.outputFiles[0].text}],outboundService:async request=>{const u=new URL(request.url);if(u.hostname==='oauth2.googleapis.com'&&u.pathname==='/tokeninfo'){authProviderRequests++;return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,hd:'example.invalid',exp:Math.floor(Date.now()/1000)+600,email:owner})}if(request.url==='https://api.resend.com/emails'){authProviderRequests++;authCode=(await request.json()).text.match(/code: (\d+)/)[1];return Response.json({id:'fixture'})}console.log('mock provider',u.hostname,u.pathname,request.method);assert.match(u.hostname,/^mail\.zoho\./);if(u.pathname.endsWith('/messages/search'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/folders'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/messages')&&request.method==='POST'){const p=await request.json();assert.equal(p.fromAddress,from);assert.equal(p.toAddress,'recipient@fixture.example');sends++;return Response.json({status:{code:200},data:{messageId:'1709876190693100009'}})}return new Response(null,{status:403})}}));
const post=async(path,data,headers={})=>{const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});return {status:r.status,headers:r.headers,body:await r.json().catch(()=>({}))}};
const ownerHeaders={Origin:origin,'X-UGT-AI-Ops':'1'};
const op=(action,p={})=>post('/admin/ai-ops/action',{action,...p},ownerHeaders);
try {
 assert.notEqual((await post('/admin/ai-ops/action',{action:'outreach_grant'},{})).status,200);const begin=await post('/api/control-approval/begin',{credential:'x'.repeat(32)},{Origin:origin});assert.equal(begin.status,200);const verified=await post('/api/control-approval/verify',{method:'mail',code:authCode},{Origin:origin,Cookie:begin.headers.get('set-cookie').split(';')[0]});assert.equal(verified.status,200);ownerHeaders.Cookie=verified.headers.get('set-cookie').split(';')[0];assert.equal(authProviderRequests,2);assert.equal((await post('/admin/ai-ops/action',{action:'outreach_grant'},{Origin:origin,Cookie:ownerHeaders.Cookie})).status,403);
 assert.equal((await op('activate',{mailboxes:[{id:account,from,canRead:true}]})).status,200);
 const resource=origin+'/api/ai-ops/mcp',redirect_uri='https://ugt-cloud-operations.euginemicah.chatgpt.site/connect/ugt/callback',verifier='v'.repeat(64);
 const reg=await post('/api/ai-ops/oauth/register',{redirect_uris:[redirect_uri]});assert.equal(reg.status,201);
 const args={client_id:reg.body.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'fixture',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'};
 const grant=await post('/api/ai-ops/oauth/authorize',args,ownerHeaders);assert.equal(grant.status,200,JSON.stringify(grant.body));const code=new URL(grant.body.redirect).searchParams.get('code');
 const response=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:args.client_id,redirect_uri,resource,code,code_verifier:verifier}).toString()});assert.equal(response.status,200);const token=(await response.json()).access_token;
 const rpc=(method,params)=>post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method,params},{Authorization:'Bearer '+token});
 const tools=async()=>((await rpc('tools/list')).body.result.tools.map(x=>x.name));
 assert.ok(!(await tools()).includes('outreach_send_approved'));
 const q=await rpc('tools/call',{name:'queue_email',arguments:{mailbox_id:account,to:'recipient@fixture.example',subject:'Fixture only',body:'Synthetic no real email'}});assert.equal(q.body.result.isError,false);
 const id=JSON.parse(q.body.result.content[0].text).id;assert.equal(sends,0);
 const state=await op('state');assert.equal(state.status,200);
 const approved=await op('outreach_grant',{mailbox_id:account,expectedRevision:state.body.accessRevision,confirm:true,rows:[{id,kind:'company',organization:'Fixture Organization',source:'https://fixture.example/contacts'}]});assert.equal(approved.status,200,JSON.stringify(approved.body));
 assert.ok((await tools()).includes('outreach_send_approved'));
 const send=await rpc('tools/call',{name:'outreach_send_approved',arguments:{work_id:id,confirm:true}});assert.equal(send.body.result.isError,false,JSON.stringify(send.body));assert.equal(JSON.parse(send.body.result.content[0].text).status,'accepted');assert.equal(sends,1);
 const duplicate=await rpc('tools/call',{name:'outreach_send_approved',arguments:{work_id:id,confirm:true}});assert.equal(duplicate.body.result.isError,true);assert.equal(sends,1);
 assert.equal((await op('outreach_revoke')).status,200);assert.ok(!(await tools()).includes('outreach_send_approved'));
 console.log('PASS actual Control Room durable owner V2 Workerd gateway OAuth, separate owner grant, exact Zoho mock acceptance, duplicate deny, revoke hides tool, no real outbound');
}finally{await mf.dispose()}
