import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const id='0123456789abcdefabcd',origin='https://urbangangtour.co.ke',prefix='/_ugt_about_r'+id;
const fixture=`
import {withAboutRenderer,createAboutRenderer} from './about-renderer-routing.mjs';
const id='0123456789abcdefabcd',prefix='/_ugt_about_r'+id;
const published={title:'Synthetic published',summary:'Synthetic summary',body:['Synthetic body'],image:'',faqs:[{question:'Synthetic question',answer:'Synthetic answer'}]};
const seo={title:'Synthetic SEO',description:'Synthetic description'};
const app={fetch(req,env){if(req.headers.has('cookie')||req.headers.has('authorization')||new URL(req.url).pathname!=='/about')throw Error('wrong request');if(env.ABOUT_PROJECTION.published?.title!==published.title||env.ABOUT_PROJECTION.seo.title!==seo.title)throw Error('projection lost');return new Response('<html><body data-about-release="'+id+'"><h1>'+env.ABOUT_PROJECTION.published.title+'</h1><script src="'+prefix+'/_next/static/a.js"></script></body></html>',{headers:{'content-type':'text/html'}})}};
const renderer=createAboutRenderer(app,{id});
const assets={fetch(req){return new Response('exact immutable fixture',{headers:{'content-type':'application/javascript'}})}};
const service={fetch(req){if(req.headers.has('cookie')||req.headers.has('authorization'))throw Error('credential leak');return renderer.fetch(req,{ASSETS:assets})}};
const old={fetch(req){return new Response('retained:'+new URL(req.url).pathname)}};
export default {fetch(req,env){const mode=env.MODE;const main=withAboutRenderer(old,()=>async(sql,args)=>{if(mode==='error')throw Error('synthetic unavailable');if(!sql.startsWith('SELECT (SELECT published')||args.join('|')!=='/about|seo:/about')throw Error('unexpected SQL');return [{published,seo}]},{id,enabled:mode!=='stage'});return main.fetch(req,{ABOUT_RENDERER:service});}};
`;
const {outputFiles}=await build({stdin:{contents:fixture,resolveDir:process.cwd(),sourcefile:'about-workerd-fixture.mjs'},bundle:true,format:'esm',platform:'browser',write:false});
for(const mode of ['stage','active','error']){
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:outputFiles[0].text,compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],bindings:{MODE:mode},outboundService:async()=>{throw Error('No provider network allowed')}}));
 try{
  const r=await mf.dispatchFetch(origin+'/about',{headers:{cookie:'private=must-not-forward'}});
  if(mode==='active'){assert.equal(r.headers.get('x-ugt-about-renderer'),id);assert.match(await r.text(),/Synthetic published/)}
  else assert.equal(await r.text(),'retained:/about');
  const a=await mf.dispatchFetch(origin+prefix+'/_next/static/a.js');assert.equal(await a.text(),'exact immutable fixture');assert.match(a.headers.get('cache-control'),/immutable/);
  assert.equal(await (await mf.dispatchFetch(origin+'/admin')).text(),'retained:/admin');
  assert.equal((await mf.dispatchFetch(origin+'/__ugt-about-render',{method:'POST',body:'{}'})).status,404);
 }finally{await mf.dispose()}
 console.log('Workerd About fixture passed:',mode);
}
