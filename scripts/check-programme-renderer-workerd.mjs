import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {programmeRendererPaths} from '../programme-renderer-paths.mjs';
const base='https://urbangangtour.co.ke',release=process.env.UGT_PROGRAMME_RENDERER_RELEASE,prefix='/__ugt_r_'+release;
assert.match(release||'',/^[a-f0-9]{20}$/);assert(process.argv[2],'Pass the dry-run compiled module copied inside this project');
const mf=new Miniflare(convertV4MiniflareOptions({name:'programme-local',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],modules:true,scriptPath:resolve(process.argv[2]),bindings:{UGT_PROGRAMME_RENDERER_RELEASE:release},assets:{directory:resolve(process.env.UGT_PROGRAMME_ASSET_DIR||'.open-next/assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},outboundService:async()=>{throw Error('External network prohibited in prototype fixture')}}));
const get=(p,opts)=>mf.dispatchFetch(base+p,opts);const paths=new Set();
try{
 for(const page of programmeRendererPaths){
  const r=await get(page);if(r.status!==200){console.log('candidate response',r.status,Object.fromEntries(r.headers), (await r.clone().text()).slice(0,1000));}assert.equal(r.status,200);assert.equal(r.headers.get('x-ugt-programme-renderer'),release);assert.equal(r.headers.get('set-cookie'),null);assert.match(r.headers.get('content-type'),/^text\/html/);const html=await r.text();
  assert(html.includes('Urban Gang Tour'));const dock=html.match(/<nav[^>]*data-mobile-app-navigation[^>]*>[\s\S]*?<\/nav>/)?.[0];assert(dock, 'candidate programme page must expose native mobile dock');assert(!dock.includes('aria-current="page"'));for(const target of ['/events','/gallery','/','/shop','/book'])assert(dock.includes('href="'+target+'"'),target);for(const m of html.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g)){assert(m[1].startsWith(prefix+'/_next/static/'),m[1]);paths.add(m[1]);}
  const flight=await get(page+'?_rsc=fixture',{headers:{RSC:'1','Next-Router-Prefetch':'1','Accept':'text/x-component','Cookie':'fixture_only=secret','Authorization':'Bearer fixture'}});assert.equal(flight.status,200);assert.match(flight.headers.get('content-type'),/^text\/html/);assert(!((await flight.text()).includes('fixture_only=secret')));
  const head=await get(page,{method:'HEAD'});assert.equal(head.status,200);assert.equal((await head.text()).length,0);
  console.log('PASS actual candidate page, clean RSC-as-document, HEAD',page);
 }
 assert(paths.size>=28,paths.size);
 for(const p of paths){const r=await get(p);assert.equal(r.status,200,p);assert(!/text\/html/.test(r.headers.get('content-type')||''));const actual=Buffer.from(await r.arrayBuffer());const expected=await readFile(resolve('.open-next/assets'+decodeURIComponent(p.slice(prefix.length))));assert.equal(createHash('sha256').update(actual).digest('hex'),createHash('sha256').update(expected).digest('hex'),p);}
 for(const p of ['/api/health','/admin','/checkout','/events','/gallery','/shop','/experiences/unlisted','/experiences/schools/private','/_next/static/invalid.js',prefix+'/_next/static/does-not-exist.js']){const r=await get(p);assert.equal(r.status,404,p)}
 assert.equal((await mf.dispatchFetch('https://other.invalid/experiences')).status,404);
 console.log('PASS exact',paths.size,'actual Workerd assets, prohibited paths fail closed, no provider or database network');
}finally{await mf.dispose()}
