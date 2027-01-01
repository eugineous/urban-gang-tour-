import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {workspaceScreen,workspaceNavigationScript} from '../control-workspaces/console.mjs';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
const origin='https://urbangangtour.co.ke',now=Date.now(),day=new Date(now+10800000).toISOString().slice(0,10);
const response=workspaceScreen('overview'),html=await response.text(),headers=Object.fromEntries(response.headers);
const sample={
 status:{today:{state:'ready',day,orders:3,revenue:4500,pendingOrders:2,ticketsIssued:7,complimentaryTickets:1},worklist:{state:'partial',count:5}},
 finance:{daily:{day,company:'Urban Gang Tour',headline:{cashCount:3,inMinor:150000,outMinor:50000,netMinor:100000,unresolvedCount:1}},undatedRecords:2},
 activity:{workspace:'overview',checkedAt:now,notes:[],daily:{day,mailAccepted:{state:'partial',count:2},socialRepliesAccepted:{state:'partial',count:3},pendingReview:{state:'partial',count:4},connections:{mail:{state:'ready',count:2},social:{state:'ready',count:4},youtube:{state:'ready',count:1},ops:{state:'ready',active:true,connected:false}}},events:[{at:now,title:'Comment reply attempt',account:'Facebook · Urban Gang Tour',status:'Provider accepted',tone:'success',href:'/admin/social'},{at:now-500,title:'Email dispatch',account:'Mail Studio',status:'Provider accepted',tone:'success',href:'/admin/mail?tab=activity'},{at:now-800,title:'Internal work item',account:'Dot work queue',status:'Pending review',tone:'waiting',href:'/admin/ai-ops'}]},
 commerce:{workspace:'overview',merch:{state:'ready',activeFulfillments:2,activeProducts:23}}
};
const logo=await readFile(new URL('../public/assets/ugt-logo.png',import.meta.url));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});const errors=[],calls=[];let failed=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),path=u.pathname;
   if(u.origin!==origin)return route.abort();
   if(path==='/admin'&&route.request().method()==='GET')return route.fulfill({status:200,headers,body:html});
   if(path==='/assets/ugt-logo.png')return route.fulfill({status:200,contentType:'image/png',body:logo});
   let key;
   if(path==='/api/control-room/workspace/status'){assert.equal(u.searchParams.get('mode'),'business');assert.equal(u.searchParams.get('workspace'),'overview');key='status'}
   if(path==='/api/control-room/finance-summary')key='finance';
   if(path==='/api/control-room/workspace/activity'){assert.equal(u.searchParams.get('workspace'),'overview');key='activity'}
   if(path==='/api/control-room/sales-summary'){assert.equal(u.searchParams.get('workspace'),'overview');key='commerce'}
   if(key){assert.equal(route.request().method(),'POST');calls.push(key);let value=sample[key];if(failed){if(key==='status')value={today:{state:'quota'},worklist:{state:'unavailable'}};else if(key==='finance'||key==='activity')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'unavailable'})});else value={merch:{state:'unavailable'}}}return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(value)})}
   return route.fulfill({status:404,body:''})
  });
  await page.goto(origin+'/admin',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#ugt-daily-overview')?.getAttribute('aria-busy')==='false');
  assert.deepEqual(calls.sort(),['activity','commerce','finance','status']);assert.equal(errors.length,0,width+' page errors');
  assert.equal(await page.locator('[data-ov-value="tickets"]').innerText(),'7');assert.equal(await page.locator('[data-ov-value="mail"]').innerText(),'2');assert.equal(await page.locator('[data-ov-value="work"]').innerText(),'5+');assert.match(await page.locator('[data-ov-fin="net"]').innerText(),/1,000/);assert.equal(await page.locator('.ugt-ov-row').count(),3);
  assert.equal(await page.locator('[data-ov-value="social"]').innerText(),'3');
  const size=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth,metrics:[...document.querySelectorAll('.ugt-ov-metric-title')].map(e=>e.getBoundingClientRect().height)}));assert(size.width<=size.viewport+1,width+' horizontal overflow');assert(size.metrics.every(n=>n>=43.5),'metric action touch size');
  assert.equal(await page.locator('.ugt-ov-connections').getAttribute('open'),null);
  await page.locator('.ugt-ov-connections summary').click();assert.equal(await page.locator('[data-ov-connection="ops"]').innerText(),'Consent needed');await page.locator('.ugt-ov-connections summary').click();
  assert.equal(await page.locator('a[href="/admin/trivia"]').count(),0);
  const output=process.env.UGT_PREVIEW_DIR;if(output&&[390,1280].includes(width)){await mkdir(output,{recursive:true});await page.screenshot({path:join(output,'overview-'+width+'.jpg'),type:'jpeg',quality:75,fullPage:false})}
  if(width===390){failed=true;calls.length=0;await page.getByRole('button',{name:'Refresh overview'}).click();await page.waitForFunction(()=>document.querySelector('#ugt-daily-overview')?.getAttribute('aria-busy')==='false');assert.deepEqual(calls.sort(),['activity','commerce','finance','status']);for(const k of ['sales','tickets','mail','social','work','merch'])assert.equal(await page.locator('[data-ov-value="'+k+'"]').innerText(),'—');assert.equal(await page.locator('[data-ov-fin="net"]').innerText(),'—');assert.equal(await page.locator('#ugt-ov-warning').isVisible(),true);assert.equal(await page.locator('.ugt-ov-row').count(),0);if(output)await page.screenshot({path:join(output,'overview-unavailable-390.jpg'),type:'jpeg',quality:70,fullPage:false})}
  assert.equal(errors.length,0);await page.close();console.log('PASS owner overview '+width+'px: real rendered HTML, four intercepted read-only sources, safe refresh, no overflow')
 }
 // Preserve the old exact anchor for owner detection but suppress it visually
 // for both retained owner and staff navigation; no route authorization changes.
 for(const owner of [true,false]){
  const page=await browser.newPage({viewport:{width:390,height:740}}),url=origin+'/admin?tab=Orders';
  await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html><head>'+(owner?'<style data-ugt-workspace-style>body{font-family:Arial}</style>':'')+'</head><body><nav><a href="/admin/trivia">TV trivia</a><a href="/admin?tab=Orders">Orders</a></nav><main>Existing admin</main></body></html>'}));
  await page.goto(url);await page.addScriptTag({content:workspaceNavigationScript()});await page.waitForFunction(()=>document.querySelector('a[href="/admin/trivia"]')?.hidden===true);
  const retired=page.locator('a[href="/admin/trivia"]');assert.equal(await retired.isVisible(),false);assert.equal(await retired.getAttribute('aria-hidden'),'true');assert.equal(await retired.getAttribute('tabindex'),'-1');assert.equal(await page.locator('a[href="/admin?tab=Orders"]').first().isVisible(),true);await page.close();
 }
 console.log('PASS retained owner/staff exact Trivia anchor suppression; no live account or provider action')
}finally{await browser.close()}
