import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {unseal} from '../control-approval.mjs';
const origin='https://urbangangtour.co.ke',owner='fixture@gmail.com',secret='mock-secret';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {protectControlRoom,withApprovals} from './control-room.mjs';
 import {SharedRateLimiter as Base} from './shared-rate-limit.mjs';
 export const SharedRateLimiter=withApprovals(Base);
 export default protectControlRoom({fetch:async req=>new URL(req.url).pathname==='/api/admin/me'?Response.json({ok:true,scope:'super_admin',email:'fixture@gmail.com'}):new Response(req.headers.get('cookie')?.includes('ugt_admin=')?'approved':'anonymous')});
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
 const reopened=await mf.dispatchFetch(origin+'/admin',{headers:{cookie,Accept:'text/html'}});assert.equal(await reopened.text(),'approved');
 const mail=await mf.dispatchFetch(origin+'/admin/mail',{headers:{cookie}});assert.equal(mail.status,200);
 const ops=await mf.dispatchFetch(origin+'/admin/ai-ops',{headers:{cookie}});assert.equal(ops.status,200);
 const activity=await mf.dispatchFetch(origin+'/api/control-approval/activity',{method:'POST',headers:{cookie,Origin:origin,'X-UGT-Activity':'1'}});assert.equal(activity.status,200);
 const cross=await mf.dispatchFetch(origin+'/api/control-approval/activity',{method:'POST',headers:{cookie,Origin:'https://evil.example','X-UGT-Activity':'1'}});assert.equal(cross.status,403);
 const logout=await mf.dispatchFetch(origin+'/api/admin/login',{method:'DELETE',headers:{cookie,Origin:origin}});assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
 const after=await mf.dispatchFetch(origin+'/admin/mail',{headers:{cookie},redirect:'manual'});assert.equal(after.status,303);
 console.log('Pass: actual mocked 2FA, 24h persistent owner cookie, reopen/mail/AI Operations, trusted activity, logout and replay rejection.');
}finally{await mf.dispose()}
