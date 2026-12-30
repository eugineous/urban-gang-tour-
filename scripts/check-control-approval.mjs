import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {unzipSync} from 'fflate';
import jsQR from 'jsqr';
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
 assert.equal(page.headers.get('Cache-Control'),'private, no-store, no-transform');
 assert.equal(page.headers.get('Cloudflare-CDN-Cache-Control'),'no-store');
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
 const pairing=await (await post('pair',{},cookie)).json();
 assert.match(pairing.setup,/^[A-Z2-7]{32}$/);
 let enrol=false,timeout=300000;
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 if(root){
  const url=origin+'/admin/photo-tools';
  assert.equal((await mf.dispatchFetch(url,{redirect:'manual'})).status,302);
  assert.equal((await mf.dispatchFetch(url,{method:'POST',headers:{cookie}})).status,405);
  const photos=await mf.dispatchFetch(url,{headers:{cookie}});
  assert.equal(photos.status,200);
  assert.match(photos.headers.get('Content-Security-Policy'),/connect-src 'none'/);
  const content=await photos.text();
  const client=await (await mf.dispatchFetch(origin+'/api/control-approval/refresh.js',{headers:{cookie}})).text();
  const desk=await browser.newPage({viewport:{width:320,height:740}});
  desk.setDefaultTimeout(12000);
  const outgoing=[],errors=[];
  desk.on('pageerror',err=>errors.push(err.message));
  await desk.route('**/*',route=>{
   const path=route.request().url();
   if(path===origin+'/admin?tab=Gallery')return route.fulfill({contentType:'text/html',body:'<div class="cr-media-desk"></div>'});
   if(path===url)return route.fulfill({headers:Object.fromEntries(photos.headers),body:content});
   outgoing.push(path);return route.abort();
  });
  await desk.goto(origin+'/admin?tab=Gallery');
  await desk.addScriptTag({content:client});
  await desk.getByText(/Image metadata cleaner/).click();
  const sample=await sharp({create:{width:32,height:24,channels:3,background:'#bb005c'}}).withExif({IFD0:{Artist:'Test'}}).jpeg().toBuffer();
  const batch=Array.from({length:50},(_,i)=>({name:i+'.jpg',mimeType:'image/jpeg',buffer:sample}));
  await desk.locator('input[type=file]').setInputFiles(batch);
  await desk.getByText('50 ready · 0 skipped').waitFor();
  assert.equal(await desk.evaluate(()=>document.documentElement.scrollWidth),320);
  await desk.getByText('Prepare ZIP').click();
  const pendingZip=desk.waitForEvent('download');
  await desk.getByText('Download ZIP').click();
  const files=Object.values(unzipSync(readFileSync(await (await pendingZip).path())));
  assert.equal(files.length,50);
  for(const file of files)assert.equal((await sharp(file).metadata()).exif,undefined);
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
  await desk.close();
  console.log('Private photo page passed approval, local processing and ZIP checks.');
 }
 const tab=await browser.newPage({viewport:{width:320,height:680}});
 tab.setDefaultTimeout(5000);
 await tab.context().grantPermissions(['clipboard-read','clipboard-write']);
 await tab.route('**/*',async route=>{
  const url=route.request().url();
  if(url===origin+'/admin')return route.fulfill({headers:Object.fromEntries(page.headers),body:html});
  if(url==='https://accounts.google.com/gsi/client')return route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(o){this.o=o},renderButton(el){el.innerHTML="<button>Google</button>";el.onclick=()=>this.o.callback({credential:"fixture"})}}}}'});
  if(url.endsWith('/begin'))return route.fulfill({json:{reference:'test',paired:!enrol,canPair:enrol,mail:true,now:Date.now(),expires:Date.now()+timeout}});
  if(url.endsWith('/verify'))return route.fulfill({json:{ok:true,canPair:enrol}});
  if(url.endsWith('/pair'))return route.fulfill({json:pairing});
  if(url.endsWith('/confirm'))return route.fulfill({json:{ok:true}});
  return route.abort();
 });
 await tab.goto(origin+'/admin');
 const begin=()=>tab.locator('#google button').click();
 await begin();
 await tab.getByText('Use Google Authenticator').click({timeout:4000});
 assert.equal(await tab.getByLabel('6-digit Authenticator code').count(),1);
 assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth),320);
 await tab.locator('#switch').click();
 await tab.evaluate(()=>navigator.clipboard.writeText('1234 5678'));
 await tab.locator('#paste').click();
 await tab.waitForFunction(()=>document.getElementById('code').value==='12345678');
 await tab.locator('#copy').click();
 await tab.getByText('Copied ✓').waitFor();
 assert.equal(await tab.evaluate(()=>navigator.clipboard.readText()),'12345678');
 await tab.locator('#verify button[type=submit], #verify button:not([type])').click();
 await tab.getByText('Access approved').waitFor();
 await tab.locator('#google button').waitFor();
 enrol=true;
 await begin();
 await tab.locator('#enrol').check();
 await tab.locator('#code').fill('11111111');
 await tab.locator('#verify button:not([type])').click();
 await tab.locator('#qr').waitFor();
 const [width,bits]=await tab.evaluate(()=>{
  const c=document.getElementById('qr');
  return [c.width,Array.from(c.getContext('2d').getImageData(0,0,c.width,c.width).data)];
 });
 const decoded=jsQR(new Uint8ClampedArray(bits),width,width);
 assert.ok(decoded?.data.startsWith('otpauth://totp/'));
 assert.ok(new URL(decoded.data).searchParams.get('secret')===pairing.setup);
 await tab.locator('#proof').fill('123456');
 await tab.getByText('Confirm pairing').click();
 await tab.getByText('Authenticator paired').waitFor();
 await tab.locator('#google button').waitFor();
 timeout=1000;
 await begin();
 await tab.locator('#code').fill('31415926');
 await tab.getByText('Request closed').waitFor();
 assert.equal(await tab.locator('#code').inputValue(),'');
 assert.equal(await tab.locator('#secret').textContent(),'');
 console.log('Local Worker approval passed, including six concurrent submissions and mobile sign-in.');
}finally{await browser?.close();await mf.dispose()}
