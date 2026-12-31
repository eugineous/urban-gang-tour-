import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const paths={Events:'tourEvents',Products:'products'};
const example={
 Events:{id:'fixture-event',kind:'school',status:'draft',name:'Synthetic school stop',priority:0,updated_at:'2026-12-31T10:00:00Z',event_date:null,tiers:[],image:'',date_label:'To confirm',venue:'',city:'',logo:'',description:''},
 Products:{id:'fixture-product',name:'Synthetic T-shirt',price:1200,cost_price:500,active:true,category:'Apparel',description:'',image:'',photos:[]}
};
const readText=w=>w.document.body.textContent||'';
const button=(w,text)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===text&&!b.closest('[hidden]'));
async function until(fn,label){for(let n=0;n<60;n++){if(fn())return;await new Promise(r=>setTimeout(r,40))}throw Error(label)}
function harness(tab,scope='super_admin',perms=[]){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+encodeURIComponent(tab),width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const calls=[],errors=[],responses={tourEvents:'failed',products:'failed'};
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.confirm=()=>true;
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href);
  const method=opts.method||input?.method||'GET';calls.push([u.pathname,u.search,method]);
  if(method!=='GET')throw Error('Unexpected mutation '+u.pathname);
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  const view=u.searchParams.get('view');
  if(u.pathname==='/api/admin/ops'&&Object.hasOwn(responses,view)){
   const mode=responses[view],row=view==='tourEvents'?example.Events:example.Products;
   if(mode==='failed')return Response.json({error:'fixture_unavailable'},{status:503});
   if(mode==='unconfirmed')return Response.json({ok:false,rows:[]});
   return Response.json({ok:true,rows:mode==='empty'?[]:[row]});
  }
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 return {w,calls,errors,responses};
}
async function verify(tab){
 const {w,calls,errors,responses}=harness(tab);
 const newLabel=tab==='Events'?'+ New event':'+ New product';
 const retryLabel=tab==='Events'?'Retry loading events':'Retry loading products';
 const failure=tab==='Events'?'Tour events could not be loaded':'Shop products could not be loaded';
 const empty=tab==='Events'?'No events match this view':'No products in this filter';
 w.eval(js);
 try{
  await until(()=>readText(w).includes(failure),tab+' failure not exposed');
  assert(button(w,newLabel)?.disabled);assert(!readText(w).includes(empty));
  responses[paths[tab]]='unconfirmed';button(w,retryLabel).click();
  await until(()=>calls.filter(x=>x[0]==='/api/admin/ops'&&x[1].includes('view='+paths[tab])).length>=2,tab+' retry request absent');
  await new Promise(r=>setTimeout(r,100));
  await until(()=>readText(w).includes(failure)&&button(w,retryLabel),tab+' unconfirmed list shown as empty');
  assert(button(w,newLabel)?.disabled);assert(!readText(w).includes(empty));
  responses[paths[tab]]='empty';button(w,retryLabel).click();
  await until(()=>readText(w).includes(empty),tab+' confirmed empty message absent');
  assert(!button(w,newLabel).disabled);
  // Remount from an actual new route for the success fixture, to avoid inventing
  // a refresh button on a healthy list; separate successful-load test below.
  assert.deepEqual(errors,[]);assert(calls.every(x=>x[2]==='GET'));
 }finally{await w.happyDOM.close()}
 const good=harness(tab);const g=good.w;
 good.responses[paths[tab]]='ready';g.eval(js);
 try{
  await until(()=>readText(g).includes(example[tab].name),tab+' confirmed row missing');
  assert(!button(g,newLabel).disabled);assert(!readText(g).includes(failure));
  button(g,tab==='Events'?'Edit event':'Edit').click();
  if(tab==='Events'){
   await until(()=>readText(g).includes('The saved category assignment is unavailable'),tab+' unknown category guard missing');
   assert(!g.document.querySelector('#event-category'));
  }else await until(()=>readText(g).includes('EDIT PRODUCT'),tab+' editor not open');
  assert.deepEqual(good.errors,[]);assert(good.calls.every(x=>x[2]==='GET'));
 }finally{await g.happyDOM.close()}
 console.log('PASS',tab,'failure, unconfirmed, known empty, row, draft editor');
}
await verify('Events');await verify('Products');
const denied=harness('Products','crew_admin',['events']);denied.w.eval(js);
try{
 await until(()=>denied.w.document.querySelector('h1'), 'crew session did not render');
 assert(!denied.calls.some(x=>x[0]==='/api/admin/ops'&&x[1].includes('view=products')));
 assert(!button(denied.w,'+ New product'));
 assert(denied.calls.every(x=>x[2]==='GET'));
}finally{await denied.w.happyDOM.close()}
const nav=harness('Events');nav.responses.tourEvents='ready';nav.responses.products='ready';nav.w.eval(js);
try{
 await until(()=>readText(nav.w).includes(example.Events.name),'event route missing');
 nav.w.history.pushState(null,'','/admin?tab=Products');nav.w.dispatchEvent(new nav.w.PopStateEvent('popstate'));
 await until(()=>readText(nav.w).includes(example.Products.name),'product route missing');
 assert(!button(nav.w,'+ New event'));assert(button(nav.w,'+ New product'));
 nav.w.history.pushState(null,'','/admin?tab=Events');nav.w.dispatchEvent(new nav.w.PopStateEvent('popstate'));
 await until(()=>button(nav.w,'+ New event'),'event route restore missing');
 assert(!button(nav.w,'+ New product'));assert.deepEqual(nav.errors,[]);assert(nav.calls.every(x=>x[2]==='GET'));
}finally{await nav.w.happyDOM.close()}
console.log('PASS crew denial and Events/Products history navigation');
