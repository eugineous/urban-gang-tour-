import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import {installAppBridge} from '../installed-app-bridge.mjs';
const origin='https://urbangangtour.co.ke';
const cases=['/tickets/ORD-TESTAAAAAAAAAAAAAAAAAAAAAAAA','/receipt/ORD-TESTAAAAAAAAAAAAAAAAAAAAAAAA','/t/TKT-AAAAAAAAAA-AAAA'];
const simulate=(status=404,type='text/html')=>installAppBridge({
 fetch:async()=>new Response('fixture',{status,headers:{'Content-Type':type}})
},()=>null);
for(const path of cases){
 for(const status of [404,500,502,503,504]){
  const response=await simulate(status).fetch(new Request(origin+path,{headers:{Accept:'text/html'}}));
  assert.equal(response.status,status);
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
  assert.match(response.headers.get('Cache-Control'),/no-store, no-transform/);
  const text=await response.text();
  assert(!text.includes('AAAA'));
  assert.match(text,/Don’t pay again/);
 }
 for(const opts of [{headers:{Accept:'text/html',RSC:'1'}},{method:'POST'},{}]){
  const response=await simulate().fetch(new Request(origin+path,opts));
  assert.equal(await response.text(),'fixture');
 }
 const pdf=await simulate(200,'application/pdf').fetch(new Request(origin+path,{headers:{Accept:'text/html'}}));
 assert.equal(await pdf.text(),'fixture');
 assert.equal(pdf.headers.get('Referrer-Policy'),'no-referrer');
 assert.match(pdf.headers.get('Cache-Control'),/no-transform/);
}
const browser=await chromium.launch(existsSync('/usr/bin/chromium')?{executablePath:'/usr/bin/chromium'}:{});
try{
 for(const [i,path] of cases.entries()){
  const width=[320,390,1440][i];
  const page=await browser.newPage({viewport:{width,height:740},serviceWorkers:'block'});
  let attempts=0;
  await page.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin)return r.abort();
   if(url.pathname===path){
    attempts++;
    if(process.env.LIVE)return r.continue();
    const res=await simulate().fetch(new Request(url,{headers:{Accept:'text/html'}}));
    return r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
   }
   assert(!req.headers().referer?.includes('AAAA'));
   if(process.env.LIVE&&url.pathname.startsWith('/assets/'))return r.continue();
   return r.fulfill({status:200,body:''});
  });
  const response=await page.goto(origin+path);
  assert.equal(response.status(),404);
  assert.equal(response.headers()['referrer-policy'],'no-referrer');
  assert.match(response.headers()['cache-control'],/no-store/);
  assert.equal(await page.locator('script').count(),0);
  assert(!((await page.content()).includes('AAAA')));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator('nav a').last().getAttribute('href'),i===1?'/account':'/my-tickets');
  await Promise.all([page.waitForEvent('load',{timeout:10000}),page.getByText('Try again',{exact:true}).click()]);
  assert.equal(attempts,2);
  console.log(width,'private recovery and retry passed');
  await page.close();
 }
}finally{await browser.close()}
