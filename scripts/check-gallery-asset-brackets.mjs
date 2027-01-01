import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {withGalleryRenderer,GALLERY_PREFIX} from '../gallery-renderer-routing.mjs';
const root=await mkdtemp(join(tmpdir(),'ugt-gallery-brackets-'));
const path='/_next/static/chunks/app/gallery/[slug]/page.js';
await mkdir(join(root,'_next/static/chunks/app/gallery/[slug]'),{recursive:true});
await writeFile(root+path,'const fixture=1;');
const bundled=await build({stdin:{contents:'import {createGalleryRenderer} from "./gallery-renderer-routing.mjs";export default createGalleryRenderer({fetch:async()=>new Response("retained")})',resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'esm'});
const mf=new Miniflare(convertV4MiniflareOptions({name:'gallery-bracket-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],modules:true,script:bundled.outputFiles[0].text,assets:{directory:resolve(root),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}}}));
try{
 const stage=withGalleryRenderer({fetch:async()=>new Response('retained')});const env={GALLERY_RENDERER:{fetch:r=>mf.dispatchFetch(r.url,{method:r.method,headers:r.headers})}};
 for(const p of [path,path.replace('[slug]','%5Bslug%5D')]){
  const url='https://urbangangtour.co.ke'+GALLERY_PREFIX+p;
  for(const response of [await mf.dispatchFetch(url),await stage.fetch(new Request(url),env,{})]){assert.equal(response.status,200);assert.equal(await response.text(),'const fixture=1;');assert.equal(response.headers.get('cache-control'),'public, max-age=31536000, immutable');}
 }
 assert.equal((await stage.fetch(new Request('https://urbangangtour.co.ke'+GALLERY_PREFIX+'/_next/static/%252e%252e/secret.js'),env,{})).status,404);
 console.log('actual two-layer Workerd encoded and literal dynamic asset routes passed');
}finally{await mf.dispose();await rm(root,{recursive:true,force:true})}
