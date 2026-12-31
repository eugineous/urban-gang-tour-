import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const result=await build({stdin:{contents:"import {createRoot} from 'react-dom/client';import DocGen from './app/admin/docs/DocGen';createRoot(document.getElementById('root')).render(<DocGen/>);",resolveDir:resolve('.'),loader:'tsx'},bundle:true,platform:'browser',format:'iife',jsx:'automatic',write:false,outfile:'fixture.js',define:{'process.env.NODE_ENV':'"production"'}});
const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Documents',settings:{disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
w.document.body.innerHTML='<div id="root"></div>';
let outage=true, previews=0;const calls=[];
w.fetch=async(input,opts={})=>{
 const u=new URL(typeof input==='string'?input:String(input),w.location.href);
 calls.push([u.pathname,opts.method||'GET']);
 if(u.pathname.endsWith('/preview')){
  previews++;
  return outage?Response.json({error:'db_not_configured'},{status:503}):Response.json({html:'<h1>PREVIEW FIXTURE</h1>',computed:{subtotal:0,total:0,discount:0}});
 }
 return Response.json({ok:true,rows:[]});
};
try{
 w.eval(result.outputFiles.find(f=>f.path.endsWith('.js')).text);const wait=()=>new Promise(r=>setTimeout(r,1100));await wait();
 const body=()=>w.document.body.textContent;
 assert(body().includes('Document preview cannot access the database right now'));assert(!body().includes('db_not_configured'));assert(body().includes('Unavailable'));assert.equal(w.document.querySelector('iframe[title=preview]'),null);
 outage=false;[...w.document.querySelectorAll('button')].find(b=>b.textContent==='Retry preview').click();
 await wait();assert(w.document.querySelector('iframe[title=preview]')?.getAttribute('srcdoc').includes('PREVIEW FIXTURE'));assert(body().includes('KSH 0'));assert(!body().includes('cannot access the database'));assert.equal(previews,2);
 assert(calls.every(([url,method])=>method==='GET'||url.endsWith('/preview')));
 console.log('PASS actual DocGen failed preview, unavailable totals and retry recovery; no generation');
}finally{await w.happyDOM.close()}
