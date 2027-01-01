import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {ABOUT_RELEASE,withAboutRenderer} from '../about-renderer-routing.mjs';
const id=ABOUT_RELEASE,origin='https://urbangangtour.co.ke',prefix='/_ugt_about_r'+id;
assert.match(id,/^[a-f0-9]{20}$/);
const published={title:'Synthetic owner title',summary:'Synthetic owner summary',body:['Synthetic owner body <unsafe> — Kiswahili'],image:'/assets/approved.webp',faqs:[{question:'Synthetic question?',answer:'Synthetic answer'}]};
const seo={title:'Synthetic SEO title',description:'Synthetic SEO description'};
const mf=new Miniflare(convertV4MiniflareOptions({
 name:'about-real-renderer-check',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 modules:true,scriptPath:resolve('.open-next/about-output/about-renderer.js'),
 assets:{directory:resolve('.open-next/about-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
 outboundService:async()=>{throw Error('Provider network forbidden')}
}));
let scenario='published',calls=0;
const query=async(sql,args)=>{calls++;assert.equal(sql,'SELECT (SELECT published FROM website_pages WHERE path=$1) AS published, (SELECT value FROM settings WHERE key=$2) AS seo');assert.deepEqual(args,['/about','seo:/about']);if(scenario==='unavailable')throw Error('synthetic database outage');return [{published:scenario==='default'?null:published,seo:scenario==='default'?null:seo}]};
const live={fetch:req=>new Response('retained:'+new URL(req.url).pathname)};
const stage=withAboutRenderer(live,()=>query,{enabled:false,id}),main=withAboutRenderer(live,()=>query,{enabled:true,id,timeout:4500});
const env={ABOUT_RENDERER:{async fetch(r){
 for(const h of ['cookie','authorization','accept-language','rsc'])assert(!r.headers.has(h));
 return mf.dispatchFetch(r.url,{method:r.method,headers:r.headers,...(r.method==='POST'?{body:await r.arrayBuffer()}:{})});
}}};
const read=(worker,path,headers={})=>worker.fetch(new Request(origin+path,{headers}),env,{});
try{
 assert.equal(await (await read(stage,'/about')).text(),'retained:/about');assert.equal(calls,0);
 const urls=new Set();
 for(const mode of ['published','default']){
  scenario=mode;
  for(const locale of ['en-KE','sw-KE']){
   const r=await read(main,'/about',{cookie:'private=must-not-forward; locale='+locale,'accept-language':locale,rsc:'1'});
   const body=await r.text();
   assert.equal(r.status,200);assert.equal(r.headers.get('x-ugt-about-renderer'),id);
   assert.match(body,/data-about-release="/);assert.equal((body.match(/<h1(?:\s|>)/g)||[]).length,1);assert(!body.includes('must-not-forward'));
   if(mode==='published'){
    for(const expected of [published.title,published.summary,'Synthetic owner body','&lt;unsafe&gt;',published.image,published.faqs[0].question,published.faqs[0].answer,seo.title,seo.description])assert(body.includes(expected),expected);
    assert(!body.includes('<unsafe>'));
   }else{assert(body.includes('We move'));assert(!body.includes(published.title));assert(!body.includes(seo.title));}
   for(const [,p] of body.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g))urls.add(p);
   console.log(mode,locale,'SSR projection and metadata checked');
  }
 }
 assert(urls.size>5);for(const p of urls){assert(p.startsWith(prefix+'/'),p);const r=await read(stage,p);assert.equal(r.status,200,p);const actual=Buffer.from(await r.arrayBuffer());const expected=await readFile('.open-next/about-assets'+p.slice(prefix.length).replace(/%5B/gi,'[').replace(/%5D/gi,']'));assert.deepEqual(actual,expected,p)}
 console.log(urls.size,'immutable rendered assets exact during stage/rollback');
 scenario='unavailable';assert.equal(await (await read(main,'/about')).text(),'retained:/about');
 for(const p of ['/','/gallery','/events','/shop','/book','/admin','/api/site-data/events'])assert.equal(await (await read(main,p)).text(),'retained:'+p);
 assert.equal((await mf.dispatchFetch(origin+'/about')).status,404);
 assert.equal((await mf.dispatchFetch(origin+'/__ugt-about-render',{method:'POST',headers:{'content-type':'application/json',cookie:'private=hidden'},body:'{}'})).status,404);
 assert.equal((await main.fetch(new Request(origin+'/__ugt-about-render',{method:'POST',body:'{}'}),env,{})).status,404);
 scenario='published';const head=await main.fetch(new Request(origin+'/about',{method:'HEAD'}),env,{});assert.equal(await head.text(),'');assert.equal(head.headers.get('x-ugt-about-renderer'),id);
}finally{await mf.dispose()}
