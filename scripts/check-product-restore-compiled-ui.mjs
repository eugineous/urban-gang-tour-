import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const base={id:'fixture-retired',name:'Fixture retired product',price:1250,cost_price:500,active:false,category:'Apparel',description:'Current description',image:'',photos:[],revision:'2026-12-31 15:00:00.123456+00'};
async function fixture({missing=false,scope='super_admin',perms=[]}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Products',width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 let row={...base},ack='conflict';if(missing)delete row.revision;
 const calls=[],mutations=[],errors=[];w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href);const method=opts.method||input?.method||'GET';calls.push([u.pathname,u.search,method]);
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/ops'&&method==='GET'&&u.searchParams.get('view')==='products')return Response.json({ok:true,rows:[row]});
  if(method==='POST'){
   assert.equal(u.pathname,'/api/admin/ops');const p=JSON.parse(opts.body);mutations.push(p);assert.deepEqual(p,{kind:'product.restore',data:{id:base.id,expectedRevision:row.revision}});
   if(ack==='conflict'){row={...row,name:'Concurrent title',price:1600,revision:'2026-12-31 15:00:00.123457+00'};return Response.json({error:'product_changed'},{status:409})}
   if(ack==='wrong')return Response.json({ok:true,row:{id:row.id,active:true}}); // no revision: not a confirmed write
   row={...row,active:true,revision:'2026-12-31 15:00:00.123458+00'};return Response.json({ok:true,row:{id:row.id,active:true,revision:row.revision}});
  }
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 const text=()=>w.document.body.textContent;const button=t=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===t&&!b.closest('[hidden]'));
 const until=async(fn,msg)=>{for(let n=0;n<80;n++){if(fn())return;await new Promise(r=>setTimeout(r,35))}throw Error(msg+': '+text().slice(0,600))};
 w.eval(js);
 return {w,text,button,until,calls,mutations,errors,ack:v=>ack=v,showRetired:()=>[...w.document.querySelectorAll('label')].find(l=>l.textContent.includes('Show retired')).querySelector('input').click()};
}
const t=await fixture();try{
 await t.until(()=>t.button('+ New product')&&!t.button('+ New product').disabled,'product load');
 t.showRetired();await t.until(()=>t.button('Restore')&&!t.button('Restore').disabled,'restore button absent');
 t.button('Restore').click();await t.until(()=>t.text().includes('Restoration could not be confirmed')&&t.text().includes('Concurrent title')&&t.button('Restore')&&!t.button('Restore').disabled,'conflict not exposed/read back');
 assert.equal(t.mutations[0].data.expectedRevision,base.revision);
 await new Promise(r=>setTimeout(r,100));t.ack('wrong');t.button('Restore').click();await t.until(()=>t.mutations.length===2&&t.button('Restore')&&!t.button('Restore').disabled,'malformed ack not resolved');assert(t.button('Restore'));assert(t.text().includes('Restoration could not be confirmed'));
 await new Promise(r=>setTimeout(r,100));t.ack('ready');t.button('Restore').click();await t.until(()=>t.button('Retire')&&!t.button('Retire').disabled,'confirmed restore did not read back');
 assert.equal(t.mutations[2].data.expectedRevision,'2026-12-31 15:00:00.123457+00');assert(t.text().includes('Concurrent title'));assert.deepEqual(t.errors,[]);
}finally{await t.w.happyDOM.close()}
const missing=await fixture({missing:true});try{
 await missing.until(()=>missing.button('+ New product')&&!missing.button('+ New product').disabled,'missing revision fixture');missing.showRetired();await missing.until(()=>missing.button('Restore'),'hidden product row missing');assert(missing.button('Restore').disabled);assert.equal(missing.mutations.length,0);
}finally{await missing.w.happyDOM.close()}
const denied=await fixture({scope:'crew_admin',perms:['events']});try{
 await denied.until(()=>denied.w.document.querySelector('h1'),'crew UI missing');assert(!denied.calls.some(x=>x[0]==='/api/admin/ops'&&x[1].includes('view=products')));assert.equal(denied.mutations.length,0);
}finally{await denied.w.happyDOM.close()}
console.log('PASS compiled Product restore status-only exact payload, stale revision conflict/readback, malformed ack, missing revision, scoped denial; no external writes');

