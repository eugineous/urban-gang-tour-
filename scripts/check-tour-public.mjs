import assert from 'node:assert/strict';
import {tourPublic} from '../tour-public.mjs';

const seen=[];
const worker=tourPublic({
 async fetch(req){
  const {pathname}=new URL(req.url);
  seen.push(pathname);
  if(pathname==='/sitemap.xml')return new Response('<urlset><url><loc>https://urbangangtour.co.ke/news/archive</loc></url><url><loc>https://urbangangtour.co.ke/events</loc></url><url><loc>https://urbangangtour.co.ke/gallery/urban-news</loc></url><url><loc>https://urbangangtour.co.ke/gallery/urban-news/archive</loc></url><url><loc>https://urbangangtour.co.ke/gallery/films</loc></url></urlset>');
  return new Response('upstream');
 },
},'{"id":"/"}');
const get=(path,method='GET')=>worker.fetch(new Request('https://urbangangtour.co.ke'+path,{method}),{},{});
for(const path of ['/news','/news?a=1','/news/slug','/blog/a','/urban-news','/newsroom','/gallery/urban-news','/gallery/urban-news/','/gallery/urban-news?source=archive','/gallery/urban-news/archive','/jobs','/careers','/news-sitemap.xml','/feed.xml','/api/site-data/news-wire','/api/site-data/breaking']){
 const r=await get(path);
 assert.equal(r.status,410,path);
 assert.equal(r.headers.get('X-Robots-Tag'),'noindex');
 assert.equal(await (await get(path,'HEAD')).text(),'');
}
assert.equal((await get('/explore')).headers.get('Location'),'/');
assert.equal((await get('/corrections')).headers.get('Location'),'/book?type=general');
const deletion=await get('/data-deletion');
assert.equal(deletion.status,200);
assert.match(deletion.headers.get('Content-Security-Policy'),/default-src 'none'/);
assert.match(await deletion.text(),/admin@urbangangtour.co.ke/);
assert.equal(await (await get('/data-deletion','HEAD')).text(),'');

assert.deepEqual(await (await get('/manifest.json')).json(),{id:'/'});
for(const job of ['editorial','content-announcements','urban-news']){
 const r=await get('/api/internal/cron/'+job+'/?retry=1','POST');
 assert.equal(r.status,410);
 assert.deepEqual(await r.json(),{error:'retired'});
}
assert.equal(seen.length,0);
for(const job of ['payment-reconcile','ticket-sweeper','email-delivery','magazine','search-console']){
 const r=await get('/api/internal/cron/'+job,'POST');
 assert.equal(await r.text(),'upstream',job);
}
for(const path of ['/api/paystack/webhook','/api/contact','/api/admin/urban-news','/api/orders','/admin','/my-tickets','/gallery','/gallery/films','/gallery/photos','/gallery/urban-newsroom','/magazine','/events','/shop','/book','/newsletters','/api/magazine/download']){
 const r=await get(path,path.startsWith('/api/')?'POST':'GET');
 assert.equal(await r.text(),'upstream',path);
}
const map=await (await get('/sitemap.xml')).text();
assert.ok(map.includes('/events')&&map.includes('/gallery/films')&&!map.includes('/news')&&!map.includes('/gallery/urban-news'));
console.log('Tour retirement and passthrough checks passed');

let time=1000, calls=0;
const limited=tourPublic({fetch:async()=>{
 calls++;
 return calls===1?new Response('failure',{status:503}):new Response('online');
}},null,()=>time);
const read=path=>limited.fetch(new Request('https://urbangangtour.co.ke'+path));
assert.equal((await read('/api/site-data/products')).status,503);
const retry=await read('/api/site-data/products');
assert.equal(retry.status,503);
assert.equal(retry.headers.get('Retry-After'),'15');
assert.equal((await retry.json()).error,'catalog_unavailable');
assert.equal(calls,1);
for(const path of ['/api/site-data/events','/api/orders','/api/site-data/products?variant=2'])assert.equal((await read(path)).status,200);
time+=15000;
for(let i=0;i<2;i++)assert.equal((await read('/api/site-data/products')).status,200);
assert.equal(calls,6);
console.log('Catalogue failure isolation and recovery checks passed');

for(const [type,policy,want] of [
 ['text/html; charset=utf-8','private, no-store','private, no-store, no-transform'],
 ['text/html','public, max-age=60','public, max-age=60, no-transform'],
 ['text/html','no-store, no-transform','no-store, no-transform'],
 ['image/webp','public','public'],
 ['text/x-component','no-store','no-store']
]){
 const handler=tourPublic({fetch:async()=>new Response('unchanged',{headers:{'Content-Type':type,'Cache-Control':policy}})});
 const response=await handler.fetch(new Request('https://urbangangtour.co.ke/account'));
 assert.equal(response.headers.get('Cache-Control'),want);
 assert.equal(await response.text(),'unchanged');
}
console.log('Consent protection preserves private headers, public TTL and assets');

function receiptPrivacy(result,path){
 assert.equal(result.headers.get('Cache-Control'),'private, no-store, no-transform',path);
 assert.equal(result.headers.get('Referrer-Policy'),'no-referrer',path);
 assert.equal(result.headers.get('Cloudflare-CDN-Cache-Control'),'no-store',path);
 assert.equal(result.headers.get('X-Robots-Tag'),'noindex, nofollow',path);
}
// Invalid private references and missing receipt cookies are handled locally, never forwarded.
const validRef='B-0123456789AB4CDE8F0123456789ABCD';
for(const path of ['/book/status?ref=B-EXAMPLE','/book/status/?ref=B-EXAMPLE','/book/status?ref='+validRef,'/book/status?ref='+validRef+'&token=test','/book/status?ref='+validRef+'&ref='+validRef]){
 for(const method of ['GET','HEAD']){
  const before=seen.length;
  const result=await get(path,method);
  assert.equal(result.status,401,path);
  receiptPrivacy(result,path);
  assert.match(result.headers.get('Content-Security-Policy'),/default-src 'none'/,path);
  assert.match(result.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/,path);
  const body=await result.text();
  if(method==='HEAD')assert.equal(body,'',path);
  else {
   assert.match(body,/This link has expired or is unavailable/,path);
   assert.ok(!body.includes('B-EXAMPLE')&&!body.includes(validRef),path);
  }
  assert.equal(seen.length,before,path);
 }
}
// Legacy token pages and the status API still reach the retained upstream, which validates tokens.
for(const path of ['/book/status/?token=test','/api/bookings/status?token=test']){
 const before=seen.length;
 const result=await get(path);
 receiptPrivacy(result,path);
 assert.equal(result.status,200,path);
 assert.equal(await result.text(),'upstream',path);
 assert.deepEqual(seen.slice(before),[new URL(path,'https://urbangangtour.co.ke').pathname],path);
}
console.log('Private enquiry responses bypass shared caches; invalid references never reach upstream');

for(const method of ['GET','HEAD']){
 const result=await get('/api/health',method);
 assert.equal(result.headers.get('X-Health-Scope'),'runtime-configuration');
 assert.equal(result.headers.get('Cache-Control'),'no-store');
}
