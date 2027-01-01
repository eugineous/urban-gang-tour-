import {chromium} from 'playwright';
import assert from 'node:assert/strict';

export async function journeys(main,origin,release){
 const browser=await chromium.launch({executablePath:process.env.UGT_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  for(const width of [320,360,390,430,768,1366]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width<768,hasTouch:width<1000,serviceWorkers:'block',reducedMotion:'reduce'});
   page.setDefaultTimeout(8000);
   const errors=[],posts=[];
   let mode='missing';
   page.on('pageerror',error=>errors.push(error.message.slice(0,120)));
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==origin)return route.abort();
    if(req.headers().rsc||url.searchParams.has('_rsc'))errors.push('flight '+path);
    if(path==='/api/bookings/capabilities'&&mode==='missing')return route.fulfill({status:503,json:{ok:false}});
    if(!['/book','/corrections','/api/bookings','/book/status','/api/bookings/capabilities'].includes(path)&&!path.startsWith('/_ugt_book_r'+release+'/'))return route.abort();
    const headers=await req.allHeaders();
    delete headers['accept-encoding'];
    headers['cf-connecting-ip']='192.0.2.'+(90+width%50);
    const sending=path==='/api/bookings'&&req.method()==='POST';
    if(sending){
     assert.equal(headers['x-booking-receipt'],'private');
     posts.push(req.postDataJSON());
     if(mode==='mismatch')return route.fulfill({json:{ok:true,privateStatus:true,id:'B-12345678901234567890123456789012'}});
    }
    const res=await main.dispatchFetch(req.url(),{method:req.method(),headers,body:req.postData()||undefined,redirect:'manual'});
    const data=Buffer.from(await res.arrayBuffer());
    if(sending&&mode==='lost'){assert.equal(res.status,200);return route.abort()}
    const out=Object.fromEntries(res.headers);
    delete out['content-encoding'];delete out['content-length'];
    if(!res.ok&&res.status!==302)errors.push(path+' '+res.status);
    return route.fulfill({status:res.status,headers:out,body:data});
   });
   if(width===390)await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw Error('denied')}}));
   await page.goto(origin+'/book?type=school');
   const form=page.locator('.booking2-form:not([inert])');
   await form.waitFor();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width);
   const consent=form.locator('input[type=checkbox][required]');
   const submit=form.locator('[type=submit]');
   if([320,390,1366].includes(width)){
    for(const [field,value] of Object.entries({name:'Test teacher',email:'test@example.invalid',org:'Fixture school',message:'Synthetic school booking only'}))await form.locator('[name='+field+']').fill(value);
    for(const el of await consent.all())await el.check();
    await submit.click();await form.locator('[role=alert]').first().waitFor();
    assert.equal(posts.length,0);
    if(width===390){
     mode='ready';await submit.click();await form.waitFor();assert.equal(posts.length,0);
    }else{
     mode=width===320?'lost':'mismatch';
     await submit.click();await form.waitFor();assert.equal(posts.length,1);
     await page.reload();await form.waitFor();
     assert.equal(await consent.count(),2);
     for(const el of await consent.all()){assert(!await el.isChecked());await el.check()}
     mode='ready';
     await form.locator('[name=message]').fill('Changed test details');
     await submit.click();await form.waitFor();assert.equal(posts.length,1);
     await form.locator('[name=message]').fill('Synthetic school booking only');
     await submit.click();
     const link=page.locator('.booking-confirmation a[href^="/book/status?ref="]');
     await link.waitFor();assert.deepEqual(posts[0],posts[1]);
     assert(await page.evaluate(()=>!sessionStorage.getItem('ugt-booking-attempt-v2')&&!sessionStorage.getItem('ugt-booking-draft-v2')&&!JSON.stringify(history.state).includes('statusToken')));
     await link.click();await page.waitForURL(/\/book\/status\?ref=B-[0-9A-F]{32}$/);
     assert((await page.locator('main').innerText()).includes('Your brief is with the team'));
    }
   }
   const redirect=await main.dispatchFetch(origin+'/corrections',{redirect:'manual'});
   assert.equal(redirect.status,302);assert.equal(redirect.headers.get('location'),'/book?type=general');
   await page.goto(origin+redirect.headers.get('location'));
   await page.locator('.contact-compose:not([inert])').waitFor();
   assert.equal(await page.locator('.booking2-form').count(),0);
   assert.deepEqual(errors,[]);
   console.log('PASS Chromium',width,'posts',posts.length);
   await page.close();
  }
 }finally{await browser.close()}
}
