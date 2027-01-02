import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const origin='https://urbangangtour.co.ke',owner='fixture@example.invalid',from='admin@urbangangtour.co.ke',account='b'.repeat(64),secret='mock-only';
const b=await build({stdin:{resolveDir:process.cwd(),contents:`
import {handleOps} from './ai-ops/gateway.mjs';
import {opsAction} from './ai-ops/service.mjs';
import {mailAction,mailAlarm} from './mail/service.mjs';
import {mac,seal} from './control-approval.mjs';
const owner='fixture@example.invalid',from='admin@urbangangtour.co.ke',id='b'.repeat(64),origin='https://urbangangtour.co.ke';
export class MailFixture{constructor(ctx,env){this.s=ctx.storage;this.e=env}async alarm(){await mailAlarm(this.s)}async fetch(r){if(!await this.s.get('box:'+id))await this.s.put('box:'+id,{until:0,box:seal(mac(this.e.SESSION_SECRET,'mail-v1:'+owner),{id,provider:'zoho',email:from,addresses:[from],accountId:'123',access:'mock-token',refresh:'mock-refresh',expires:Date.now()+600000})});const p=await r.json();try{const v=await mailAction(this.s,this.e,p);console.log('fixture mail',p.action,v.job?.entries?.map(e=>[e.status,e.error])||'ok');return Response.json(v)}catch(e){console.log('fixture mail declined',p.action,e.message);return Response.json({error:e.message},{status:400})}}}
export class OpsFixture{constructor(ctx,env){this.s=ctx.storage;this.e=env}async fetch(r){try{return Response.json(await opsAction(this.s,this.e,await r.json(),p=>this.e.MAIL.get(this.e.MAIL.idFromName('mail')).fetch('https://mail.internal/action',{method:'POST',body:JSON.stringify(p)}),async()=>Response.json({accounts:[]})))}catch(e){return Response.json({error:e.message},{status:400})}}}
export default {fetch(r,e,c){const current=r.headers.get('Cookie')==='fixture=owner'?{id:'fixture-id',email:owner,token:'fixture-only-token'}:null;const live={fetch:async()=>Response.json({ok:true,scope:'super_admin',email:owner})};return handleOps(r,current,live,e,c)}};
`},bundle:true,platform:'node',format:'esm',write:false});
let sends=0;
const mf=new Miniflare(convertV4MiniflareOptions({name:'outreach-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'OpsFixture',useSQLite:true},MAIL:{className:'MailFixture',useSQLite:true}},bindings:{SESSION_SECRET:secret,CONTROL_ROOM_APPROVER:owner,ZOHO_CLIENT_ID:'fixture',ZOHO_CLIENT_SECRET:'fixture'},modules:[{type:'ESModule',path:'entry.mjs',contents:b.outputFiles[0].text}],outboundService:async request=>{const u=new URL(request.url);console.log('mock provider',u.hostname,u.pathname,request.method);assert.match(u.hostname,/^mail\.zoho\./);if(u.pathname.endsWith('/messages/search'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/folders'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/messages')&&request.method==='POST'){const p=await request.json();assert.equal(p.fromAddress,from);assert.equal(p.toAddress,'recipient@fixture.example');sends++;return Response.json({status:{code:200},data:{messageId:'1709876190693100009'}})}return new Response(null,{status:403})}}));
const post=async(path,data,headers={})=>{const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});return {status:r.status,body:await r.json().catch(()=>({}))}};
const ownerHeaders={Origin:origin,Cookie:'fixture=owner','X-UGT-AI-Ops':'1'};
const op=(action,p={})=>post('/admin/ai-ops/action',{action,...p},ownerHeaders);
try {
 assert.notEqual((await post('/admin/ai-ops/action',{action:'outreach_grant'},{})).status,200);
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
 assert.ok((await tools()).includes('outreach_prepare_batch'));
 const prepared=await rpc('tools/call',{name:'outreach_prepare_batch',arguments:{mailbox_id:account,rows_json:JSON.stringify([{id,kind:'company',organization:'Fixture Organization',source:'https://fixture.example/contacts'}])}});assert.equal(prepared.body.result.isError,false,JSON.stringify(prepared.body));const proposal=JSON.parse(prepared.body.result.content[0].text);assert.equal(proposal.status,'pending-owner-review');assert.equal(sends,0);assert.ok(!(await tools()).includes('outreach_send_approved'));
 const anonymous=await post('/admin/ai-ops/action',{action:'outreach_proposal_review',proposal_id:proposal.id});assert.notEqual(anonymous.status,200);const page=await mf.dispatchFetch(proposal.approval_url,{headers:{Cookie:'fixture=owner'}});assert.equal(page.status,200);assert.match(await page.text(),/Exact outreach batch/);
 const review=await op('outreach_proposal_review',{proposal_id:proposal.id});assert.equal(review.status,200,JSON.stringify(review.body));assert.equal(review.body.rows[0].to,'recipient@fixture.example');
 const approved=await op('outreach_proposal_approve',{proposal_id:proposal.id,fingerprint:review.body.fingerprint,expectedRevision:review.body.expectedRevision,confirm:true});assert.equal(approved.status,200,JSON.stringify(approved.body));assert.equal(sends,0);
 assert.ok((await tools()).includes('outreach_send_approved'));
 const send=await rpc('tools/call',{name:'outreach_send_approved',arguments:{work_id:id,confirm:true}});assert.equal(send.body.result.isError,false,JSON.stringify(send.body));assert.equal(JSON.parse(send.body.result.content[0].text).status,'accepted');assert.equal(sends,1);
 const duplicate=await rpc('tools/call',{name:'outreach_send_approved',arguments:{work_id:id,confirm:true}});assert.equal(duplicate.body.result.isError,true);assert.equal(sends,1);
 assert.equal((await op('outreach_revoke')).status,200);assert.ok(!(await tools()).includes('outreach_send_approved'));
 console.log('PASS Workerd actual gateway OAuth, immutable proposal and separate owner approval, exact Zoho mock acceptance, duplicate deny, revoke hides tool, no real outbound');
}finally{await mf.dispose()}
