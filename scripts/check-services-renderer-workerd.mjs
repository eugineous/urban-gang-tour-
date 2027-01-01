import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {servicesRendererPaths,withServicesRenderer} from '../services-renderer-routing.mjs';
const base='https://urbangangtour.co.ke',release=process.env.UGT_SERVICES_RENDERER_RELEASE,prefix='/__ugt_r_'+release;
assert.match(release||'',/^[a-f0-9]{20}$/);
const mf=new Miniflare(convertV4MiniflareOptions({name:'services-local',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],modules:true,scriptPath:resolve('.open-next/services-output/services-renderer.js'),bindings:{UGT_SERVICES_RENDERER_RELEASE:release},assets:{directory:resolve('.open-next/services-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},outboundService:async()=>{throw Error('External network prohibited')}}));
const get=(p,opts)=>mf.dispatchFetch(base+p,opts);
const refs=new Set(),publicResources=new Set();
try{
 for(const page of servicesRendererPaths){
  const r=await get(page,{headers:{Cookie:'fixture-only',Authorization:'Bearer fixture',RSC:'1','Next-Router-Prefetch':'1'}});assert.equal(r.status,200,page);assert.equal(r.headers.get('x-ugt-services-renderer'),release);assert.equal(r.headers.get('set-cookie'),null);assert.match(r.headers.get('content-type'),/^text\/html/);const html=await r.text();
  assert(html.includes('Urban Gang Tour'));assert(html.includes('Brand promotion'));assert(html.includes('/book?type=partnership&amp;role=brand#booking-enquiry'));
  assert(!/href="\/(news|editorial-policy|advertise)(?:["?/])/.test(html),'retired action');
  for(const m of html.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g)){assert(m[1].startsWith(prefix+'/_next/static/'),m[1]);refs.add(m[1])}
  for(const m of html.matchAll(/(?:src|href)="((?:\/assets\/|\/fonts\/|\/media-library\/|\/favicon|\/icon-)[^"?]+)"/g))publicResources.add(m[1]);
  const head=await get(page,{method:'HEAD'});assert.equal(head.status,200);assert.equal((await head.text()).length,0);
  console.log('PASS actual Workerd document and release marker',page)
 }
 assert(refs.size>10,refs.size);
 for(const path of refs){const r=await get(path);assert.equal(r.status,200,path);assert(!/text\/html/.test(r.headers.get('content-type')||''));assert.deepEqual(Buffer.from(await r.arrayBuffer()),await readFile(resolve('.open-next/services-assets'+decodeURIComponent(path.slice(prefix.length)))),path)}
 for(const p of ['/admin','/api/health','/book','/shop','/events','/gallery','/magazine','/magazine/library','/author/eugine-micah','/author/lucy-ogunde','/about','/experiences/schools','/partnerships/private','/media/private','/__ugt_front/_next/static/old.js',prefix+'/_next/static/nope.js'])assert.equal((await get(p)).status,404,p);
 const old=[],forwarded=[];const retained={fetch:async req=>{old.push(req.url);return new Response('retained',{headers:{'content-type':'text/html'}})}};
 const main=withServicesRenderer(retained,{id:release}),activeMain=withServicesRenderer(retained,{id:release,enabled:true});
 const env={UGT_SERVICES_RENDERER_RELEASE:release,SERVICES_RENDERER:{fetch:async req=>{forwarded.push({url:req.url,headers:Object.fromEntries(req.headers)});return mf.dispatchFetch(req.url,{method:req.method,headers:req.headers})}}};
 for(const page of servicesRendererPaths){assert.equal(await(await main.fetch(new Request(base+page),env,{})).text(),'retained');const result=await activeMain.fetch(new Request(base+page+'?_rsc=fixture',{headers:{Cookie:'fixture-only',Authorization:'Bearer fixture',RSC:'1'}}),{...env,UGT_SERVICES_RENDERER_ENABLED:'true'},{});assert.equal(result.headers.get('x-ugt-services-renderer'),release);assert.deepEqual(forwarded.at(-1).headers,{accept:'text/html'});assert.equal(new URL(forwarded.at(-1).url).search,'')}
 const first=[...refs][0];assert.equal((await main.fetch(new Request(base+first),env,{})).status,200);
 console.log('PASS actual candidate assets',refs.size,'old/dynamic/protected routes isolated; default-off, active document + rollback assets preserve boundaries');
 console.log('Public resources for exact deployment verification',JSON.stringify([...publicResources]));
}finally{await mf.dispose()}
