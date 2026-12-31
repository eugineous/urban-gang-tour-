import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const result=await build({stdin:{contents:"import {createRoot} from 'react-dom/client';import Desk from './app/admin/MagazineDesk';createRoot(document.getElementById('root')).render(<Desk/>);",resolveDir:resolve('.'),loader:'tsx'},bundle:true,platform:'browser',format:'iife',jsx:'automatic',write:false,outfile:'fixture.js',define:{'process.env.NODE_ENV':'"production"'}});
for(const [version,buyers,expected,disabled] of [[1,null,'Buyer count unavailable',true],[undefined,0,'Buyer count unavailable',true],[1,-1,'Buyer count unavailable',true],[1,0,'0 buyers',false],[1,3,'3 buyers',true]]){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Magazine',settings:{disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
 const calls=[];w.document.body.innerHTML='<div id="root"></div>';
 w.fetch=async(input,opts={})=>{const u=new URL(typeof input==='string'?input:String(input),w.location.href);calls.push([u.pathname,opts.method||'GET']);return Response.json({buyerCountsVersion:version,issues:[{id:'2026-12',title:'Fixture',monthLabel:'December',status:'building',priceKes:350,revision:1,cover:{headline:'Example'},sections:{editions:[],charts:0,events:0},rendered:false,slides:[],expectedSlides:0,buyers}],instagram:{autopost:false},storage:true,defaults:{priceKes:350}})};
 try{
  w.eval(result.outputFiles.find(f=>f.path.endsWith('.js')).text);await new Promise(r=>setTimeout(r,350));
  assert(w.document.body.textContent.includes(expected));
  const remove=[...w.document.querySelectorAll('button')].find(el=>el.textContent==='Delete');
  assert(remove);assert.equal(remove.disabled,disabled);
  assert.deepEqual(calls,[['/api/admin/magazine','GET']]);
 }finally{await w.happyDOM.close()}
}
console.log('PASS actual MagazineDesk buyer count states and legacy marker; no mutation');
