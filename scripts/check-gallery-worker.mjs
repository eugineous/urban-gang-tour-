import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {GALLERY_RELEASE,GALLERY_PREFIX,withGalleryRenderer} from '../gallery-renderer-routing.mjs';
const origin='https://urbangangtour.co.ke';
let scenario='healthy';
const mf=new Miniflare(convertV4MiniflareOptions({
 name:'gallery-check',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 modules:true,scriptPath:resolve('.open-next/gallery-output/gallery-renderer.js'),
 assets:{directory:resolve('.open-next/gallery-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
 serviceBindings:{LIVE_CATALOGUE:async req=>{
  assert.equal(req.method,'GET');for(const h of ['cookie','authorization','rsc'])assert(!req.headers.has(h));
  const u=new URL(req.url);if(u.pathname==='/api/instagram-library')return new Response(null,{status:503});
  assert.equal(u.pathname,'/api/site-data/gallery');
  if(scenario==='offline')return new Response(null,{status:503});
  return Response.json({ok:true,verified:true,photos:[],next:null});
 }},
 outboundService:async()=>{throw Error('External network not permitted')}
}));
try{
 const live={fetch:async()=>new Response('retained')},stage=withGalleryRenderer(live),main=withGalleryRenderer(live,true),env={GALLERY_RENDERER:{fetch:r=>mf.dispatchFetch(r.url,{method:r.method,headers:r.headers})}};
 assert.equal(await(await stage.fetch(new Request(origin+'/gallery'),env,{})).text(),'retained');
 for(const path of ['/gallery','/gallery?type=events&category=schools&album=lari','/gallery?type=photos','/gallery?type=videos','/gallery/nairobi-choirs','/gallery/school-lari']){
  const r=await main.fetch(new Request(origin+path,{headers:{cookie:'fixture=private',authorization:'Bearer test',rsc:'1'}}),env,{});
  const body=await r.text();assert.equal(r.status,200,path);assert.equal(r.headers.get('x-ugt-gallery-renderer'),GALLERY_RELEASE,path);
  assert(body.includes('data-gallery-release="'+GALLERY_RELEASE+'"'));assert(!body.includes('fixture=private'));
  if(path==='/gallery')assert(body.includes('Latest recorded events'));
  if(path.includes('category=schools')){assert(body.includes('school-lari'));assert(!body.includes('data-archive-link="machakos-campus"'));}
  if(path==='/gallery/nairobi-choirs'){assert(body.includes('9 Apr 2023'));assert(body.includes('https://urbangangtour.co.ke/gallery/nairobi-choirs'));}
  const assets=new Set([...body.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g)].map(m=>m[1]));assert(assets.size>5,path);
  for(const p of assets){assert(p.startsWith(GALLERY_PREFIX+'/'));const res=await stage.fetch(new Request(origin+p),env,{});assert.equal(res.status,200,p);assert.deepEqual(Buffer.from(await res.arrayBuffer()),await readFile('.open-next/gallery-assets'+p.slice(GALLERY_PREFIX.length).replace(/%5B/gi,'[').replace(/%5D/gi,']')));}
  console.log(path,assets.size,'immutable assets verified');
 }
 scenario='offline';const off=await main.fetch(new Request(origin+'/gallery'),env,{});assert.equal(off.headers.get('x-ugt-gallery-renderer'),GALLERY_RELEASE);const body=await off.text();assert(body.includes('data-photo-state="unavailable"'));assert(body.includes('Latest recorded events'));
 for(const path of ['/','/events','/shop','/school-photos','/admin','/api/site-data/gallery-engagement','/gallery/urban-news','/_next/static/old.js'])assert.equal(await(await main.fetch(new Request(origin+path),env,{})).text(),'retained');
 const head=await main.fetch(new Request(origin+'/gallery/school-lari',{method:'HEAD'}),env,{});assert.equal(await head.text(),'');assert.equal(head.headers.get('x-ugt-gallery-renderer'),GALLERY_RELEASE);
 assert.equal((await mf.dispatchFetch(origin+'/gallery',{method:'POST'})).status,404);assert.equal((await mf.dispatchFetch(origin+'/gallery',{headers:{cookie:'private=1'}})).status,404);
}finally{await mf.dispose()}
