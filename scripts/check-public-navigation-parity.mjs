// Run only against an isolated source build: node scripts/check-public-navigation-parity.mjs http://127.0.0.1:3000
// Strict SSR + hydrated DOM assertions. No mutation requests, forms, checkout, or account access.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:3000');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Use an isolated local build; do not run against production.');
const retired=/^\/(?:news|urban-news|newsroom|jobs|careers|blog|for-you|news-preferences|editorial-policy|ownership|corrections|advertise)(?:\/|$)|^\/gallery\/urban-news(?:\/|$)/i;
const retiredLabel=/^(?:news|urban news|newsroom|east africa|global|trending|editorial policy|ownership|corrections|advertise)\s*[→↗]?$/i;
const scope='header a[href],nav a[href],footer a[href],dialog a[href],[data-site-footer] a[href]';
const required=['/events','/gallery','/shop','/book','/privacy-policy','/terms','/refund-policy','/my-tickets'];
const browser=await chromium.launch({headless:true});
try{
 for(const javascriptEnabled of [false,true])for(const width of [360,390,768,1365]){
  const context=await browser.newContext({javaScriptEnabled,viewport:{width,height:840},locale:'en-KE'});
  await context.route('**/*',async route=>{
   const req=route.request();
   if(!['GET','HEAD','OPTIONS'].includes(req.method())||new URL(req.url()).origin!==base.origin)return route.abort();
   await route.continue();
  });
  for(const path of ['/events','/shop']){
   const page=await context.newPage();
   const response=await page.goto(new URL(path,base).href,{waitUntil:'domcontentloaded'});
   assert.equal(response?.status(),200,path);
   if(javascriptEnabled)await page.waitForTimeout(500);
   const read=async()=>page.locator(scope).evaluateAll(nodes=>nodes.map(a=>({href:a.getAttribute('href'),label:(a.textContent||'').trim()})));
   const verify=async(stage)=>{
    const anchors=await read();
    assert(anchors.length>=8,JSON.stringify({width,path,stage,error:'incomplete_navigation'}));
    const links=anchors.map(a=>({...a,url:new URL(a.href,base)})).filter(a=>a.url.origin===base.origin);
    for(const a of links){assert(!retired.test(a.url.pathname),JSON.stringify({width,path,stage,retired:a.url.pathname}));assert(!retiredLabel.test(a.label),JSON.stringify({width,path,stage,label:a.label}));}
    for(const href of required)assert(links.some(a=>a.url.pathname===href),JSON.stringify({width,path,stage,missing:href}));
   };
   await verify(javascriptEnabled?'hydrated':'ssr_no_js');
   if(javascriptEnabled){
    // Open and close only read-only navigation; ensure a later DOM render cannot resurrect old labels.
    const toggle=page.locator('button[aria-controls="site-menu"],button[aria-controls="ugt-phone-menu"]').filter({visible:true}).first();
    if(await toggle.count()){
     await toggle.click();
     await verify('open_menu');
     await page.keyboard.press('Escape');
    }
    await page.reload({waitUntil:'domcontentloaded'});
    await verify('reload');
   }
   await page.close();
  }
  await context.close();
 }
 console.log('Public navigation parity passed across SSR, hydrated menu and reload on four nominal viewports.');
}finally{await browser.close();}
