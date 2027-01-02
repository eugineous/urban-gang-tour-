import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {activityMarkup,activityCss,activityScript} from '../activity-timeline/ui.mjs';
const origin='https://urbangangtour.co.ke',owner='fixture@example.invalid',secret='fixture-only-secret';
const built=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {protectControlRoom,withApprovals} from './control-room.mjs';
 import {SharedRateLimiter as Base} from './shared-rate-limit.mjs';
 import {mac} from './control-approval.mjs';
 const owner='fixture@example.invalid',secret='fixture-only-secret',key=mac(secret,'social-v1:'+owner),now=Date.now();
 const accounts=[{id:mac(key,'facebook:566453709891462'),profile:'ugt',provider:'facebook',username:'UGT_FIXTURE',expires:now+600000},{id:mac(key,'facebook:732739453247112'),profile:'personal',provider:'facebook',username:'PERSONAL_FIXTURE',expires:now+600000},{id:mac(key,'facebook:943097435560756'),profile:'personal',provider:'facebook',username:'WAKILI_PRIVATE_SENTINEL',expires:now+600000},{id:'ig-ugt',profile:'ugt',provider:'instagram',username:'urban_newsgang',expires:now+600000},{id:'ig-personal',profile:'personal',provider:'instagram',username:'eugine.micah',expires:now+600000},{id:'spoof-fb',profile:'ugt',provider:'facebook',username:'UGT_FIXTURE',expires:now+600000}];
 export class SharedRateLimiter extends withApprovals(Base){async fetch(req){const host=new URL(req.url).hostname;if(host==='social.internal'||host==='ai-ops.internal'){const d=await req.json();if(d.action==='schedule-list')return Response.json({jobs:[]});if(d.action==='state'&&host==='social.internal')return Response.json({accounts,recent:accounts.map(a=>({account:a.id,at:now,status:'accepted',kind:'message',replyText:'PRIVATE_PAYLOAD_SENTINEL'})),notifications:[]});if(d.action==='state'&&host==='ai-ops.internal')return Response.json({work:[],audit:[]});throw Error('unexpected fixture action')}return super.fetch(req)}}
 export default protectControlRoom({fetch:async()=>new Response('retained fixture')});
 `},bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'forbid-unused-postgres',setup(b){b.onResolve({filter:/^pg$/},()=>({path:'pg',namespace:'no-db'}));b.onLoad({filter:/.*/,namespace:'no-db'},()=>({contents:'export class Pool { constructor(){ throw Error("unexpected PostgreSQL attempt") } }',loader:'js'}));}}]});
let code='',outbound=0;
const mf=new Miniflare(convertV4MiniflareOptions({name:'brand-monitor-fixture',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},bindings:{CONTROL_ROOM_APPROVER:owner,GOOGLE_OAUTH_CLIENT_ID:'fixture',SESSION_SECRET:secret,ADMIN_ACCESS_CODE:'fixture-only-code',RESEND_API_KEY:'fixture-only'},modules:[{type:'ESModule',path:'entry.mjs',contents:built.outputFiles[0].text}],outboundService:async req=>{outbound++;if(req.url.startsWith('https://oauth2.googleapis.com/tokeninfo'))return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,hd:'example.invalid',exp:Math.floor(Date.now()/1000)+600,email:owner});if(req.url==='https://api.resend.com/emails'){code=(await req.json()).text.match(/code: (\d+)/)[1];return Response.json({id:'fixture'})}throw Error('unexpected outbound fixture')}}));
const post=(path,data,cookie='',headers={})=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',cookie,...headers},body:JSON.stringify(data)});
const scope=(brand,cookie='',headers={'X-UGT-Workspace':'1'})=>post('/api/control-room/workspace/activity?workspace=social&brand='+brand,{},cookie,headers);
let browser;
try{
 assert.equal((await scope('ugt')).status,401);
 const begin=await post('/api/control-approval/begin',{credential:'x'.repeat(32)});assert.equal(begin.status,200);
 const verified=await post('/api/control-approval/verify',{method:'mail',code},begin.headers.get('set-cookie').split(';')[0]);assert.equal(verified.status,200);
 const cookie=verified.headers.get('set-cookie').split(';')[0],before=outbound;
 assert.equal((await scope('ugt',cookie,{})).status,403);assert.equal((await scope('wakili',cookie)).status,400);
 const payload={};for(const brand of ['ugt','personal']){const r=await scope(brand,cookie);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);const d=await r.json();assert.equal(d.brand,brand);assert.equal(d.events.filter(x=>x.source==='social').length,2);assert.doesNotMatch(JSON.stringify(d),/PRIVATE_PAYLOAD_SENTINEL|WAKILI_PRIVATE_SENTINEL/);assert.doesNotMatch(JSON.stringify(d),brand==='ugt'?/PERSONAL_FIXTURE/:/UGT_FIXTURE/);payload[brand]=d}
 const defaultScope=await post('/api/control-room/workspace/activity?workspace=social',{},cookie,{'X-UGT-Workspace':'1'});assert.equal(defaultScope.status,200);const defaultData=await defaultScope.json();assert.equal(defaultData.brand,'ugt');assert.doesNotMatch(JSON.stringify(defaultData),/PERSONAL_FIXTURE|WAKILI_PRIVATE_SENTINEL|PRIVATE_PAYLOAD_SENTINEL/);assert.equal(defaultData.events.filter(x=>x.source==='social').length,2);assert.equal((await post('/api/control-room/workspace/activity?workspace=social&brand=ugt&brand=personal',{},cookie,{'X-UGT-Workspace':'1'})).status,400);assert.equal(outbound,before);
 console.log('PASS actual synthetic Workerd owner session, CSRF, exact brands, private text exclusion, no outbound provider')
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 for(const width of [320,390,1366]){
  const page=await browser.newPage({viewport:{width,height:900}});const hits=[];const errors=[];let delayed=false;
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.pathname==='/fixture')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+activityCss+'</style>'+activityMarkup('social')+'<script>'+activityScript+'</script>'});if(u.pathname==='/api/control-room/workspace/activity'){const b=u.searchParams.get('brand');hits.push(b);if(b==='ugt'&&delayed)await new Promise(r=>setTimeout(r,300));return route.fulfill({contentType:'application/json',body:JSON.stringify(payload[b])})}return route.abort()});
  await page.goto(origin+'/fixture');await page.getByText(/UGT_FIXTURE/).first().waitFor();assert.equal(await page.locator('[data-activity-count="accepted"]').innerText(),'2');
  await page.locator('#ugt-activity-brand').selectOption('personal');await page.getByText(/PERSONAL_FIXTURE/).first().waitFor();assert.equal(await page.getByText(/UGT_FIXTURE/).count(),0);
  delayed=true;await page.locator('#ugt-activity-brand').selectOption('ugt');await page.locator('#ugt-activity-brand').selectOption('personal');await page.getByText(/PERSONAL_FIXTURE/).first().waitFor();await page.waitForTimeout(450);assert.equal(await page.getByText(/UGT_FIXTURE/).count(),0);assert.equal(await page.locator('.ugt-act-row').count(),2);await page.locator('#ugt-activity-refresh').click();await page.getByText(/PERSONAL_FIXTURE/).first().waitFor();assert.equal(await page.locator('.ugt-act-row').count(),2);
  const n=hits.length;await page.locator('#ugt-activity-brand').selectOption('wakili');await page.getByText(/Separate public-affairs portfolio/).waitFor();assert.equal(hits.length,n);assert.equal(await page.locator('[data-activity-count="accepted"]').innerText(),'—');assert.equal(await page.getByText(/PERSONAL_FIXTURE|UGT_FIXTURE|PRIVATE_PAYLOAD_SENTINEL|WAKILI_PRIVATE_SENTINEL/).count(),0);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.close();
 }
 console.log('PASS Chromium 320/390/1366: exact brand switching, late response discarded, Wakili no requests, no private text, no overflow')
}finally{await browser?.close();await mf.dispose()}
