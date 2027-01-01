import {createRequire} from 'node:module';
import {createServer} from 'node:https';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {createSchoolPhotoDelivery} from '../school-photos/delivery.mjs';
import {galleryFixture} from './school-photo-gallery-fixture.mjs';
const require=createRequire(import.meta.url);
const {chromium,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const validAlbum=slug=>['fixture-school','other-school'].includes(slug);
const root='/school-photos',secret='synthetic browser only long safe fixture key',code='ABCD2345EFGH6789JKLM',asset='a'.repeat(32),album='b'.repeat(32);const assetIds=[asset,...Array.from({length:19},(_,i)=>(100+i).toString(16).padStart(32,'0'))];
const bytes=process.env.PREVIEW_IMAGE?await readFile(process.env.PREVIEW_IMAGE):Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f1sAAAAASUVORK5CYII=','base64');
const hash=(domain,value)=>createHmac('sha256',secret).update(domain+'\0'+value).digest('hex');
const temporary=await mkdtemp(join(tmpdir(),'school-photo-fixture-'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(temporary,'key.pem'),'-out',join(temporary,'cert.pem'),'-subj','/CN=127.0.0.1','-days','1'],{stdio:'ignore'});
const tls={key:await readFile(join(temporary,'key.pem')),cert:await readFile(join(temporary,'cert.pem'))};
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try{
 for(const device of ['Pixel 7','iPhone 13']){
  let session=null,used=false,revoked=false,expired=false,reads=0,origin,handle,counts={availability:0,session:0,album:0,thumbnail:0,view:0,download:0,logout:0};const gallery=await galleryFixture();
  const server=createServer(tls,async(req,res)=>{
   try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const headers=new Headers(req.headers);headers.set('CF-Connecting-IP','192.0.2.1');
    const body=Buffer.concat(chunks),request=new Request(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});
    const pathname=new URL(request.url).pathname;if(pathname.startsWith(root+'/')){const kind=pathname.includes('/asset/')?pathname.split('/').at(-1):pathname.split('/')[2];if(Object.hasOwn(counts,kind))counts[kind]++;}const response=gallery(pathname)??await handle(request);
    if(!response){res.writeHead(404);res.end();return;}
    if(req.method==='POST')console.log('Synthetic POST',response.status,'origin',headers.get('origin')===origin?'same-origin':headers.get('origin')===null?'absent':'other');
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
   }catch{res.writeHead(503);res.end('Synthetic fixture unavailable');}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  origin='https://127.0.0.1:'+server.address().port;
  handle=createSchoolPhotoDelivery({enabled:true,validAlbum,origins:new Set([origin]),secret,rate:{take:async()=>true},authority:{
   async availability(slug){return slug==='fixture-school';},async redeem(c,s,slug){if(slug!=='fixture-school'||c!==hash('code',code)||used||expired)return false;used=true;session=s;return true;},
   async list(s,slug){return slug==='fixture-school'&&s===session&&!revoked&&!expired?assetIds.map(id=>({id})):null;},
   async asset(s,id,v){return s===session&&assetIds.includes(id)&&!revoked&&!expired?{id,key:'school-restricted-v1/'+album+'/'+id+'/'+v,contentType:'image/png',sha256:createHash('sha256').update(bytes).digest('hex')}:null;},
   async revokeSession(){revoked=true;}},
   objects:{async get(){reads++;return new Uint8Array(bytes);}}
  });
  const context=await browser.newContext({...devices[device],ignoreHTTPSErrors:true,acceptDownloads:true});
  try{
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   const page=await context.newPage();page.setDefaultTimeout(8000);
   const clean=await page.goto(origin+root+'/asset/'+asset+'/download');assert.equal(clean.status(),404);assert.equal(reads,0);
   await page.goto(origin+'/gallery/other-school');await page.getByRole('link',{name:'Save public recap photo'}).waitFor();assert.equal(await page.getByRole('button',{name:'Have a school photo code?'}).count(),0);
   await page.goto(origin+'/gallery/fixture-school');await page.getByRole('button',{name:'Have a school photo code?'}).click();if(process.env.GALLERY_PREVIEW_DIR)await page.screenshot({path:join(process.env.GALLERY_PREVIEW_DIR,'UGT-Gallery-Restricted-Unlock-'+device.replaceAll(' ','')+'.png'),fullPage:true});
   const input=page.getByLabel('School access code');await input.fill('A'.repeat(20));await page.getByRole('button',{name:'Open approved photos'}).click();await page.getByRole('alert').waitFor();assert.equal(reads,0);
   await input.fill(code);await page.getByRole('button',{name:'Open approved photos'}).click();await page.getByRole('link',{name:'Save photo 1',exact:true}).waitFor();
   assert.equal(await page.getByRole('link',{name:'Save public recap photo'}).count(),1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const cookies=await context.cookies();assert.ok(cookies.some(c=>c.name==='ugt_school_photos'&&c.httpOnly&&c.secure&&c.path===root));
   assert.equal(await page.getByRole('button',{name:/View approved photo/}).count(),12);const photo=page.getByRole('img',{name:'Approved school photo 1',exact:true});await photo.waitFor();await page.waitForFunction(()=>document.querySelector('img')?.naturalWidth>0);assert.ok(counts.thumbnail<=12);await page.getByRole('button',{name:'Show more approved photos'}).click();assert.equal(await page.getByRole('button',{name:/View approved photo/}).count(),20);await page.getByRole('button',{name:'View approved photo 1',exact:true}).click();await page.waitForFunction(()=>document.querySelector('img')?.getAttribute('src')?.endsWith('/view')&&document.querySelector('img').naturalWidth>0);assert.equal(new URL(page.url()).pathname,'/gallery/fixture-school');if(process.env.GALLERY_PREVIEW_DIR)await page.screenshot({path:join(process.env.GALLERY_PREVIEW_DIR,'UGT-Gallery-Restricted-View-'+device.replaceAll(' ','')+'.png'),fullPage:true});await page.getByRole('button',{name:'Back to approved photos'}).click();
   const downloaded=page.waitForEvent('download');await page.getByRole('link',{name:'Save photo 1',exact:true}).click();assert.match((await downloaded).suggestedFilename(),/^UGT-school-photo-/);
   revoked=true;const blocked=await page.goto(origin+root+'/asset/'+asset+'/view');assert.equal(blocked.status(),404);
   revoked=false;expired=true;const old=await page.goto(origin+root+'/asset/'+asset+'/thumbnail');assert.equal(old.status(),404);
   console.log(device+': clean-browser denial, public recap retained, unknown school unlock hidden, wrong code, authorized Gallery mobile render, downloaded image, revoked and expired direct asset denied; measured private API requests='+JSON.stringify(counts));
  }finally{await context.close();await new Promise(resolve=>server.close(resolve));}
 }
}finally{await browser.close();await rm(temporary,{recursive:true,force:true});}
