// Isolated two-generation retained boundary integration, not a production test.
// Requires exact retained boundary staged with generation-2 helper and actual
// old/new candidate Workerd modules + original immutable asset directories.
// All external network and writes are forbidden; underlying main is a sentinel
// fetch for boundary pass-through, not a fabricated actual main SSR assertion.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {programmeAssetPrefix} from '../programme-renderer-routing.mjs';

const origin='https://urbangangtour.co.ke';
const oldRelease='0c7a33ff732acb677f6c';
const nextRelease=required('UGT_PROGRAMME_RENDERER_NEXT_RELEASE');
assert.match(nextRelease,/^[a-f0-9]{20}$/);assert.notEqual(nextRelease,oldRelease);
const oldPrefix=programmeAssetPrefix(oldRelease),nextPrefix=programmeAssetPrefix(nextRelease);
function required(name){const value=process.env[name];assert(value,'Missing '+name);return value;}
async function verifiedFile(path,digest){
 const file=resolve(required(path)),expected=required(digest);
 assert.match(expected,/^[a-f0-9]{64}$/);
 assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),expected,file);
 return file;
}
const boundary=await verifiedFile('UGT_RETAINED_PROGRAMME_MAIN','UGT_RETAINED_PROGRAMME_MAIN_SHA256');
const {tourPublic}=await import(pathToFileURL(boundary).href);
assert.equal(typeof tourPublic,'function');
const oldModule=await verifiedFile('UGT_PROGRAMME_OLD_MODULE','UGT_PROGRAMME_OLD_MODULE_SHA256');
const nextModule=await verifiedFile('UGT_PROGRAMME_NEXT_MODULE','UGT_PROGRAMME_NEXT_MODULE_SHA256');
const oldAssets=resolve(required('UGT_PROGRAMME_OLD_ASSETS')),nextAssets=resolve(required('UGT_PROGRAMME_NEXT_ASSETS'));
assert.notEqual(oldModule,nextModule);assert.notEqual(oldAssets,nextAssets);
function candidate(name,release,module,directory){
 return new Miniflare(convertV4MiniflareOptions({
  name,compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
  modules:true,scriptPath:module,bindings:{UGT_PROGRAMME_RENDERER_RELEASE:release},
  assets:{directory,binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
  outboundService:async()=>{throw Error('External network forbidden in isolated integration')},
 }));
}
const old=candidate('programme-retained-old',oldRelease,oldModule,oldAssets);
const next=candidate('programme-retained-next',nextRelease,nextModule,nextAssets);
const calls=[];
function record(target,request){
 calls.push({target,path:new URL(request.url).pathname,search:new URL(request.url).search,headers:Object.fromEntries(request.headers),method:request.method});
}
const priorMain={fetch:async req=>{record('main',req);return new Response('prior-main-sentinel',{headers:{'Content-Type':'text/html','Cache-Control':'private, no-store'}})}};
const worker=tourPublic(priorMain);
function bind(target,mf){return {fetch:async req=>{record(target,req);return mf.dispatchFetch(req.url,{method:req.method,headers:req.headers})}};}
const env={
 UGT_PROGRAMME_RENDERER_RELEASE:oldRelease, UGT_PROGRAMME_RENDERER_ENABLED:'true',PROGRAMME_RENDERER:bind('old',old),
 UGT_PROGRAMME_RENDERER_NEXT_RELEASE:nextRelease, UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'false',PROGRAMME_RENDERER_NEXT:bind('next',next),
};
const promoted={...env,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'true'};
const rolledBack={...promoted,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'false'};
const disabled={...rolledBack,UGT_PROGRAMME_RENDERER_ENABLED:'false'};
const privateFlight={Cookie:'fixture-only',Authorization:'Bearer fixture',RSC:'1','Next-Router-State-Tree':'old','Next-Router-Prefetch':'1','Next-Router-Segment-Prefetch':'old','Next-Url':'/old',Accept:'text/x-component'};
const request=(path,headers={},config=env,method='GET')=>worker.fetch(new Request(origin+path,{method,headers}),config,{});
function cleanCall(target){const call=calls.at(-1);assert.equal(call.target,target);assert.equal(call.search,'');assert.deepEqual(call.headers,{accept:'text/html'});}
async function document(path,config,target,release){
 const r=await request(path+'?_rsc=fixture&private=strip',privateFlight,config);
 assert.equal(r.status,200,path);assert.equal(r.headers.get('x-ugt-programme-renderer'),release);
 assert.equal(r.headers.get('set-cookie'),null);assert.equal(r.headers.get('location'),null);
 assert.match(r.headers.get('content-type'),/^text\/html/);
 assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('cache-control'),/no-transform/);
 cleanCall(target);
 const html=await r.text();assert(html.includes('Urban Gang Tour'));assert(!html.includes('fixture-only'));
 const prefix=programmeAssetPrefix(release);
 const assets=[...new Set([...html.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g)].map(m=>m[1]))];
 assert(assets.length>10,path);for(const asset of assets)assert(asset.startsWith(prefix+'/_next/static/'),asset);
 const head=await request(path,privateFlight,config,'HEAD');assert.equal(head.status,200);assert.equal(head.headers.get('x-ugt-programme-renderer'),release);assert.equal((await head.text()).length,0);cleanCall(target);
 const samples=[assets.find(p=>p.endsWith('.css')),assets.find(p=>p.endsWith('.js'))];assert(samples.every(Boolean),path);return samples;
}
async function immutable(path,config,target,prefix,directory){
 const r=await request(path+'?secret=strip',{Cookie:'fixture-only',Authorization:'Bearer fixture'},config);
 assert.equal(r.status,200,path);assert.equal(r.headers.get('set-cookie'),null);assert.equal(r.headers.get('clear-site-data'),null);assert.equal(r.headers.get('location'),null);
 assert(!/text\/html|text\/x-component/.test(r.headers.get('content-type')||''));
 const call=calls.at(-1);assert.equal(call.target,target);assert.equal(call.search,'');assert.equal(call.headers.cookie,undefined);assert.equal(call.headers.authorization,undefined);
 const filename=resolve(directory,'.'+decodeURIComponent(path.slice(prefix.length)));assert(filename.startsWith(directory+sep));
 assert.deepEqual(Buffer.from(await r.arrayBuffer()),await readFile(filename),path);
}
async function main(path,config,headers={},expectedSearch,flightRemoved=false){
 const r=await request(path,headers,config);assert.equal(await r.text(),'prior-main-sentinel',path);
 const call=calls.at(-1);assert.equal(call.target,'main');if(expectedSearch!==undefined)assert.equal(call.search,expectedSearch);
 if(flightRemoved){assert.equal(call.headers.rsc,undefined);assert.equal(call.headers['next-router-state-tree'],undefined);assert.equal(call.headers.accept,'text/html');assert.equal(call.headers.cookie,'fixture-only');}
}
try{
 const priorSamples=await document('/experiences/schools',env,'old',oldRelease);
 const beforeStage=calls.length;await main('/experiences/campus',env);assert.equal(calls.length,beforeStage+1);
 // Discover new asset samples from the actual staged private candidate directly,
 // so staging can prove exact assets BEFORE public HTML promotion.
 const stagedDirect=await next.dispatchFetch(origin+'/experiences/campus');
 assert.equal(stagedDirect.status,200);assert.equal(stagedDirect.headers.get('x-ugt-programme-renderer'),nextRelease);
 const stagedHtml=await stagedDirect.text(),stagedPaths=[...new Set([...stagedHtml.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g)].map(m=>m[1]))];
 const nextSamples=[stagedPaths.find(p=>p.endsWith('.css')),stagedPaths.find(p=>p.endsWith('.js'))];assert(nextSamples.every(Boolean));
 for(const [phase,config] of [['stage',env],['promote',promoted],['rollback',rolledBack],['both off',disabled]]){
  for(const p of priorSamples)await immutable(p,config,'old',oldPrefix,oldAssets);
  for(const p of nextSamples)await immutable(p,config,'next',nextPrefix,nextAssets);
  if(phase==='promote'){
   await document('/experiences/schools',config,'next',nextRelease);
   await document('/experiences/campus',config,'next',nextRelease);
  }else if(phase==='both off'){await main('/experiences/schools',config);await main('/experiences/campus',config);}
  else{await document('/experiences/schools',config,'old',oldRelease);await main('/experiences/campus',config);}
  for(const path of ['/book','/shop','/events','/admin','/checkout','/api/admin','/experiences/not-listed','/experiences/schools/private','/_next/static/old.js','/__ugt_front/_next/static/old.js','/__ugt_shop/_next/static/old.js'])
   await main(path,config);
  console.log('PASS',phase,'document routing and both exact CSS/JS asset bytes');
 }
 // Inject transport failure without altering real modules or using real traffic.
 const unavailableNext={...promoted,PROGRAMME_RENDERER_NEXT:{fetch:async r=>{record('failed-next',r);return new Response(null,{status:503})}}};
 await document('/experiences/schools',unavailableNext,'old',oldRelease);
 await main('/experiences/campus?_rsc=old&keep=1',unavailableNext,privateFlight,'?keep=1',true);
 const wrongMarker={...promoted,PROGRAMME_RENDERER_NEXT:{fetch:async r=>{record('failed-next',r);return new Response('wrong generation',{headers:{'Content-Type':'text/html','X-UGT-Programme-Renderer':oldRelease}})}}};
 await document('/experiences/schools',wrongMarker,'old',oldRelease);
 const failedAsset=await request(nextSamples[0],{},unavailableNext);assert.equal(failedAsset.status,503);assert.equal(failedAsset.body,null);
 const collision={...promoted,UGT_PROGRAMME_RENDERER_NEXT_RELEASE:oldRelease};
 await immutable(priorSamples[0],collision,'old',oldPrefix,oldAssets);
 await document('/experiences/schools',collision,'old',oldRelease);
 console.log('PASS fail-safe fallback, collision guard, credential/flight stripping; both actual Workerd generations and exact retained boundary fixture');
}finally{await Promise.all([old.dispose(),next.dispose()]);}
