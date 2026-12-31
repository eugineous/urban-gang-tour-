// Exercise the deployed checkout with synthetic event reads. Never allow a payment.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const origin='https://urbangangtour.co.ke';
const browser=await chromium.launch(existsSync('/usr/bin/chromium')?{executablePath:'/usr/bin/chromium'}:{});
try{
 const page=await browser.newPage({serviceWorkers:'block',viewport:{width:320,height:720},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(45000);
 await page.addInitScript(()=>localStorage.setItem('ugt-consent','no'));
 const errors=[];
 let recovered=false;
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()!=='GET'||url.origin!==origin)return route.abort();
  if(url.pathname==='/api/site-data/events')return route.fulfill(recovered?
   {json:{ok:true,events:[{id:'fixture',name:'Test',sellable:false,tiers:[]}]}}:
   {status:503,json:{ok:false,events:[]}});
  if(!process.env.LIVE&&/^\/_ugt\/installed-app\/installed-app(?:-navigation\.js|\.css)$/.test(url.pathname))return route.fulfill({path:'public/'+url.pathname.split('/').pop()});
  return route.continue();
 });
 await page.goto(origin+'/checkout?event=fixture',{waitUntil:'domcontentloaded'});
 const main=page.locator('main');
 const warning=main.getByText('We couldn’t check ticket availability.',{exact:true});
 await warning.waitFor();
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:800});
  assert.doesNotMatch(await main.innerText(),/Ticket sales are not open|KES\s*0/);
  assert.equal(await main.locator('button[type=submit]:visible').count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 recovered=true;
 await main.getByRole('button',{name:'Reload catalogue'}).click();
 await main.getByText('Ticket sales are not open.',{exact:true}).waitFor();
 assert(await warning.isHidden());
 assert.deepEqual(errors,[]);
 console.log('Ticket lookup failure and confirmed closure stayed distinct across retry.');
}finally{await browser.close()}
