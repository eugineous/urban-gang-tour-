// Production GET checks. Block service workers and every non-GET request.
// Contact responses and the analytics SDK are simulated inside the browser.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const site='https://urbangangtour.co.ke';
(async()=>{
 const browser=await chromium.launch(fs.existsSync('/usr/bin/chromium')?{executablePath:'/usr/bin/chromium'}:{});
 try{
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  const requests=[],errors=[];
  page.setDefaultTimeout(45000);
  page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
  await page.addInitScript(()=>{
   localStorage.setItem('ugt-consent','yes');
   localStorage.setItem('ugt-meta-pageviews-v1','yes');
   sessionStorage.setItem('ugt-booking-draft',JSON.stringify({schoolContactConfirmed:true}));
  });
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===site&&url.pathname==='/api/contact'&&req.method()==='POST'){
    requests.push(req.postDataJSON().requestId);
    return requests.length===1?route.fulfill({status:503,json:{error:'unavailable'}}):route.fulfill({json:{ok:true,id:'C-'+'a'.repeat(40)}});
   }
   if(req.method()!=='GET')return route.abort();
   if(process.env.LOCAL_SHELL&&url.origin===site&&/^\/_ugt\/installed-app\/installed-app(?:-navigation\.js|\.css)$/.test(url.pathname))return route.fulfill({path:'public/'+url.pathname.split('/').pop()});
   if(url.href==='https://connect.facebook.net/en_US/fbevents.js')return route.fulfill({contentType:'text/javascript',body:'/* offline SDK */'});
   return url.origin===site?route.continue():route.abort();
  });
  const go=path=>page.goto(site+path,{waitUntil:'domcontentloaded'});
  await go('/experiences/schools');
  const a=page.locator('a[href*="season=2027"]').first();
  await a.waitFor();
  assert((await page.locator('[data-school-brief]').innerText()).includes('camera-free'));
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('#ugt-meta-pixel').count(),0);
  await a.click();
  await page.locator('#booking-enquiry h2',{hasText:'2027'}).waitFor();
  const boxes=page.locator('#booking-enquiry input[type=checkbox]');
  assert.equal(await boxes.count(),2);
  for(const box of await boxes.all())assert(!(await box.isChecked()));
  assert.equal(await page.locator('#booking-enquiry select').first().inputValue(),'School Booking');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator('#ugt-meta-pixel').count(),0);
  await go('/book');
  await page.locator('form.contact-compose:not([inert]):has(#direct-enquiry-name)').waitFor({state:'attached'});
  assert.equal(await page.locator('#booking-enquiry form').getAttribute('method'),'post');
  await page.locator('.tour-message > summary').first().click();
  assert(await page.locator('#booking-enquiry').isHidden());
  const form=page.locator('form:has(#direct-enquiry-name)');
  assert.equal(await form.getAttribute('method'),'post');
  for(const [name,value] of Object.entries({name:'Test fixture',email:'test@example.invalid',subject:'Test fixture',message:'Synthetic offline check'}))await form.locator('[name='+name+']').fill(value);
  await page.locator('.tour-plan').click();
  await page.locator('#booking-enquiry form').waitFor();
  assert(await form.isHidden());
  await page.locator('.tour-general').click();
  await form.waitFor();
  assert.equal(await form.locator('textarea').inputValue(),'Synthetic offline check');
  assert.equal(requests.length,0);
  await form.locator('input[type=checkbox]').check();
  const send=form.locator('button[type=submit]');
  await send.click();
  await form.locator('[role=alert]').waitFor();
  assert.equal(await form.locator('textarea').inputValue(),'Synthetic offline check');
  await form.locator('.tour-email-copy').click();
  await form.locator('.tour-email-copy',{hasText:'admin@urbangangtour.co.ke'}).waitFor();
  await send.click();
  await form.getByText('C-'+'a'.repeat(40)).waitFor();
  assert(requests[0]&&requests[0]===requests[1]&&requests.length===2);
  assert.equal(await page.locator('#ugt-meta-pixel').count(),0);
  await go('/about');
  await page.waitForFunction(()=>window.fbq?.queue.some(a=>a[0]==='trackSingle'));
  const views=await page.evaluate(()=>window.fbq.queue.filter(a=>a[0]==='trackSingle'));
  assert.deepEqual(views,[['trackSingle','2460251651384909','PageView']]);
  assert.deepEqual(errors,[]);
  console.log('School consent, contact failure and retry, and simulated Meta pageview passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
