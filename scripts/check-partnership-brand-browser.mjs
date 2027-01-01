import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
const origin=process.env.UGT_PREVIEW_ORIGIN||'http://127.0.0.1:3118';
await mkdir('partnership-preview',{recursive:true});
for(const [name,engine,widths] of [['chromium',chromium,[320,390,768,1366]],['webkit',webkit,[390]]]){
 const browser=await engine.launch({headless:true});
 try{
  for(const width of widths){
   const page=await browser.newPage({viewport:{width,height:width<600?844:900},deviceScaleFactor:1,reducedMotion:'reduce'});
   await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin&&route.request().method()==='GET'||u.protocol==='data:'?route.continue():route.abort()});
   const response=await page.goto(origin+'/partnerships',{waitUntil:'domcontentloaded',timeout:90000});
   assert.equal(response?.status(),200);
   const card=page.getByRole('link',{name:/Brand promotion.*Discuss a campaign/});
   assert.equal(await card.getAttribute('href'),'/book?type=partnership&role=brand#booking-enquiry');
   const cookie=page.getByRole('button',{name:'Reject',exact:true});
   if(await cookie.isVisible())await cookie.click();
   const result=await page.evaluate(()=>({viewport:innerWidth,doc:document.documentElement.scrollWidth,heading:document.querySelectorAll('main h1').length,retired:[...document.querySelectorAll('main a')].filter(a=>a.getAttribute('href')==='/advertise').length}));
   assert.ok(result.doc<=result.viewport+1,JSON.stringify(result));assert.equal(result.heading,1);assert.equal(result.retired,0);
   await page.screenshot({path:'partnership-preview/'+name+'-'+width+'.png',fullPage:true,animations:'disabled'});
   await card.click();
   await page.waitForURL('**/book?type=partnership&role=brand#booking-enquiry',{timeout:90000});
   await page.getByRole('heading',{name:'Brand activation',exact:true}).waitFor({timeout:90000});
   assert.equal(await page.locator('#booking-enquiry form select').first().inputValue(),'Partnership');
   assert.equal(await page.locator('#booking-enquiry form select[name="role"]').inputValue(),'Brand activation');
   console.log(JSON.stringify({name,width,status:200,booking:'verified',result}));
   await page.close();
  }
 }finally{await browser.close()}
}
