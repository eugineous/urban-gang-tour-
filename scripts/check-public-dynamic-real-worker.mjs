import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {PUBLIC_DYNAMIC_RELEASE,withPublicDynamicRenderer} from '../public-dynamic-renderer-routing.mjs';
import {MAGAZINE_SQL} from '../public-dynamic-projection.mjs';
const id=PUBLIC_DYNAMIC_RELEASE,origin='https://urbangangtour.co.ke',prefix='/_ugt_public_dynamic_r'+id;
assert.match(id,/^[a-f0-9]{20}$/);
const paths=['/author/eugine-micah','/author/lucy-ogunde','/magazine'];
const host={title:'Synthetic owner biography',summary:'Synthetic owner summary',body:['Synthetic published body — <escape me>'],image:'/assets/approved.webp',faqs:[]};
const seo={title:'Synthetic owner SEO',description:'Synthetic owner SEO summary'};
const credit={id:'public-1',slug:'approved-event',kind:'school',name:'Synthetic credited event',status:'completed',eventDate:'2026-12-01',dateLabel:'December 1',venue:'Public venue',city:'Nairobi',description:'Eugine Micah and Lucy Ogunde',priority:1,sellable:false,onlineCheckoutAvailable:false,private:'NEVER_RENDER_PRIVATE'};
const issue={id:'2026-12',title:'Synthetic issue title',price_kes:523,headline:'Synthetic public issue headline',image_src:'/assets/cover.webp',has_slide:true,page_count:8};
const mf=new Miniflare(convertV4MiniflareOptions({
 name:'public-dynamic-real-check',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 modules:true,scriptPath:resolve('.open-next/public-dynamic-output/public-dynamic-renderer.js'),
 assets:{directory:resolve('.open-next/public-dynamic-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
 outboundService:async()=>{throw Error('No actual provider calls')}
}));
let mode='published',eventFailure=false,calls=0;
const query=async(sql,args)=>{calls++;if(mode==='unavailable')throw Error('synthetic DB unavailable');if(sql===MAGAZINE_SQL){assert.deepEqual(args,[]);return mode==='default'?[]:[issue]}assert.equal(sql,'SELECT (SELECT published FROM website_pages WHERE path=$1) AS published, (SELECT value FROM settings WHERE key=$2) AS seo');assert(paths.slice(0,2).includes(args[0]));assert.equal(args[1],'seo:'+args[0]);return [{published:mode==='default'?null:{...host,title:host.title+' '+args[0].split('/').pop()},seo:mode==='default'?null:seo}]};
const live={fetch(req){const p=new URL(req.url).pathname;if(p==='/api/site-data/events'){assert(!req.headers.has('cookie'));assert(!req.headers.has('authorization'));return eventFailure?new Response(null,{status:503}):Response.json({ok:true,events:[credit]})}return new Response('retained:'+p)}};
const stage=withPublicDynamicRenderer(live,()=>query,{enabled:false,id}),active=withPublicDynamicRenderer(live,()=>query,{enabled:true,id});
const env={PUBLIC_DYNAMIC_RENDERER:{async fetch(r){for(const h of ['cookie','authorization','accept-language','rsc'])assert(!r.headers.has(h));return mf.dispatchFetch(r.url,{method:r.method,headers:r.headers,...(r.method==='POST'?{body:await r.arrayBuffer()}:{})})}}};
const read=(worker,path,headers={})=>worker.fetch(new Request(origin+path,{headers}),env,{});
try{
 const urls=new Set();
 for(const path of paths)assert.equal(await(await read(stage,path)).text(),'retained:'+path);assert.equal(calls,0);
 for(const scenario of ['published','default']){
  mode=scenario;
  for(const path of paths)for(const lang of ['en-KE','sw-KE']){
   const r=await read(active,path,{cookie:'fixture=NEVER_RENDER_PRIVATE','accept-language':lang,rsc:'1'});
   const body=await r.text();assert.equal(r.status,200,path);assert.equal(r.headers.get('x-ugt-public-dynamic-renderer'),id,path);assert(body.includes('data-public-dynamic-path="'+path+'"'));assert.equal((body.match(/<h1(?:\s|>)/g)||[]).length,1,path);assert(!body.includes('NEVER_RENDER_PRIVATE'));
   if(path==='/magazine'){
    assert(body.includes('/magazine/library'));if(mode==='published'){for(const x of ['Synthetic public issue headline','KES 523','/magazine/2026-12','/api/magazine/2026-12/slides/1'])assert(body.includes(x),x)}
    else{assert(body.includes('No issue is available'));assert(!body.includes('KES 523'))}
   }else{
    assert(body.includes('Synthetic credited event'));assert(body.includes('/events/approved-event'));
    if(mode==='published'){for(const x of [host.title+' '+path.split('/').pop(),host.summary,'Synthetic published body','&lt;escape me&gt;',seo.title,seo.description])assert(body.includes(x),x);assert(!body.includes('<escape me>'))}
    else assert(!body.includes(host.title));
   }
   for(const [,p] of body.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g))urls.add(p);
   console.log(scenario,path,lang,'actual isolated Next SSR checked');
  }
 }
 assert(urls.size>5);for(const p of urls){assert(p.startsWith(prefix+'/'),p);const r=await read(stage,p);assert.equal(r.status,200,p);assert.deepEqual(Buffer.from(await r.arrayBuffer()),await readFile('.open-next/public-dynamic-assets'+p.slice(prefix.length).replace(/%5B/gi,'[').replace(/%5D/gi,']')),p)}
 console.log(urls.size,'immutable rendered assets exact during stage/rollback');
 mode='unavailable';for(const p of paths)assert.equal(await(await read(active,p)).text(),'retained:'+p);
 mode='published';eventFailure=true;for(const p of paths.slice(0,2))assert.equal(await(await read(active,p)).text(),'retained:'+p);eventFailure=false;
 for(const p of ['/','/about','/gallery','/events','/shop','/book','/admin','/magazine/library','/magazine/2026-12','/api/magazine/2026-12/slides/1','/checkout','/author/unknown'])assert.equal(await(await read(active,p)).text(),'retained:'+p);
 assert.equal((await mf.dispatchFetch(origin+'/magazine')).status,404);
 assert.equal((await active.fetch(new Request(origin+'/__ugt-public-dynamic-render',{method:'POST',body:'{}'}),env,{})).status,404);
 const head=await active.fetch(new Request(origin+'/magazine',{method:'HEAD'}),env,{});assert.equal(await head.text(),'');assert.equal(head.headers.get('x-ugt-public-dynamic-renderer'),id);
}finally{await mf.dispose()}
