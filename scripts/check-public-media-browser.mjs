import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:3116';
const routes=['/media','/podcasts','/webinars','/magazine','/magazine/library','/author/eugine-micah','/author/lucy-ogunde'];
await mkdir('media-preview',{recursive:true});
for(const [name,engine,widths] of [['chromium',chromium,[320,390,768,1366]],['webkit',webkit,[390]]]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of widths)for(const path of routes){
   const page=await browser.newPage({viewport:{width,height:width<600?844:900},deviceScaleFactor:1,reducedMotion:'reduce'});
   await page.route('**/*',route=>{const u=new URL(route.request().url());return (u.origin===origin&&['GET','HEAD'].includes(route.request().method()))||u.protocol==='data:'?route.continue():route.abort()});
   const response=await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:90000});
   assert.equal(response?.status(),200,path);
   await page.locator('main h1').first().waitFor({timeout:90000});
   const result=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,headings:[...document.querySelectorAll('main h1')].map(x=>x.textContent),links:[...document.querySelectorAll('main a[href]')].map(a=>a.getAttribute('href'))}));
   assert.ok(result.doc<=result.width+1,JSON.stringify({path,result}));
   if(path==='/media'||path==='/magazine'||path.startsWith('/author/'))assert.equal(result.links.filter(x=>/^\/(?:news|editorial-policy|gallery\/urban-news)(?:[/?#]|$)/.test(x)).length,0,JSON.stringify({path,result}));
   if(path==='/media')assert.ok(result.links.includes('/gallery?type=videos'));
   if(path==='/magazine')assert.ok(result.links.includes('/magazine/library'));
   if(path.startsWith('/author/'))assert.ok(result.links.includes('/gallery/hosts-commercial'));
   if(name==='chromium'&&[390,1366].includes(width))await page.screenshot({path:'media-preview/'+path.slice(1).replaceAll('/','-')+'-'+width+'.png',fullPage:true,animations:'disabled'});
   console.log(JSON.stringify({name,width,path,status:response.status(),headings:result.headings,horizontalOverflow:result.doc-result.width}));
   await page.close();
  }
 }finally{await browser.close()}
}
