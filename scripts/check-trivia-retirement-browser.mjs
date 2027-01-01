// Actual Workerd + Chromium checks for retained renderer compatibility.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';

const {outputFiles}=await build({
 stdin:{resolveDir:process.cwd(),contents:`
  import {serveFanTrivia,withTriviaRetirement} from './fan-trivia-bridge.mjs';
  const document=\`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>nav{display:flex;flex-wrap:wrap;gap:.5em}a{display:inline-flex}details{display:block}</style></head><body>
  <nav><a href="/play">TV trivia</a><a href="/admin/trivia">Staff trivia</a><a href="/events">Events</a><a href="/admin/mail">Mail Studio</a><a href="/my-tickets">My tickets</a></nav>
  <details open><summary>Play the quiz</summary><p><a href="/play">Play</a></p></details><details><summary>How can I book?</summary><a href="/book">Book</a></details>
  <aside class="fan-trivia-invite">Play now</aside><main><h1>Tour</h1><a href="/events/maoni-trivia-night">Third-party event named trivia</a></main></body></html>\`;
  const app={async fetch(){return new Response(document,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'none'"}})}};
  export default withTriviaRetirement(serveFanTrivia(app,()=>{throw Error('retired assets were read')},{'member.js':'fixture'}));
 `},
 bundle:true, platform:'node',format:'esm',write:false,
});
const mf=new Miniflare(convertV4MiniflareOptions({
 modules:true,script:outputFiles[0].text,
 compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
}));
let browser;
try{
 const base=await mf.ready;
 const retired=await mf.dispatchFetch(new URL('/api/trivia/answer',base).href,{method:'POST',body:'{}'});assert.equal(retired.status,410);assert.deepEqual(await retired.json(),{error:'retired'});
 const publicPage=await mf.dispatchFetch(new URL('/play',base).href);assert.equal(publicPage.status,410);
 const admin=await mf.dispatchFetch(new URL('/admin/trivia',base).href,{redirect:'manual'});assert.equal(admin.status,302);assert.equal(admin.headers.get('location'),'/admin?workspace=social');
 const membership=await mf.dispatchFetch(new URL('/_next/static/chunks/ugt-membership/member.js',base).href);assert.equal(await membership.text(),'fixture');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:780},isMobile:width<600,hasTouch:width<600});
  try{
   await page.goto(new URL('/',base).href,{waitUntil:'networkidle'});
   assert.equal(await page.locator('link[href="/_ugt/trivia-retirement.css"]').count(),1);
   for(const selector of ['a[href="/play"]','a[href="/admin/trivia"]','details:has(a[href="/play"])','.fan-trivia-invite'])assert.equal(await page.locator(selector).first().isVisible(),false,selector+' at '+width);
   for(const selector of ['a[href="/events"]','a[href="/admin/mail"]','a[href="/my-tickets"]','a[href="/events/maoni-trivia-night"]','details:has(a[href="/book"])'])assert.equal(await page.locator(selector).first().isVisible(),true,selector+' at '+width);
   assert.equal(await page.locator('a[href="/admin/trivia"]').count(),1,'hidden legacy owner-only marker retained');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }finally{await page.close()}
 }
 console.log('PASS: actual Workerd route protections, retained membership asset and four Chromium widths; hidden retired links and visible unrelated links');
}finally{await browser?.close();await mf.dispose()}
