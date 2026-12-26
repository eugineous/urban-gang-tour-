// Only read public pages. Catalogue values are local fixtures. Never submit orders.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const site='https://urbangangtour.co.ke';
const key='ugt-live-cart-v1';
const items=[{id:'ugt-oversized-tee',variant:'Royal blue / L',qty:1},{id:'ugt-hoodie',variant:'Black / M',qty:1}];
const products=items.map(({id,variant},i)=>({
 id,name:i?'Fixture hoodie':'Fixture tee',price:i?2500:2000,category:'Apparel',image:'/merch/official/'+(i?'hoodie/black':'oversized-tee/royal-blue')+'.webp',
 stock:10,description:'Fixture',variants:[{label:variant,sku:id,stock:10,priceAdjustment:0}]
}));
(async()=>{
 const browser=await chromium.launch(fs.existsSync('/usr/bin/chromium')?{executablePath:'/usr/bin/chromium'}:{});
 try{
 const errors=[];
 let restored=false;
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:360,height:780},isMobile:true,hasTouch:true,
 storageState:{cookies:[],origins:[{origin:site,localStorage:[{name:key,value:JSON.stringify(items)},{name:'ugt-consent',value:'no'}]}]}});
 await context.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()!=='GET'||url.origin!==site)return route.abort();
  if(url.pathname==='/api/site-data/products')return route.fulfill(restored?{json:{ok:true,products}}:{status:503,json:{error:'catalog_unavailable'}});
  if(!process.env.LIVE&&/^\/_ugt\/installed-app\/installed-app(?:-navigation\.js|\.css)$/.test(url.pathname))return route.fulfill({path:'public/'+url.pathname.split('/').pop()});
  return route.continue();
 });
 async function visit(path,width){
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message.slice(0,130)));
  page.setDefaultTimeout(20000);
  await page.setViewportSize({width,height:820});
  await page.goto(site+path,{waitUntil:'domcontentloaded'});
  await page.locator('.tour-pending-price').waitFor();
  const text=await page.locator('main').innerText();
  assert.doesNotMatch(text,/KES\s*0|Product unavailable|No image|Reduce quantities/);
  assert.match(text,/Royal blue/);
  assert.equal(await page.locator('main a[href="/checkout"]:visible').count(),0);
  const photos=page.locator('.tour-cart-photo');
  assert.equal(await photos.count(),2);
  for(let i=0;i<2;i++){
   assert.equal(await photos.nth(i).getAttribute('src'),products[i].image);
   await photos.nth(i).evaluate(img=>img.decode());
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),items);
  return page;
 }
 for(const [path,width] of [['/cart',320],['/checkout',390],['/cart',1200]]){
  const page=await visit(path,width);
  console.log(width,path,'two saved variants, matching photos, no false total');
  if(width===1200){
   restored=true;
   await page.locator('.modern-alert button').first().click();
   await page.locator('main a[href="/checkout"]').waitFor();
   await page.locator('.tour-pending-price').waitFor({state:'detached'});
   const text=await page.locator('main').innerText();
   assert.match(text,/4,?500/);
   assert.match(text,/Fixture hoodie/);
   assert.equal(await page.locator('.tour-cart-photo').count(),0);
   console.log('Repriced cart from the restored fixture catalogue');
  }
  await page.close();
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
