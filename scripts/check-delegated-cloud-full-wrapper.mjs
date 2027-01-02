import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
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
const mf=new Miniflare(convertV4MiniflareOptions({name:'outreach-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{SESSION_SECRET:secret,CONTROL_ROOM_APPROVER:owner,ZOHO_CLIENT_ID:'fixture',ZOHO_CLIENT_SECRET:'fixture',GOOGLE_OAUTH_CLIENT_ID:'fixture',ADMIN_ACCESS_CODE:'fixture-only-code',RESEND_API_KEY:'fixture-only'},modules:[{type:'ESModule',path:'entry.mjs',contents:b.outputFiles[0].text}],outboundService:async request=>{const u=new URL(request.url);if(u.hostname==='oauth2.googleapis.com'&&u.pathname==='/tokeninfo'){authProviderRequests++;return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,hd:'example.invalid',exp:Math.floor(Date.now()/1000)+600,email:owner})}if(request.url==='https://api.resend.com/emails'){authProviderRequests++;authCode=(await request.json()).text.match(/code: (\d+)/)[1];return Response.json({id:'fixture'})}console.log('mock provider',u.hostname,u.pathname,request.method);assert.match(u.hostname,/^mail\.zoho\./);if(u.pathname.endsWith('/messages/search'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/folders'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/messages')&&request.method==='POST'){sends++;throw Error('Unexpected provider send')}return new Response(null,{status:403})}}));
const post=async(path,data,headers={})=>{const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});return {status:r.status,headers:r.headers,body:await r.json().catch(()=>({}))}};
const ownerHeaders={Origin:origin,'X-UGT-AI-Ops':'1'};
const op=(action,p={})=>post('/admin/ai-ops/action',{action,...p},ownerHeaders);

let browser;
try {
 const authorize=origin+'/api/ai-ops/oauth/authorize',resource=origin+'/api/ai-ops/mcp',cloud='https://ugt-cloud-operations.euginemicah.chatgpt.site/connect/ugt/callback',nativeRedirect='https://chatgpt.com/connector_platform_oauth_redirect';
 const anonymous=await mf.dispatchFetch(authorize+'?'+new URLSearchParams({redirect_uri:cloud,delegate_cloud:'true'}),{redirect:'manual'});assert.ok([200,303].includes(anonymous.status));assert.doesNotMatch(await anonymous.text(),/id="delegate-cloud"/);
 assert.equal((await post('/admin/ai-ops/action',{action:'cloud_delegate_revoke',confirm:true},{})).status,401);
 const begin=await post('/api/control-approval/begin',{credential:'x'.repeat(32)},{Origin:origin});assert.equal(begin.status,200);
 const verified=await post('/api/control-approval/verify',{method:'mail',code:authCode},{Origin:origin,Cookie:begin.headers.get('set-cookie').split(';')[0]});assert.equal(verified.status,200);ownerHeaders.Cookie=verified.headers.get('set-cookie').split(';')[0];assert.equal(authProviderRequests,2);
 assert.equal((await op('activate',{mailboxes:[{id:account,from,canRead:true}],financeLedger:true})).status,200);
 const state=await op('state');assert.equal(state.status,200);assert.equal(state.body.cloudDelegation,null);
 const getConsent=await mf.dispatchFetch(authorize+'?'+new URLSearchParams({redirect_uri:cloud,delegate_cloud:'true'}),{headers:{Cookie:ownerHeaders.Cookie,Accept:'text/html'}});assert.equal(getConsent.status,200);const html=await getConsent.text();assert.match(html,/id="delegate-cloud" type="checkbox"/);assert.doesNotMatch(html,/id="delegate-cloud"[^>]*checked/);
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 for(const width of [320,390,1280]){const page=await browser.newPage({viewport:{width,height:900}});let posts=0;await page.route('**/*',r=>{if(r.request().method()==='POST'){posts++;return r.abort()}return r.fulfill({contentType:'text/html; charset=utf-8',body:html})});await page.goto(authorize);assert.equal(await page.locator('#delegate-cloud').isChecked(),false);assert.equal(await page.getByText(/90 days from today/).count(),1);assert.equal(posts,0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.close()}await browser.close();browser=null;
 const prepare=async(redirect_uri,delegated=false,revision=state.body.accessRevision)=>{const reg=await post('/api/ai-ops/oauth/register',{redirect_uris:[redirect_uri]});assert.equal(reg.status,201);const verifier='v'.repeat(64);return {verifier,args:{client_id:reg.body.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'fixture',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',...(delegated||redirect_uri===cloud?{delegate_cloud:delegated,expected_revision:revision}:{})}}};
 const authorizeCode=async q=>{const r=await post('/api/ai-ops/oauth/authorize',q.args,ownerHeaders);assert.equal(r.status,200,JSON.stringify(r.body));return new URL(r.body.redirect).searchParams.get('code')};
 const exchange=async params=>{const r=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params).toString()});return {status:r.status,body:await r.json()}};
 const redeem=(q,code,verifier=q.verifier)=>exchange({grant_type:'authorization_code',client_id:q.args.client_id,redirect_uri:q.args.redirect_uri,resource,code,code_verifier:verifier});
 const refresh=(q,t)=>exchange({grant_type:'refresh_token',client_id:q.args.client_id,resource,refresh_token:t.refresh_token});
 const rpc=(t,method,params)=>post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method,params},{Authorization:'Bearer '+t.access_token});
 const list=async t=>{const r=await rpc(t,'tools/list');return r.status===200?r.body.result.tools.map(x=>x.name):r.status};
 const legacy=await prepare(cloud),legacyToken=await redeem(legacy,await authorizeCode(legacy));assert.equal(legacyToken.status,200);assert.equal(legacyToken.body.grant_expires_at,Date.parse('2027-01-29T21:00:00Z'));
 const native=await prepare(nativeRedirect),nativeToken=await redeem(native,await authorizeCode(native));assert.equal(nativeToken.status,200);assert.equal(nativeToken.body.grant_expires_at,undefined);
 const stale=await prepare(cloud,true,'bad-revision');assert.equal((await post('/api/ai-ops/oauth/authorize',stale.args,ownerHeaders)).status,400);
 const cross=await prepare(nativeRedirect,true);assert.equal((await post('/api/ai-ops/oauth/authorize',cross.args,ownerHeaders)).status,400);
 const selected=await prepare(cloud,true),before=Date.now(),pendingCode=await authorizeCode(selected);assert.ok(Array.isArray(await list(legacyToken.body)));assert.equal((await op('state')).body.cloudDelegation,null);
 assert.equal((await redeem(selected,pendingCode,'x'.repeat(64))).status,400);
 const dated=await redeem(selected,pendingCode);assert.equal(dated.status,200);const after=Date.now();assert.ok(dated.body.grant_expires_at>=before+90*86400000&&dated.body.grant_expires_at<=after+90*86400000);assert.ok(dated.body.expires_in<=3600&&dated.body.refresh_expires_in<=30*86400);
 assert.equal(await list(legacyToken.body),401);const cloudTools=await list(dated.body);assert.ok(cloudTools.includes('list_work'));assert.ok(!cloudTools.includes('create_work')&&!cloudTools.includes('outreach_send_approved')&&!cloudTools.some(x=>x.startsWith('finance_ledger')));assert.ok(Array.isArray(await list(nativeToken.body)));
 const direct=await post('/admin/ai-ops/action',{action:'cloud_delegate_revoke',confirm:true},{Authorization:'Bearer '+dated.body.access_token});assert.equal(direct.status,401);
 const rotated=await refresh(selected,dated.body);assert.equal(rotated.status,200);assert.equal(rotated.body.grant_expires_at,dated.body.grant_expires_at);assert.notEqual(rotated.body.refresh_token,dated.body.refresh_token);assert.equal((await refresh(selected,dated.body)).status,400);
 const nextPending=await prepare(cloud,true),nextCode=await authorizeCode(nextPending);
 const active=await op('state');assert.equal(active.body.cloudDelegation.active,true);assert.equal((await op('cloud_delegate_revoke',{confirm:true,expectedRevision:active.body.accessRevision,expectedDelegationId:active.body.cloudDelegation.id})).status,200);
 assert.equal(await list(rotated.body),401);assert.equal((await refresh(selected,rotated.body)).status,400);assert.equal((await redeem(nextPending,nextCode)).status,400);assert.ok(Array.isArray(await list(nativeToken.body)));assert.equal((await op('state')).body.cloudDelegation.revoked,true);assert.equal(sends,0);
 console.log('PASS actual Control Room V2 owner OAuth, anonymous denial, unchecked explicit consent at 3 widths, legacy cutoff, fixed dated grant, PKCE pending/rotation, native unchanged, no self-grant/finance/outreach, Cloud revoke blocks access/refresh/pending, zero sends');
}finally{await browser?.close();await mf.dispose()}
