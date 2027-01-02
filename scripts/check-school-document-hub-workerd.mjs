// Actual control room wrapper in isolated Workerd. All authority is synthetic;
// OAuth and mail responses are loopback callbacks, never external requests.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const origin='https://urbangangtour.co.ke',owner='fixture@example.invalid';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {protectControlRoom,withApprovals} from './control-room.mjs';
 import {SharedRateLimiter as Base} from './shared-rate-limit.mjs';
 export const SharedRateLimiter=withApprovals(Base);
 export default protectControlRoom({fetch:async()=>new Response('retained fixture',{headers:{'Content-Type':'text/plain'}})});
 `},bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'forbid-unused-postgres-in-hub-fixture',setup(b){b.onResolve({filter:/^pg$/},()=>({path:'pg',namespace:'no-db'}));b.onLoad({filter:/.*/,namespace:'no-db'},()=>({contents:'export class Pool { constructor(){ throw Error("unexpected PostgreSQL attempt in document hub fixture") } }',loader:'js'}));}}]});
let code='',requests=0;
const mf=new Miniflare(convertV4MiniflareOptions({name:'school-documents-hub',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{CONTROL_ROOM_APPROVER:owner,GOOGLE_OAUTH_CLIENT_ID:'fixture',SESSION_SECRET:'fixture-only-secret',ADMIN_ACCESS_CODE:'fixture-only-code',RESEND_API_KEY:'fixture-only'},modules:[{type:'ESModule',path:'entry.mjs',contents:built.outputFiles[0].text}],outboundService:async req=>{
 requests++;
 if(req.url.startsWith('https://oauth2.googleapis.com/tokeninfo'))return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,hd:'example.invalid',exp:Math.floor(Date.now()/1000)+600,email:owner});
 if(req.url==='https://api.resend.com/emails'){code=(await req.json()).text.match(/code: (\d+)/)[1];return Response.json({id:'fixture'})}
 throw Error('unexpected outbound fixture');
}}));
const get=(path,cookie='',method='GET')=>mf.dispatchFetch(origin+path,{method,redirect:'manual',headers:{cookie,Accept:'text/html'}});
const post=(path,data,cookie='')=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',cookie},body:JSON.stringify(data)});
try{
 const anon=await get('/admin/documents');assert.ok([401,303,302].includes(anon.status),anon.status);assert.ok(!(await anon.text()).includes('PREVIEW · Not issuing documents'));
 const begin=await post('/api/control-approval/begin',{credential:'x'.repeat(32)});assert.equal(begin.status,200,JSON.stringify(await begin.clone().json()));
 const verified=await post('/api/control-approval/verify',{method:'mail',code},begin.headers.get('set-cookie').split(';')[0]);assert.equal(verified.status,200);
 const cookie=verified.headers.get('set-cookie').split(';')[0];const before=requests;
 const hub=await get('/admin/documents',cookie);assert.equal(hub.status,200);
 assert.match(hub.headers.get('cache-control'),/no-store/);assert.match(hub.headers.get('x-robots-tag'),/noindex/);
 const html=await hub.text();assert.match(html,/data-ugt-workspace-shell/);assert.match(html,/PREVIEW · Not issuing documents/);assert.match(html,/id="documents-studio"/);assert.match(hub.headers.get('content-security-policy'),/script-src 'self' 'nonce-[^']+'/);assert.match(html,/Company Operations/);assert.ok(!html.includes('fixture-only-secret'));
 const head=await get('/admin/documents',cookie,'HEAD');assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal((await get('/admin/documents',cookie,'POST')).status,405);
 const vault=await get('/admin/document-vault',cookie);assert.equal(vault.status,200);assert.match(await vault.text(),/Document vault/);
 const legacy=await get('/admin?tab=Documents',cookie);assert.equal(legacy.status,200);assert.match(await legacy.text(),/retained fixture/);
 assert.equal(requests,before,'hub and existing document links must not use external provider');
 console.log('PASS actual Control Room owner V2, anonymous denial, workspace shell, HEAD, method refusal, vault and legacy retained, no outbound I/O');
}finally{await mf.dispose()}
