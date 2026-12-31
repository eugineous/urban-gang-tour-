import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const code=readFileSync(new URL('../public/installed-app-navigation.js',import.meta.url),'utf8');
const feed=code.slice(code.indexOf('// A continuous, first-party feed.'),code.indexOf('// The older admin shell'));
assert(feed.includes('function attachFeed')&&feed.includes('afterMount'));
const html='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}main{max-width:100%}.tour-media video{width:100%;max-height:140px}.tour-stream{max-width:100%}.tour-post-actions{display:flex;flex-wrap:wrap}</style><header class="site-header" data-elevated></header><main data-home-front><section data-section="shop">Shop</section></main>';
const posts=Array.from({length:100},(_,i)=>({code:'fixture'+i,published:true,audience:'general',timestamp:new Date(2026,0,1,0,i).toISOString(),caption:'Photo and video '+i,assets:[{id:'ig-123456-'+i.toString(16).padStart(16,'0'),kind:'video'}]}));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
try{
for(const width of [320,360,390,768]){
 const p=await browser.newPage({viewport:{width,height:800},hasTouch:true,isMobile:width<500});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.route('**/*',r=>{const url=new URL(r.request().url());if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:html});
  if(url.pathname==='/api/instagram-library')return r.fulfill({contentType:'application/json',body:JSON.stringify({archive:{account:'urban_newsgang',posts}})});
  return r.abort()});
 await p.goto('https://urbangangtour.co.ke/');
 await p.evaluate(source=>{
  window.createdVideo=0;window.playedVideo=0;
  const orig=document.createElement.bind(document);document.createElement=(tag,...rest)=>{if(tag==='video')window.createdVideo++;return orig(tag,...rest)};
  HTMLMediaElement.prototype.play=function(){window.playedVideo++;return Promise.resolve()};
  HTMLMediaElement.prototype.pause=function(){};
  window.afterMount=(header,fn)=>fn();
  // Explicitly coarse touch even if browser emulation's pointer heuristic varies.
  const match=window.matchMedia.bind(window);window.matchMedia=query=>query==='(pointer:coarse)'?{matches:true}:match(query);
  new Function(source)();
 },feed);
 await p.waitForFunction(()=>document.querySelectorAll('#tour-instagram article').length===4);
 assert.equal(await p.evaluate(()=>window.createdVideo),4);
 assert.equal(await p.evaluate(()=>window.playedVideo),0);
 await p.getByRole('button',{name:'More posts'}).click();
 await p.waitForFunction(()=>document.querySelectorAll('#tour-instagram article').length===8);
 assert.equal(await p.evaluate(()=>window.createdVideo),8);
 assert.equal(await p.evaluate(()=>window.playedVideo),0);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.deepEqual(errs,[]);
 console.log('PASS feed',width,'px: only requested batches constructed; no touch autoplay; no overflow.');
 await p.close();
}
}finally{await browser.close()}
