// Anonymous production inputs. Run deployed JS against HTML from the isolated
// bridge, then repeat with --live to check the production response as delivered.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const origin='https://urbangangtour.co.ke';
const live=process.argv.includes('--live');
const script=readFileSync('installed-app-bridge.mjs','utf8').replace(/^export /gm,'')+
 '\nexport default installAppBridge({fetch:async (req,env)=>new Response(env.PAGE,{headers:{"Content-Type":"text/html"}})},()=>null);';
// Feed the captured HTML as a fixed binding. No Worker outbound calls.
const browser=await chromium.launch({executablePath:process.env.UGT_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{
 for(const path of ['/terms','/privacy-policy','/refund-policy','/cookie-policy']){
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
  let document=execFileSync('curl',['-fsS','--max-time','25',origin+path],{encoding:'utf8'});
  if(!live){
   const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script,bindings:{PAGE:document},compatibilityDate:'2024-09-23'}));
   try{
    const html=await (await mf.dispatchFetch(origin+path)).text();
    assert(html.includes('© <!-- -->'+new Date().getUTCFullYear()+'<!-- --> Urban Gang Tour'));
    assert.equal(html.replace(/© <!-- -->\d{4}<!-- -->/,'©'),document.replace(/© <!-- -->\d{4}<!-- -->/,'©'));
    document=html;
   }finally{await mf.dispose()}
  }
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin||req.method()!=='GET'||url.pathname.startsWith('/api/'))return route.abort();
   if(req.resourceType()==='document')return route.fulfill({contentType:'text/html',body:document});
   return route.continue();
  });
  await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('footer[data-site-footer]').count(),1);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log(live?'live':'isolated',path,'passed');
  await page.close();
 }
}finally{await browser.close()}
