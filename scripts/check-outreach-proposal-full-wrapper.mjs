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

try{
 const resource=origin+'/api/ai-ops/mcp',cloud='https://ugt-cloud-operations.euginemicah.chatgpt.site/connect/ugt/callback',native='https://chatgpt.com/connector_platform_oauth_redirect';
 assert.equal((await post('/admin/ai-ops/action',{action:'outreach_proposal_review',proposal_id:'00000000-0000-4000-8000-000000000000'},{})).status,401);
 const begin=await post('/api/control-approval/begin',{credential:'x'.repeat(32)},{Origin:origin});assert.equal(begin.status,200);
 const verified=await post('/api/control-approval/verify',{method:'mail',code:authCode},{Origin:origin,Cookie:begin.headers.get('set-cookie').split(';')[0]});assert.equal(verified.status,200);ownerHeaders.Cookie=verified.headers.get('set-cookie').split(';')[0];assert.equal(authProviderRequests,2);
 assert.equal((await op('activate',{mailboxes:[{id:account,from,canRead:true}]})).status,200);
 const authorize=async redirect_uri=>{const reg=await post('/api/ai-ops/oauth/register',{redirect_uris:[redirect_uri]});assert.equal(reg.status,201);const verifier='v'.repeat(64),args={client_id:reg.body.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'fixture',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'};const grant=await post('/api/ai-ops/oauth/authorize',args,ownerHeaders);assert.equal(grant.status,200);const code=new URL(grant.body.redirect).searchParams.get('code'),response=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:args.client_id,redirect_uri,resource,code,code_verifier:verifier}).toString()});assert.equal(response.status,200);return (await response.json()).access_token};
 const token=await authorize(cloud),nativeToken=await authorize(native);
 const rpc=(token,method,params)=>post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method,params},{Authorization:'Bearer '+token});
 const tools=async t=>((await rpc(t,'tools/list')).body.result.tools.map(x=>x.name));const call=(name,args,t=token)=>rpc(t,'tools/call',{name,arguments:args});
 assert.ok((await tools(token)).includes('outreach_prepare_batch'));assert.ok(!(await tools(token)).includes('outreach_send_approved'));assert.ok(!(await tools(nativeToken)).includes('outreach_prepare_batch'));
 const queue=async(to,body)=>{const q=await call('queue_email',{mailbox_id:account,to,subject:'Synthetic fixture only',body});assert.equal(q.body.result.isError,false);return JSON.parse(q.body.result.content[0].text).id};
 const id=await queue('recipient@fixture.example','PRIVATE_BODY_FIXTURE'),other=await queue('other@fixture.example','DIFFERENT_BODY_FIXTURE');
 const row={id,kind:'company',organization:'Fixture Organization',source:'https://fixture.example/contacts'},args={mailbox_id:account,rows_json:JSON.stringify([row])};
 const n=await call('outreach_prepare_batch',args,nativeToken);assert.ok(n.body.error||n.body.result?.isError===true);
 const before=Date.now(),prep=await call('outreach_prepare_batch',args);assert.equal(prep.body.result.isError,false);const p=JSON.parse(prep.body.result.content[0].text);assert.equal(p.status,'pending-owner-review');assert.ok(p.expires>before&&p.expires<=Date.now()+15*60*1000);assert.doesNotMatch(JSON.stringify(p),/PRIVATE_BODY_FIXTURE|recipient@fixture/);
 const again=await call('outreach_prepare_batch',args);assert.equal(JSON.parse(again.body.result.content[0].text).id,p.id);
 const conflict=await call('outreach_prepare_batch',{mailbox_id:account,rows_json:JSON.stringify([{...row,id:other,organization:'Other Fixture'}])});assert.ok(conflict.body.error||conflict.body.result.isError);
 assert.equal(sends,0);assert.ok(!(await tools(token)).includes('outreach_send_approved'));assert.equal((await op('state')).body.outreach,null);
 const direct=await post('/admin/ai-ops/action',{action:'outreach_proposal_approve',proposal_id:p.id,confirm:true},{Authorization:'Bearer '+token});assert.equal(direct.status,401);
 const anon=await mf.dispatchFetch(p.approval_url,{redirect:'manual'});assert.ok([303,401].includes(anon.status));assert.doesNotMatch(await anon.text(),/PRIVATE_BODY_FIXTURE/);
 const page=await mf.dispatchFetch(p.approval_url,{headers:{Cookie:ownerHeaders.Cookie,Accept:'text/html'}});assert.equal(page.status,200);assert.match(await page.text(),/Exact outreach batch/);assert.equal((await op('state')).body.outreach,null);
 const review=await op('outreach_proposal_review',{proposal_id:p.id});assert.equal(review.status,200);assert.equal(review.body.rows.length,1);assert.equal(review.body.rows[0].body,'PRIVATE_BODY_FIXTURE');assert.equal(review.body.rows[0].to,'recipient@fixture.example');
 const reject=await op('outreach_proposal_approve',{proposal_id:p.id,fingerprint:'0'.repeat(64),expectedRevision:review.body.expectedRevision,confirm:true});assert.notEqual(reject.status,200);assert.equal(sends,0);
 const approved=await op('outreach_proposal_approve',{proposal_id:p.id,fingerprint:review.body.fingerprint,expectedRevision:review.body.expectedRevision,confirm:true});assert.equal(approved.status,200);assert.equal(sends,0);assert.ok((await tools(token)).includes('outreach_send_approved'));
 const invalid=await call('outreach_send_approved',{work_id:other,confirm:true});assert.ok(invalid.body.error||invalid.body.result.isError);assert.equal(sends,0);
 const sent=await call('outreach_send_approved',{work_id:id,confirm:true});assert.equal(sent.body.result.isError,false);assert.equal(JSON.parse(sent.body.result.content[0].text).status,'accepted');assert.equal(sends,1);
 const duplicate=await call('outreach_send_approved',{work_id:id,confirm:true});assert.ok(duplicate.body.error||duplicate.body.result.isError);assert.equal(sends,1);
 console.log('PASS actual Control Room V2 owner OAuth; native prepare denied; proposal only public metadata, exact idempotence conflict, anonymous denial, immutable exact owner review and explicit approval, no send before grant, only exact separate mocked send, duplicate denied');
}finally{await mf.dispose()}
