import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tourPublic} from '../tour-public.mjs';
import {ABOUT_ENABLED,ABOUT_RELEASE} from '../about-renderer-routing.mjs';
import {PUBLIC_DYNAMIC_ENABLED,PUBLIC_DYNAMIC_RELEASE} from '../public-dynamic-renderer-routing.mjs';
import {SERVICES_ENABLED,SERVICES_RELEASE} from '../services-renderer-routing.mjs';
const fixtures=JSON.parse(readFileSync(new URL('./composite-public-routing-fixture.json',import.meta.url),'utf8'));
for(const p of ['about-renderer-routing.mjs','public-dynamic-renderer-routing.mjs','services-renderer-routing.mjs','about-projection.mjs','public-dynamic-projection.mjs']){
 assert.equal(readFileSync(p,'utf8'),fixtures[p],p+' exact composite-tested source');
}
assert.equal(ABOUT_ENABLED,false);assert.equal(PUBLIC_DYNAMIC_ENABLED,false);assert.equal(SERVICES_ENABLED,false);
assert.equal(ABOUT_RELEASE,'0cfc4fa03a5eb919beb1');assert.equal(SERVICES_RELEASE,'23fbf614bc045a3db2d5');assert.equal(PUBLIC_DYNAMIC_RELEASE,'9a8eae941ab0162efd29');
const router=readFileSync('tour-public.mjs','utf8'),entry=readFileSync('worker.js','utf8');
assert(router.includes('withPublicDynamicRenderer(withAboutRenderer(withGalleryRenderer(withEventsRenderer(withBookingRenderer(withHomeRenderer(withServicesRenderer(withProgrammeRenderer(live)))))),aboutQueryForEnv),dynamicQueryForEnv)'));
assert(entry.includes("import {runtimeQuery} from './gallery-engagement/runtime.ts';"));
assert(entry.includes('undefined,Date.now,runtimeQuery,runtimeQuery'));
const live={fetch:async req=>new Response('retained:'+new URL(req.url).pathname)};
const deny=()=>{throw Error('disabled routes must not open DB')};
const worker=tourPublic(live,undefined,Date.now,deny,deny);
const env={ABOUT_RENDERER:{fetch:deny},SERVICES_RENDERER:{fetch:deny},PUBLIC_DYNAMIC_RENDERER:{fetch:deny}};
for(const p of ['/about','/partnerships','/media','/magazine','/magazine/library','/author/eugine-micah','/author/lucy-ogunde','/shop','/admin']){
 const response=await worker.fetch(new Request('https://urbangangtour.co.ke'+p),env,{});
 assert.equal(await response.text(),'retained:'+p,p);
}
const config=(k,id)=>execFileSync(process.execPath,['--input-type=module','-e',"import c from './next.config.mjs'; console.log(c.assetPrefix||'canonical')"],{env:{...process.env,[k]:id},encoding:'utf8'}).trim();
assert.equal(config('NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE',SERVICES_RELEASE),'/__ugt_r_'+SERVICES_RELEASE);
assert.equal(config('NEXT_PUBLIC_UGT_ABOUT_RENDERER_RELEASE',ABOUT_RELEASE),'/_ugt_about_r'+ABOUT_RELEASE);
assert.equal(config('NEXT_PUBLIC_UGT_PUBLIC_DYNAMIC_RENDERER_RELEASE',PUBLIC_DYNAMIC_RELEASE),'/_ugt_public_dynamic_r'+PUBLIC_DYNAMIC_RELEASE);
console.log('PASS exact composite source wrapper chain, disabled documents, runtimeQuery wiring, all three build prefixes');
