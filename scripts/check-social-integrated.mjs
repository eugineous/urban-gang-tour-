// Real Control Room wrapper + owner approval + Durable Object routing, all on
// a disposable local Worker. Never reaches Meta, Gmail or a real owner.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const origin='https://urbangangtour.co.ke',owner='fixture@gmail.com';
const code=await build({stdin:{contents:`
import {protectControlRoom,withApprovals} from './control-room.mjs';
import {SharedRateLimiter as Base} from './shared-rate-limit.mjs';
const worker={fetch(req){const u=new URL(req.url);if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@gmail.com'});return new Response('fixture upstream',{status:404})}};
export const SharedRateLimiter=withApprovals(Base);
export default protectControlRoom(worker);
`,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,format:'esm',platform:'node',external:['node:*'],define:{TOUR_LETTER_FILES:'{}',TOUR_PHOTO_BUNDLE:'null'}});
let otp;
const mf=new Miniflare(convertV4MiniflareOptions({name:'social-integration',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{CONTROL_ROOM_APPROVER:owner,GOOGLE_OAUTH_CLIENT_ID:'fixture',GOOGLE_OAUTH_CLIENT_SECRET:'fixture',SESSION_SECRET:'local-only-fixture',ADMIN_ACCESS_CODE:'fixture-only',RESEND_API_KEY:'fixture'},modules:[{type:'ESModule',path:'worker.js',contents:code.outputFiles[0].text}],outboundService:async req=>{
 const url=new URL(req.url);
 if(url.pathname==='/tokeninfo')return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,exp:Math.floor(Date.now()/1000)+600,email:owner});
 if(url.hostname==='api.resend.com'){const body=await req.json();otp=body.text.match(/code: (\d+)/)?.[1];return Response.json({id:'fixture'});}
 return new Response('',{status:403});}}));
const request=(p,opts={})=>mf.dispatchFetch(origin+p,{redirect:'manual',...opts});
const post=(p,data,headers={})=>request(p,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body:JSON.stringify(data)});
try{
 assert.equal((await request('/admin/whatsapp')).status,303);
 assert.equal((await post('/admin/whatsapp/action',{action:'state'},{'X-Tour-WhatsApp':'1'})).status,401);
 assert.equal((await request('/api/social/webhook/whatsapp')).status,503);
 const begin=await post('/api/control-approval/begin',{credential:'x'.repeat(32)});
 assert.equal(begin.status,200);
 assert.ok(otp);
 const verify=await post('/api/control-approval/verify',{method:'mail',code:otp},{cookie:begin.headers.get('set-cookie').split(';')[0]});
 const cookie=verify.headers.get('set-cookie').split(';')[0];
 let page=await request('/admin/whatsapp',{headers:{cookie}});
 assert.equal(page.status,200);assert.match(await page.text(),/WhatsApp Business/);
 assert.equal((await post('/admin/whatsapp/action',{action:'state'},{cookie})).status,403);
 const state=await post('/admin/whatsapp/action',{action:'state'},{cookie,'X-Tour-WhatsApp':'1'});
 assert.equal(state.status,200);assert.equal((await state.json()).account,null);
 page=await request('/admin/social',{headers:{cookie}});
 assert.equal(page.status,200);assert.match(await page.text(),/Social Operator/);
 let nav=await request('/api/control-approval/refresh.js',{headers:{cookie}});assert.equal(nav.status,200);const js=await nav.text();assert.match(js,/whatsappShortcut/);assert.match(js,/socialShortcut/);assert.match(js,/mailShortcut/);
 console.log('PASS actual Control Room auth, CSRF, separate WhatsApp DO, unconfigured public receiver, and navigation. No real provider or message.');
}finally{await mf.dispose()}
