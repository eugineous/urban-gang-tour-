import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {unseal} from '../control-approval.mjs';
const origin='https://urbangangtour.co.ke',owner='fixture@gmail.com',secret='mock-secret';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {protectControlRoom,withApprovals} from './control-room.mjs';
 import {SharedRateLimiter as Base} from './shared-rate-limit.mjs';
 export const SharedRateLimiter=withApprovals(Base);
 export default protectControlRoom({fetch:async req=>{const u=new URL(req.url);if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@gmail.com'});if(u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='today')return Response.json({error:'quota fixture'},{status:402});if(u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='worklist')return Response.json({items:[{count:1}],sources:[{state:'ready'},{state:'unavailable'}]});if(u.pathname==='/admin'&&u.searchParams.get('tab')==='Orders')return new Response('<!doctype html><html><head><title>Orders fixture</title></head><body><div class=cr-shell><main>Order form preserved</main></div></body></html>',{headers:{'Content-Type':'text/html','Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'"}});return new Response(req.headers.get('cookie')?.includes('ugt_admin=')?'approved':'anonymous')}});
 `},bundle:true,platform:'node',format:'esm',write:false});
let code;
const mf=new Miniflare(convertV4MiniflareOptions({name:'owner-session-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{CONTROL_ROOM_APPROVER:owner,GOOGLE_OAUTH_CLIENT_ID:'fixture',SESSION_SECRET:secret,ADMIN_ACCESS_CODE:'fake-test-code',RESEND_API_KEY:'mock'},modules:[{type:'ESModule',path:'entry.mjs',contents:built.outputFiles[0].text}],outboundService:async req=>{
 if(req.url.startsWith('https://oauth2.googleapis.com/tokeninfo'))return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,exp:Math.floor(Date.now()/1000)+600,email:owner});
 if(req.url==='https://api.resend.com/emails'){code=(await req.json()).text.match(/code: (\d+)/)[1];return Response.json({id:'fixture'})}
 return new Response(null,{status:403});
}}));
const post=(path,data,cookie='')=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',cookie},body:JSON.stringify(data)});
try{
 const begin=await post('/api/control-approval/begin',{credential:'x'.repeat(32)});assert.equal(begin.status,200);
 const verified=await post('/api/control-approval/verify',{method:'mail',code},begin.headers.get('set-cookie').split(';')[0]);assert.equal(verified.status,200);
 const header=verified.headers.get('set-cookie');assert.match(header,/Max-Age=86400/);
 const cookie=header.split(';')[0];const envelope=unseal(secret,cookie.slice(cookie.indexOf('=')+1));assert.equal(envelope.version,2);assert.equal(envelope.token,undefined);
 const reopened=await mf.dispatchFetch(origin+'/admin',{headers:{cookie,Accept:'text/html'}});assert.match(await reopened.text(),/Operations overview/);
 const legacy=await mf.dispatchFetch(origin+'/admin?tab=Dashboard&legacy=1',{headers:{cookie,Accept:'text/html'}});assert.equal(await legacy.text(),'approved');
 const workspace=await mf.dispatchFetch(origin+'/api/control-room/workspace/status',{method:'POST',headers:{cookie,Origin:origin,'X-UGT-Workspace':'1','Content-Type':'application/json'},body:'{}'});assert.equal(workspace.status,200);const ws=await workspace.json();assert.equal(ws.today.state,'quota');assert.equal(ws.worklist.state,'partial');assert.equal(ws.worklist.count,1);
 const anonymousWorkspace=await mf.dispatchFetch(origin+'/api/control-room/workspace/status',{method:'POST',headers:{Origin:origin,'X-UGT-Workspace':'1','Content-Type':'application/json'},body:'{}'});assert.equal(anonymousWorkspace.status,401);
 const orders=await mf.dispatchFetch(origin+'/admin?tab=Orders',{headers:{cookie,Accept:'text/html'}});const orderHTML=await orders.text();assert.match(orderHTML,/data-ugt-workspace-shell/);assert.match(orderHTML,/Order form preserved/);
 const mail=await mf.dispatchFetch(origin+'/admin/mail',{headers:{cookie}});assert.equal(mail.status,200);assert.match(await mail.text(),/data-ugt-workspace-shell/);
 const ops=await mf.dispatchFetch(origin+'/admin/ai-ops',{headers:{cookie}});assert.equal(ops.status,200);assert.match(await ops.text(),/data-ugt-workspace-shell/);
 const social=await mf.dispatchFetch(origin+'/admin/social',{headers:{cookie}});assert.equal(social.status,200);assert.match(await social.text(),/data-ugt-workspace-shell/);
 const tube=await mf.dispatchFetch(origin+'/admin/youtube',{headers:{cookie}});assert.equal(tube.status,200);assert.match(await tube.text(),/data-ugt-workspace-shell/);
 const docs=await mf.dispatchFetch(origin+'/admin/document-vault',{headers:{cookie}});assert.equal(docs.status,200);assert.match(await docs.text(),/data-ugt-workspace-shell/);
 const anonDocs=await mf.dispatchFetch(origin+'/admin/document-vault/list',{redirect:'manual'});assert([401,303].includes(anonDocs.status));
 const fin=await mf.dispatchFetch(origin+'/admin/finance-ledger',{headers:{cookie}});assert.equal(fin.status,200);assert.match(await fin.text(),/data-ugt-workspace-shell/);
 const finPost=(data,c=cookie)=>mf.dispatchFetch(origin+'/admin/finance-ledger/action',{method:'POST',headers:{cookie:c,Origin:origin,'X-UGT-Finance':'1','Content-Type':'application/json'},body:JSON.stringify(data)});
 const finRead=await finPost({action:'state'});assert.equal(finRead.status,200);assert.equal((await finRead.json()).totals.cashInMinor,0);
 const row={id:'fixture-cash-1',date:'2026-11-05',event:'Fixture',amountMinor:12345,kind:'cash-in',status:'confirmed',source:'Test only',description:'Fixture receipt'};
 const previewResponse=await finPost({action:'preview',records:[row]});assert.equal(previewResponse.status,200);const preview=await previewResponse.json();assert.equal(preview.added,1);
 const finImport=await finPost({action:'import',records:[row],digest:preview.digest,expectedRevision:preview.revision});assert.equal(finImport.status,200);assert.equal((await finImport.json()).saved,true);
 const finAfter=await finPost({action:'state'});assert.equal((await finAfter.json()).totals.cashInMinor,12345);assert([401,303,403].includes((await finPost({action:'state'},'')).status));
 const ticketDesk=await mf.dispatchFetch(origin+'/admin/ticketing',{headers:{cookie}});assert.equal(ticketDesk.status,200);assert.match(await ticketDesk.text(),/data-ugt-workspace-shell/);
 const ticketSnapshot=await mf.dispatchFetch(origin+'/admin/ticketing/snapshot',{method:'POST',headers:{cookie,Origin:origin,'X-UGT-Ticketing':'1','Content-Type':'application/json'},body:'{}'});assert.equal(ticketSnapshot.status,200);const ticketState=await ticketSnapshot.json();assert.equal(ticketState.catalogue.state,'unavailable');
 const merchant=await mf.dispatchFetch(origin+'/admin/paystack-report',{headers:{cookie}});assert.equal(merchant.status,200);assert.match(await merchant.text(),/data-ugt-workspace-shell/);
 const merchantSummary=await mf.dispatchFetch(origin+'/admin/finance/paystack-summary?year=2026',{method:'POST',headers:{cookie,Origin:origin,'X-UGT-Paystack-Summary':'1'}});assert.equal(merchantSummary.status,200);const merchantState=await merchantSummary.json();assert(!merchantState.error?.match(/HTTP/));
 const activity=await mf.dispatchFetch(origin+'/api/control-approval/activity',{method:'POST',headers:{cookie,Origin:origin,'X-UGT-Activity':'1'}});assert.equal(activity.status,200);
 const cross=await mf.dispatchFetch(origin+'/api/control-approval/activity',{method:'POST',headers:{cookie,Origin:'https://evil.example','X-UGT-Activity':'1'}});assert.equal(cross.status,403);
 const logout=await mf.dispatchFetch(origin+'/api/admin/login',{method:'DELETE',headers:{cookie,Origin:origin}});assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
 const after=await mf.dispatchFetch(origin+'/admin/mail',{headers:{cookie},redirect:'manual'});assert.equal(after.status,303);
 console.log('Pass: actual mocked 2FA, 24h persistent owner cookie, reopen/mail/AI Operations, trusted activity, logout and replay rejection.');
}finally{await mf.dispose()}
