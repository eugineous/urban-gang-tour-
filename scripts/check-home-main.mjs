// Load all staged main modules unmodified. Only the service edges are isolated.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {homePrefix} from '../home-renderer-routing.mjs';

const root=process.argv[2],origin='https://urbangangtour.co.ke';
const id=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE,prefix=homePrefix(id);
assert(prefix);
const files=(await readdir(root,{recursive:true})).filter(x=>/\.m?js$/.test(x)&&x!=='worker.js');
const modules=await Promise.all(['worker.js',...files].map(async path=>({path,type:'ESModule',contents:await readFile(join(root,path),'utf8')})));
const old='0c7a33ff732acb677f6c',next='5bc7bec386670e537783';
const stagedRoot=process.argv[3];
const staged=stagedRoot?await Promise.all(modules.map(async m=>({...m,contents:await readFile(join(stagedRoot,m.path),'utf8')}))):null;
const previous=staged?'4ed72b88912f2b37f9da':process.env.PREVIOUS_HOME_RELEASE;
const first='78d0a307c5b1a8140087';
if(previous)assert(homePrefix(previous)&&previous!==id);
let down=false;
const page=(text,headers={})=>new Response('<html><head></head><body>'+text+'</body></html>',{headers:{'Content-Type':'text/html',...headers}});
const asset=value=>new Response(value,{headers:{'Content-Type':'text/javascript'}});
const options=enabled=>convertV4MiniflareOptions({
 name:'home-boundary',modules:staged&&enabled==='false'?staged:modules,compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 bindings:{UGT_HOME_RENDERER_RELEASE:staged?first:previous||id,UGT_HOME_RENDERER_ENABLED:previous?'true':enabled,
  ...(!staged&&previous?{UGT_HOME_RENDERER_NEXT_RELEASE:id,UGT_HOME_RENDERER_NEXT_ENABLED:enabled}:{}),UGT_PROGRAMME_RENDERER_RELEASE:old,UGT_PROGRAMME_RENDERER_NEXT_RELEASE:next,UGT_PROGRAMME_RENDERER_ENABLED:'true',UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'true'},
 serviceBindings:{
  FRONT_RENDERER:async()=>page('retained-home'),
  PROGRAMME_RENDERER:async()=>asset('prior'),
  PROGRAMME_RENDERER_NEXT:async()=>asset('next'),
  ...(staged?{HOME_RENDERER:async()=>asset('first-home')}:{}),
  ...(previous?{[staged?'HOME_RENDERER_NEXT':'HOME_RENDERER']:async req=>req.url.includes('_next/static/')?asset('previous-home'):page('retained-home',{'x-ugt-home-renderer':previous})}:{}),
  [staged?'HOME_RENDERER_CURRENT':previous?'HOME_RENDERER_NEXT':'HOME_RENDERER']:async req=>{
   for(const h of ['cookie','authorization','rsc','next-url'])assert(!req.headers.has(h));
   assert(!new URL(req.url).search);
   if(req.url.includes('_next/static/'))return asset('pinned');
   return down?new Response(null,{status:503}):page('candidate-home',{'x-ugt-home-renderer':id});
  }
 },outboundService:async()=>{throw Error('Unexpected network call')}
});
const main=new Miniflare(options('false'));
try{
 for(const mode of ['stage','active','unavailable','rollback']){
  if(mode==='active'||mode==='rollback')await main.setOptions(options(String(mode==='active')));
  down=mode==='unavailable';
  const get=(path,method='GET')=>main.dispatchFetch(origin+path,{method,headers:{Cookie:'private=fixture',Authorization:'Bearer fixture',RSC:'1'}});
  if(staged){
   const sw=await get('/sw.js');
   assert.equal(sw.status,200);
   assert.match(await sw.text(),['active','unavailable'].includes(mode)?/ugt-tour-shell-v19/:/ugt-tour-shell-v18/);
  }
  const res=await get('/?_rsc=test&source=fixture'),html=await res.text();
  assert.equal(res.status,200);
  assert(html.includes(mode==='active'?'candidate-home':'retained-home'),mode);
  assert.equal(res.headers.get('x-ugt-home-renderer'),mode==='active'?id:previous||null);
  assert.equal(res.headers.get('set-cookie'),null);
  assert.match(res.headers.get('cache-control'),/no-transform/);
  assert.equal((await get('/','HEAD')).status,200);
  for(const [namespace,expect] of [[prefix,'pinned'],['/__ugt_r_'+old,'prior'],['/__ugt_r_'+next,'next']])
   assert.equal(await (await get(namespace+'/_next/static/sample.js')).text(),expect);
  if(staged)assert.equal(await (await get(homePrefix(first)+'/_next/static/sample.js')).text(),'first-home');
  if(previous)assert.equal(await (await get(homePrefix(previous)+'/_next/static/sample.js')).text(),'previous-home');
  assert((await (await get('/book')).text()).includes('retained-home'));
  console.log('passed',mode,modules.length,'retained and candidate modules');
 }
}finally{await main.dispose()}
