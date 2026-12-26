const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 for(const width of [320,390,1440]){
 const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width,height:812},isMobile:width<800,hasTouch:width<800});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message.slice(0,80)));
 await page.addInitScript(()=>localStorage.setItem('ugt-consent','no'));
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.hostname!=='urbangangtour.co.ke'||req.method()!=='GET')return route.abort();
  if(!process.env.LIVE&&/installed-app-navigation.js|installed-app.css/.test(url.pathname))return route.fulfill({path:'public/'+url.pathname.split('/').pop()});
  return route.continue()
 });
 page.setDefaultTimeout(15000);
 await page.goto('https://urbangangtour.co.ke/gallery?type=photos#find-albums',{waitUntil:'domcontentloaded'});
 const field=page.locator('#find-albums input');
 await field.fill('Lari');
 const visible=page.locator('.ugt-gallery-collections a:visible');
 assert.equal(await visible.count(),1);
 assert.equal(await visible.first().getAttribute('href'),'/gallery/school-lari');
 await page.locator('#find-albums button',{hasText:'Campus'}).click();
 assert.equal(await visible.count(),0);
 await page.locator('#find-albums button',{hasText:'Clear filters'}).click();
 const total=await visible.count();assert(total>=12);
 await page.locator('#find-albums button',{hasText:'High schools'}).click();
 assert.equal(await visible.count(),8);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);
 console.log(width,'passed',total);
 await page.close()
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})
