import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin='https://urbangangtour.co.ke';
const fixture=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {protectControlRoom,withApprovals} from './control-room.mjs';
 import {SharedRateLimiter as Base} from './shared-rate-limit.mjs';
 export const SharedRateLimiter=withApprovals(Base);
 export default protectControlRoom({fetch:async r=>new Response(r.headers.get('cookie')?.includes('ugt_admin=')?'approved':'anonymous')});
`},bundle:true,platform:'node',format:'esm',write:false});
import {readFileSync,readdirSync} from 'node:fs';
const root=process.argv[2];
const modules=root?['worker.js',...readdirSync(root,{recursive:true}).filter(name=>name!=='worker.js'&&name.endsWith('.mjs'))]
 .map(path=>({type:'ESModule',path,contents:readFileSync(root+'/'+path,'utf8')}))
 :[{type:'ESModule',path:'entry.mjs',contents:fixture.outputFiles[0].text}];
let code;
const mf=new Miniflare(convertV4MiniflareOptions({name:'test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},
 bindings:{CONTROL_ROOM_APPROVER:'fixture@gmail.com',GOOGLE_OAUTH_CLIENT_ID:'fixture',SESSION_SECRET:'local-only',ADMIN_ACCESS_CODE:'fixture-only',RESEND_API_KEY:'mock'},
 modules,
 outboundService:async req=>{
  if(req.url.startsWith('https://oauth2.googleapis.com/tokeninfo'))return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,exp:Math.floor(Date.now()/1000)+600,email:'fixture@gmail.com'});
  if(req.url==='https://api.resend.com/emails'){
   code=(await req.json()).text.match(/code: (\d+)/)[1];return Response.json({id:'fixture'});
  }
  return new Response('',{status:403});
 }}));
let browser;
try{
 const page=await mf.dispatchFetch(origin+'/admin');
 const html=await page.text();
 assert.ok(html.includes('Control Room'));
 const post=(action,data,cookie='')=>mf.dispatchFetch(origin+'/api/control-approval/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',cookie},body:JSON.stringify(data)});
 const start=await post('begin',{credential:'x'.repeat(32)});
 assert.equal(start.status,200,await start.text());
 const pending=start.headers.get('set-cookie').split(';')[0];
 assert.match(code,/^[0-9]{8}$/);
 const results=await Promise.all(Array.from({length:6},()=>post('verify',{method:'mail',code},pending)));
 assert.equal(results.filter(r=>r.ok).length,1);
 const cookie=results.find(r=>r.ok).headers.get('set-cookie').split(';')[0];
 if(root){
  const me=await mf.dispatchFetch(origin+'/api/admin/me',{headers:{cookie}});
  assert.equal(me.status,200);
  assert.equal((await me.json()).scope,'super_admin');
 }else assert.equal(await (await mf.dispatchFetch(origin+'/admin',{headers:{cookie}})).text(),'approved');
 assert.match((await (await post('pair',{},cookie)).json()).setup,/^[A-Z2-7]{32}$/);
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const tab=await browser.newPage({viewport:{width:320,height:680}});
 await tab.route('**/*',async route=>{
  const url=route.request().url();
  if(url===origin+'/admin')return route.fulfill({headers:Object.fromEntries(page.headers),body:html});
  if(url==='https://accounts.google.com/gsi/client')return route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(o){this.o=o},renderButton(el){el.innerHTML="<button>Google</button>";el.onclick=()=>this.o.callback({credential:"fixture"})}}}}'});
  if(url.endsWith('/begin'))return route.fulfill({json:{reference:'test',paired:true,mail:true}});
  return route.abort();
 });
 await tab.goto(origin+'/admin');
 await tab.getByText('Google',{exact:true}).click({timeout:4000});
 await tab.getByText('Use Google Authenticator').click({timeout:4000});
 assert.equal(await tab.getByLabel('6-digit Authenticator code').count(),1);
 assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth),320);
 console.log('Local Worker approval passed, including six concurrent submissions and mobile sign-in.');
}finally{await browser?.close();await mf.dispose()}
