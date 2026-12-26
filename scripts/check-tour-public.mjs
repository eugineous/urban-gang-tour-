import assert from 'node:assert/strict';
import {tourPublic} from '../tour-public.mjs';

const seen=[];
const worker=tourPublic({
 async fetch(req){
  const {pathname}=new URL(req.url);
  seen.push(pathname);
  if(pathname==='/sitemap.xml')return new Response('<urlset><url><loc>https://urbangangtour.co.ke/news/archive</loc></url><url><loc>https://urbangangtour.co.ke/events</loc></url></urlset>');
  return new Response('upstream');
 },
},'{"id":"/"}');
const get=(path,method='GET')=>worker.fetch(new Request('https://urbangangtour.co.ke'+path,{method}),{},{});
for(const path of ['/news','/news?a=1','/news/slug','/blog/a','/urban-news','/news-sitemap.xml','/feed.xml','/api/site-data/news-wire']){
 const r=await get(path);
 assert.equal(r.status,410,path);
 assert.equal(r.headers.get('X-Robots-Tag'),'noindex');
 assert.equal(await (await get(path,'HEAD')).text(),'');
}
assert.equal((await get('/explore')).headers.get('Location'),'/');
assert.deepEqual(await (await get('/manifest.json')).json(),{id:'/'});
assert.equal(seen.length,0);
for(const path of ['/api/paystack/webhook','/api/contact','/api/admin/urban-news','/api/orders','/admin','/my-tickets','/gallery','/events','/shop','/book','/newsletters','/api/magazine/download']){
 const r=await get(path,path.startsWith('/api/')?'POST':'GET');
 assert.equal(await r.text(),'upstream',path);
}
const map=await (await get('/sitemap.xml')).text();
assert.ok(map.includes('/events')&&!map.includes('/news'));
console.log('Tour retirement and passthrough checks passed');
