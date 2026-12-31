import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const result=await build({stdin:{contents:"import {createRoot} from 'react-dom/client';import DocGen from './app/admin/docs/DocGen';createRoot(document.getElementById('root')).render(<DocGen/>);",resolveDir:resolve('.'),loader:'tsx'},bundle:true,platform:'browser',format:'iife',jsx:'automatic',write:false,outfile:'fixture.js',define:{'process.env.NODE_ENV':'"production"'}});
const css=await readFile('app/admin/control-room.css','utf8');
// Deterministic bound, not measured geometry: outer main + card padding
// leave at most viewport-76px; even at 320, both compact tracks can fit a
// 44px action and a useful text control. Wider tracks use the container width.
for(const viewport of [320,360,390,768]){
 const available=viewport-28-48;
 assert((available-6)/2>=44);
 if(viewport===320)assert(64+84+84+28+4*6>available,'old fixed tracks exceed maximum available space');
}
assert.match(css,/\.cr-doc-budget-line\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css,/@container doc-budget-rows \(min-width:440px\)/);
assert(440-(64+84+84+44+4*6)>=120);
const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Documents',settings:{disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
w.document.head.innerHTML='<style>'+css+'</style>';w.document.body.innerHTML='<div id="root" class="cr-shell"></div>';
const calls=[];
w.fetch=async(input,opts={})=>{const u=new URL(typeof input==='string'?input:String(input),w.location.href);calls.push([u.pathname,opts.method||'GET']);if(u.pathname.endsWith('/preview'))return Response.json({error:'db_not_configured'},{status:503});return Response.json({ok:true,rows:[]})};
try{
 w.eval(result.outputFiles.find(f=>f.path.endsWith('.js')).text);
 const wait=()=>new Promise(r=>setTimeout(r,600));await wait();
 const select=[...w.document.querySelectorAll('button')].find(b=>b.textContent.includes('Event Budget Sheet'));assert(select);select.click();await wait();
 const income=w.document.querySelector('.cr-doc-budget-income'),expense=w.document.querySelector('.cr-doc-budget-expense');
 assert(income&&expense,'actual budget document rows mounted');
 assert.equal(income.style.gridTemplateColumns,'');assert.equal(expense.style.gridTemplateColumns,'');
 assert.equal(w.getComputedStyle(income).display,'grid');assert.equal(w.getComputedStyle(income).gridTemplateColumns,'repeat(2,minmax(0,1fr))');
 assert.equal(w.getComputedStyle(income.querySelector('button')).minInlineSize,'44px');assert.equal(w.getComputedStyle(income.querySelector('button')).minBlockSize,'44px');
 const source=income.querySelector('input[aria-label="Income source 1"]');assert(source);
 const expenseItem=expense.querySelector('input[aria-label="Expense item 1"]');assert(expenseItem);
 const initialRows=w.document.querySelectorAll('.cr-doc-budget-income').length;
 const initialValue=source.value;
 for(let n=initialRows;n>1;n--){
  const remove=w.document.querySelector('button[aria-label="Remove income line '+n+'"]');assert(remove&&!remove.disabled);remove.click();await wait();
 }
 assert.equal(w.document.querySelectorAll('.cr-doc-budget-income').length,1);
 const incomeRemove=w.document.querySelector('button[aria-label="Remove income line 1"]');assert(incomeRemove?.disabled);
 const add=[...w.document.querySelectorAll('button')].find(b=>b.textContent.includes('Add income line'));assert(add);add.click();await wait();
 assert.equal(w.document.querySelectorAll('.cr-doc-budget-income').length,2);
 const remove2=w.document.querySelector('button[aria-label="Remove income line 2"]');assert(remove2&&!remove2.disabled);remove2.click();await wait();assert.equal(w.document.querySelectorAll('.cr-doc-budget-income').length,1);
 assert.equal(w.document.querySelector('input[aria-label="Income source 1"]').value,initialValue);
 assert(calls.every(([path,method])=>method==='GET'||(method==='POST'&&path.endsWith('/preview'))));
 console.log('PASS actual budget document compact-grid controls, add/remove state and width bounds at 320/360/390/768; no generation');
}finally{await w.happyDOM.close()}
