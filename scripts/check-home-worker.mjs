import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {homePrefix} from '../home-renderer-routing.mjs';

const id=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE,prefix=homePrefix(id);
assert(prefix);
const origin='https://urbangangtour.co.ke';
const docs=Object.fromEntries(await Promise.all(['events','products'].map(async key=>
 [key,JSON.parse(await readFile(process.argv[2]+'-'+key,'utf8'))])));
let scenario='healthy';
const mf=new Miniflare(convertV4MiniflareOptions({
 name:'home-check',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 modules:true,scriptPath:resolve('.open-next/home-output/home-renderer.js'),
 bindings:{UGT_HOME_RENDERER_RELEASE:id},
 assets:{directory:resolve('.open-next/home-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
 serviceBindings:{LIVE_CATALOGUE:async req=>{
  const key=req.url.split('/').pop();
  assert.equal(req.url,origin+'/api/site-data/'+key);assert.equal(req.method,'GET');
  for(const name of ['cookie','authorization','rsc'])assert(!req.headers.has(name));
  if(scenario==='offline'||scenario==='partial'&&key==='products')return new Response(null,{status:503});
  if(scenario==='empty')return Response.json({ok:true,[key]:[]});
  if(scenario==='upcoming'&&key==='events')return Response.json({ok:true,events:[{...docs.events.events[0],status:'announced',eventDate:'2099-01-01'}]});
  return Response.json(docs[key]);
 }},
 outboundService:async()=>{throw Error('No network permitted')}
}));
try{
 for(scenario of ['healthy','empty','upcoming','partial','offline']){
  const r=await mf.dispatchFetch(origin+'/?_rsc=test',{headers:{cookie:'fixture=private',authorization:'Bearer test',rsc:'1'}});
  const html=await r.text();
  if(['offline','partial'].includes(scenario)){assert.equal(r.status,503);continue}
  assert.equal(r.status,200,scenario);assert.equal(r.headers.get('x-ugt-home-renderer'),id);
  assert(html.includes('Live shows across Kenya'));assert(!html.includes('fixture=private'));
  if(scenario==='upcoming')assert(html.includes('See upcoming events'));
  if(scenario==='empty')assert(html.includes('Browse the gallery'));
  const assets=new Set([...html.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g)].map(m=>m[1]));
  assert(assets.size>5);
  for(const path of assets){
   assert(path.startsWith(prefix+'/'));
   const res=await mf.dispatchFetch(origin+path);
   assert.equal(res.status,200,path);
   assert.deepEqual(Buffer.from(await res.arrayBuffer()),await readFile('.open-next/home-assets'+path.slice(prefix.length)));
  }
  console.log(scenario,assets.size,'assets verified');
 }
 assert.equal((await mf.dispatchFetch(origin+'/book')).status,404);
 assert.equal((await mf.dispatchFetch(origin+'/',{method:'POST'})).status,404);
}finally{await mf.dispose()}
