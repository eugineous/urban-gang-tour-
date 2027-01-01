import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
const origin=process.env.ABOUT_PREVIEW_ORIGIN||'http://127.0.0.1:3108';
await mkdir('about-preview',{recursive:true});
for(const [name,engine,widths] of [['chromium',chromium,[320,390,768,1366]],['webkit',webkit,[390]]]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of widths){
   const page=await browser.newPage({viewport:{width,height:width<600?844:900},deviceScaleFactor:1,reducedMotion:'reduce'});
   await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin||u.protocol==='data:'?route.continue():route.abort()});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const response=await page.goto(origin+'/about',{waitUntil:'domcontentloaded',timeout:90000});
   assert.equal(response?.status(),200);
   const content=page.locator('[data-section="about-reconstruction"]');
   await content.waitFor({timeout:90000});
   await content.locator('img').evaluateAll(images=>Promise.all(images.map(async im=>{im.loading='eager';try{await im.decode()}catch{}})));
   const result=await page.evaluate(()=>({viewport:innerWidth,doc:document.documentElement.scrollWidth,heading:document.querySelectorAll('main h1').length,headerBottom:document.querySelector('.site-header')?.getBoundingClientRect().bottom,heroTop:document.querySelector('[data-section=about-reconstruction] > section')?.getBoundingClientRect().top,images:[...document.querySelectorAll('[data-section="about-reconstruction"] img')].map(i=>({decoded:i.complete&&i.naturalWidth>0,src:i.getAttribute('src')})),retired:[...document.querySelectorAll('[data-section="about-reconstruction"] a')].filter(a=>['/experience','/gallery/urban-news'].includes(a.getAttribute('href'))).length}));
   assert.ok(result.doc<=result.viewport+1,JSON.stringify(result));
   assert.ok(result.images.length>=6&&result.images.every(i=>i.decoded),JSON.stringify(result));
   assert.equal(result.retired,0);
   if(width>=1024)assert.ok(result.heroTop>=result.headerBottom+10,JSON.stringify(result));
   assert.equal(result.heading,1);
   assert.deepEqual(errors,[]);
   await page.screenshot({path:'about-preview/'+name+'-'+width+'.png',fullPage:true,animations:'disabled'});
   console.log(JSON.stringify({name,width,status:response.status(),result}));
   await page.close();
  }
 }finally{await browser.close()}
}
