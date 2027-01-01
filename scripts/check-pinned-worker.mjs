// Exercise a real service worker upgrade in a loopback-only browser.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const source=await readFile('public/sw.js','utf8');
const paths=['_ugt_home_r78d0a307c5b1a8140087','_ugt_home_r4ed72b88912f2b37f9da','_ugt_book_r559a6e315948e51082c6','__ugt_r_5bc7bec386670e537783'].map(prefix=>'/'+prefix+'/_next/static/chunks/main.js');
let stale=true;
const server=createServer((req,res)=>{
 const worker=req.url==='/sw.js',asset=paths.includes(req.url);
 const value=worker?(stale?"self.addEventListener('fetch',e=>e.respondWith(fetch(e.request)))":source):asset?JSON.stringify(req.url):'<title>Local fixture</title>';
 res.writeHead(200,{'Content-Type':worker||asset?'application/javascript':'text/html','Cache-Control':asset?'public, max-age=31536000, immutable':'no-store','Content-Length':Buffer.byteLength(value)});
 res.end(value);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.UGT_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{
  await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
  await navigator.serviceWorker.ready;
  localStorage.setItem('cart-fixture','saved');
  sessionStorage.setItem('payment-fixture','pending');
 });
 await page.reload();
 stale=false;
 await page.evaluate(async()=>{
  if(!navigator.serviceWorker.controller)throw Error('No previous controller');
  await (await navigator.serviceWorker.ready).update();
 });
 await page.waitForFunction(async()=>!!(await navigator.serviceWorker.ready).waiting);
 await page.evaluate(async()=>{
  const registration=await navigator.serviceWorker.ready;
  const changed=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',()=>resolve(true),{once:true}));
  registration.waiting.postMessage({type:'SKIP_WAITING'});
  await changed;
 });
 const online=await page.evaluate(async urls=>{const results=[]; for(const url of urls)results.push(await (await fetch(url)).json()); return results},paths);
 assert.deepEqual(online,paths);
 await page.waitForFunction(async urls=>(await Promise.all(urls.map(url=>caches.match(url)))).every(Boolean),paths);
 const result=await page.evaluate(async()=>{
  for(const path of ['/api/bookings/status','/checkout','/cart','/account','/book/status?ref=test'])await fetch(path);
  return {cart:localStorage.getItem('cart-fixture'),payment:sessionStorage.getItem('payment-fixture'),entries:(await caches.keys()).length};
 });
 assert.equal(result.cart,'saved');assert.equal(result.payment,'pending');
 await page.context().setOffline(true);
 const offline=await page.evaluate(async urls=>Promise.all(urls.map(async url=>(await fetch(url,{cache:'no-store'})).json())),paths);
 assert.deepEqual(offline,paths);
 const privateCache=await page.evaluate(async()=>Promise.all(['/api/bookings/status','/checkout','/cart','/account','/book/status?ref=test'].map(async path=>!!await caches.match(path))));
 assert(!privateCache.some(Boolean));
 console.log('PASS browser upgrade, separate pinned assets offline, no private cache writes, synthetic storage preserved');
}finally{await browser.close();server.close()}
