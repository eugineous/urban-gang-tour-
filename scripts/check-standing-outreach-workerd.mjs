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
const mf=new Miniflare(convertV4MiniflareOptions({name:'outreach-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'OpsFixture',useSQLite:true},MAIL:{className:'MailFixture',useSQLite:true}},bindings:{SESSION_SECRET:secret,CONTROL_ROOM_APPROVER:owner,ZOHO_CLIENT_ID:'fixture',ZOHO_CLIENT_SECRET:'fixture'},modules:[{type:'ESModule',path:'entry.mjs',contents:b.outputFiles[0].text}],outboundService:async request=>{const u=new URL(request.url);console.log('mock provider',u.hostname,u.pathname,request.method);if(u.hostname==='cloudflare-dns.com')return Response.json({Status:0,Answer:u.searchParams.get('type')==='A'?[{type:1,data:'93.184.216.34'}]:[]},{headers:{'Content-Type':'application/dns-json'}});if(u.hostname==='fixture.example.org')return new Response(u.pathname.includes('contact')?'<a href="mailto:info@fixture.example.org">Official contact</a>':'<h1>Fixture Organization</h1><p>Foundation partnerships supporting youth digital skills and mentoring.</p>',{headers:{'Content-Type':'text/html'}});assert.match(u.hostname,/^mail\.zoho\./);if(u.pathname.endsWith('/messages/search'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/folders'))return Response.json({status:{code:200},data:[]});if(u.pathname.endsWith('/messages')&&request.method==='POST'){const p=await request.json();assert.equal(p.fromAddress,from);assert.equal(p.toAddress,'info@fixture.example.org');assert.match(p.subject,/Fixture Organization/);sends++;return Response.json({status:{code:200},data:{messageId:'1709876190693100009'}})}return new Response(null,{status:403})}}));
const post=async(path,data,headers={})=>{const r=await mf.dispatchFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});return {status:r.status,body:await r.json().catch(()=>({}))}};
const ownerHeaders={Origin:origin,Cookie:'fixture=owner','X-UGT-AI-Ops':'1'};
const op=(action,p={})=>post('/admin/ai-ops/action',{action,...p},ownerHeaders);
try {
 assert.notEqual((await post('/admin/ai-ops/action',{action:'outreach_standing_revoke'},{})).status,200);
 assert.equal((await op('activate',{mailboxes:[{id:account,from,canRead:true}]})).status,200);
 const resource=origin+'/api/ai-ops/mcp',redirect_uri='https://ugt-cloud-operations.euginemicah.chatgpt.site/connect/ugt/callback',verifier='v'.repeat(64);
 const reg=await post('/api/ai-ops/oauth/register',{redirect_uris:[redirect_uri]});assert.equal(reg.status,201);
 const authArgs={client_id:reg.body.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'fixture',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'};
 const authorize=async extra=>{const grant=await post('/api/ai-ops/oauth/authorize',{...authArgs,...extra},ownerHeaders);assert.equal(grant.status,200,JSON.stringify(grant.body));const code=new URL(grant.body.redirect).searchParams.get('code');const r=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:authArgs.client_id,redirect_uri,resource,code,code_verifier:verifier}).toString()});assert.equal(r.status,200);return (await r.json()).access_token;};
 let token=await authorize({});
 const rpc=(method,params)=>post('/api/ai-ops/mcp',{jsonrpc:'2.0',id:1,method,params},{Authorization:'Bearer '+token});
 const tools=async()=>((await rpc('tools/list')).body.result.tools.map(x=>x.name));
 assert.ok(!(await tools()).includes('outreach_prepare_standing'));assert.equal(sends,0);
 const state=await op('state'),consent=await mf.dispatchFetch(origin+'/api/ai-ops/oauth/authorize?'+new URLSearchParams(authArgs),{headers:{Cookie:'fixture=owner'}});assert.match(await consent.text(),/id="delegate-outreach" type="checkbox"/);
 token=await authorize({delegate_cloud:true,delegate_outreach:true,expected_revision:state.body.accessRevision});
 assert.ok((await tools()).includes('outreach_prepare_standing'));assert.ok((await tools()).includes('outreach_send_standing'));assert.ok(!(await tools()).includes('outreach_send_approved'));
 const p={mailbox_id:account,kind:'company',organization:'Fixture Organization',recipient:'info@fixture.example.org',contact_url:'https://fixture.example.org/contact/',qualification_url:'https://fixture.example.org/about/'};
 const prepared=await rpc('tools/call',{name:'outreach_prepare_standing',arguments:p});assert.equal(prepared.body.result.isError,false,JSON.stringify(prepared.body));const item=JSON.parse(prepared.body.result.content[0].text);assert.equal(item.status,'pending');assert.equal(item.focus,'digital and media skills');assert.equal(sends,0);
 const send=await rpc('tools/call',{name:'outreach_send_standing',arguments:{work_id:item.id,confirm:true}});assert.equal(send.body.result.isError,false,JSON.stringify(send.body));assert.equal(JSON.parse(send.body.result.content[0].text).status,'accepted');assert.equal(sends,1);
 const duplicate=await rpc('tools/call',{name:'outreach_send_standing',arguments:{work_id:item.id,confirm:true}});assert.equal(duplicate.body.result.isError,true);assert.equal(sends,1);
 const after=await op('state');assert.equal(after.body.outreach,null);assert.ok(after.body.audit.some(a=>a.action==='Standing outreach accepted'&&a.id===item.id));assert.equal(after.body.work.find(w=>w.id===item.id).status,'accepted');
 assert.equal((await op('outreach_standing_revoke',{confirm:true,expectedRevision:after.body.accessRevision,expectedDelegationId:after.body.standingOutreach.delegationId})).status,200);assert.ok(!(await tools()).includes('outreach_send_standing'));assert.ok((await tools()).includes('queue_email'));
 console.log('PASS Workerd actual owner consent and standing scoped source verification, locked draft, mock accepted and audit, duplicate denial, independent revoke, no real outbound');
}finally{await mf.dispose()}
