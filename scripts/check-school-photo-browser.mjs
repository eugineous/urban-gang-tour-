import {createRequire} from 'node:module';
import {createServer} from 'node:https';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {createSchoolPhotoDelivery} from '../school-photos/delivery.mjs';
const require=createRequire(import.meta.url);
const {chromium,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root='/school-photos',secret='synthetic browser only long safe fixture key',code='ABCD2345EFGH6789JKLM',asset='a'.repeat(32),album='b'.repeat(32);
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f1sAAAAASUVORK5CYII=','base64');
const hash=(domain,value)=>createHmac('sha256',secret).update(domain+'\0'+value).digest('hex');
const temporary=await mkdtemp(join(tmpdir(),'school-photo-fixture-'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(temporary,'key.pem'),'-out',join(temporary,'cert.pem'),'-subj','/CN=127.0.0.1','-days','1'],{stdio:'ignore'});
const tls={key:await readFile(join(temporary,'key.pem')),cert:await readFile(join(temporary,'cert.pem'))};
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try{
 for(const device of ['Pixel 7','iPhone 13']){
  let session=null,used=false,revoked=false,expired=false,reads=0,origin,handle;
  const server=createServer(tls,async(req,res)=>{
   try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const headers=new Headers(req.headers);headers.set('CF-Connecting-IP','192.0.2.1');
    const body=Buffer.concat(chunks),request=new Request(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});
    const response=await handle(request);
    if(!response){res.writeHead(404);res.end();return;}
    if(req.method==='POST')console.log('Synthetic POST',response.status,'origin',headers.get('origin')===origin?'same-origin':headers.get('origin')===null?'absent':'other');
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
   }catch{res.writeHead(503);res.end('Synthetic fixture unavailable');}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  origin='https://127.0.0.1:'+server.address().port;
  handle=createSchoolPhotoDelivery({enabled:true,origins:new Set([origin]),secret,rate:{take:async()=>true},authority:{
   async redeem(c,s){if(c!==hash('code',code)||used||expired)return false;used=true;session=s;return true;},
   async list(s){return s===session&&!revoked&&!expired?[{id:asset}]:null;},
   async asset(s,id,v){return s===session&&id===asset&&!revoked&&!expired?{id,key:'school-restricted-v1/'+album+'/'+id+'/'+v,contentType:'image/png',sha256:createHash('sha256').update(bytes).digest('hex')}:null;},
   async revokeSession(){revoked=true;}},
   objects:{async get(){reads++;return new Uint8Array(bytes);}}
  });
  const context=await browser.newContext({...devices[device],ignoreHTTPSErrors:true,acceptDownloads:true});
  try{
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   const page=await context.newPage();page.setDefaultTimeout(8000);
   const clean=await page.goto(origin+root+'/asset/'+asset+'/download');assert.equal(clean.status(),404);assert.equal(reads,0);
   await page.goto(origin+root);await page.goto(origin+root+'#'+code);const input=page.locator('#school-code');await page.waitForFunction(expected=>document.querySelector('#school-code')?.value===expected,code);assert.equal(await input.inputValue(),code);assert.equal(new URL(page.url()).hash,'');
   await input.fill('A'.repeat(20));await page.getByRole('button',{name:'Open my photo collection'}).click();await page.getByRole('alert').waitFor();assert.equal(reads,0);
   await page.locator('#school-code').fill(code);await page.getByRole('button',{name:'Open my photo collection'}).click();await page.getByRole('heading',{name:'Your school photo collection'}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const cookies=await context.cookies();assert.ok(cookies.some(c=>c.name==='ugt_school_photos'&&c.httpOnly&&c.secure&&c.path===root));
   const photo=page.getByRole('img',{name:'School photo 1'});await photo.waitFor();await page.waitForFunction(()=>document.querySelector('img')?.naturalWidth>0);
   const downloaded=page.waitForEvent('download');await page.getByRole('link',{name:'Save photo 1'}).click();assert.match((await downloaded).suggestedFilename(),/^UGT-school-photo-/);
   revoked=true;const blocked=await page.goto(origin+root+'/asset/'+asset+'/view');assert.equal(blocked.status(),404);
   revoked=false;expired=true;const old=await page.goto(origin+root+'/asset/'+asset+'/thumbnail');assert.equal(old.status(),404);
   console.log(device+': clean-browser denial, QR fragment removal, wrong code, authorized mobile render, downloaded image, revoked and expired direct asset denied');
  }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
 }
}finally{await browser.close();await rm(temporary,{recursive:true,force:true});}
