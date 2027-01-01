import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {createSchoolPhotoDelivery} from '../school-photos/delivery.mjs';
const require=createRequire(import.meta.url);
const {chromium,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin='https://urbangangtour.co.ke',root='/school-photos',secret='synthetic browser only long safe fixture key',code='ABCD2345EFGH6789JKLM',asset='a'.repeat(32),album='b'.repeat(32);
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f1sAAAAASUVORK5CYII=','base64');
const hash=(domain,value)=>createHmac('sha256',secret).update(domain+'\0'+value).digest('hex');
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try{
 for(const device of ['Pixel 7','iPhone 13']){
  const context=await browser.newContext({...devices[device],acceptDownloads:true});let session=null,used=false,revoked=false,expired=false,reads=0;
  const handle=createSchoolPhotoDelivery({enabled:true,secret,rate:{take:async()=>true},authority:{
   async redeem(c,s){if(c!==hash('code',code)||used||expired)return false;used=true;session=s;return true;},
   async list(s){return s===session&&!revoked&&!expired?[{id:asset}]:null;},
   async asset(s,id,v){return s===session&&id===asset&&!revoked&&!expired?{id,key:'school-restricted-v1/'+album+'/'+id+'/'+v,contentType:'image/png',sha256:createHash('sha256').update(bytes).digest('hex')}:null;},
   async revokeSession(){revoked=true;}},
   objects:{async get(){reads++;return new Uint8Array(bytes);}}
  });
  await context.route('**/*',async route=>{
   const r=route.request();if(new URL(r.url()).origin!==origin)return route.abort();
   const headers=new Headers(await r.allHeaders());headers.set('CF-Connecting-IP','192.0.2.1');
   const body=r.postDataBuffer();const req=new Request(r.url(),{method:r.method(),headers,...(body?{body}: {})});
   const response=await handle(req);if(!response)return route.abort();
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const page=await context.newPage();
  const clean=await page.goto(origin+root+'/asset/'+asset+'/download');assert.equal(clean.status(),404);assert.equal(reads,0);
  await page.goto(origin+root+'#'+code);const input=page.locator('#school-code');assert.equal(await input.inputValue(),code);assert.equal(new URL(page.url()).hash,'');
  await input.fill('A'.repeat(20));await page.getByRole('button',{name:'Open my photo collection'}).click();await page.getByRole('alert').waitFor();assert.equal(reads,0);
  await page.locator('#school-code').fill(code);await page.getByRole('button',{name:'Open my photo collection'}).click();await page.getByRole('heading',{name:'Your school photo collection'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const cookies=await context.cookies();assert.ok(cookies.some(c=>c.name==='ugt_school_photos'&&c.httpOnly&&c.secure&&c.path===root));
  const photo=page.getByRole('img',{name:'School photo 1'});await photo.waitFor();
  const downloaded=page.waitForEvent('download');await page.getByRole('link',{name:'Save photo 1'}).click();assert.match((await downloaded).suggestedFilename(),/^UGT-school-photo-/);
  revoked=true;
  const blocked=await page.goto(origin+root+'/asset/'+asset+'/view');assert.equal(blocked.status(),404);
  revoked=false;expired=true;const old=await page.goto(origin+root+'/asset/'+asset+'/thumbnail');assert.equal(old.status(),404);
  await context.close();
  console.log(device+': clean-browser denial, QR fragment removal, wrong code, authorized mobile render, download, revoked and expired direct asset denied');
 }
}finally{await browser.close();}
