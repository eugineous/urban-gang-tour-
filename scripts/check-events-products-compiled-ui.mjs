import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const paths={Events:'tourEvents',Products:'products'};
const example={
 Events:{id:'fixture-event',kind:'school',status:'draft',name:'Synthetic school stop',priority:0,updated_at:'2026-12-31T10:00:00Z',event_date:null,tiers:[],image:'',date_label:'To confirm',venue:'',city:'',logo:'',description:''},
 Products:{id:'fixture-product',revision:'2026-12-31 10:00:00.123456+00',name:'Synthetic T-shirt',price:1200,cost_price:500,active:true,category:'Apparel',description:'',image:'',photos:[]}
};
const readText=w=>w.document.body.textContent||'';
const button=(w,text)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===text&&!b.closest('[hidden]'));
async function until(fn,label){for(let n=0;n<60;n++){if(fn())return;await new Promise(r=>setTimeout(r,40))}throw Error(label)}
function harness(tab,scope='super_admin',perms=[],mutate=false){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+encodeURIComponent(tab),width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const calls=[],errors=[],responses={tourEvents:'failed',products:'failed'},writes=[];
 let rows={tourEvents:[{...example.Events}],products:[{...example.Products}]},ack='failed';
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.confirm=()=>true;
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href);
  const method=opts.method||input?.method||'GET';calls.push([u.pathname,u.search,method]);
  if(method!=='GET'){
   assert(mutate&&method==='POST'&&u.pathname==='/api/admin/ops','Unexpected mutation '+u.pathname);
   const payload=JSON.parse(opts.body);writes.push(payload);
   const d=payload.data,kind=payload.kind;
   if(ack==='failed')return Response.json({error:'fixture_unavailable'},{status:503});
   if(ack==='unconfirmed')return Response.json({ok:false});
   if(kind==='tourEvent.save'){
    const old=rows.tourEvents.find(r=>r.id===d.id),id=d.id||'fixture-created-event';
    if(old&&!Object.hasOwn(old,'category_id'))assert(!Object.hasOwn(d,'categoryId'),'Unknown event category must never be cleared');
    const row={...example.Events,...old,id,kind:d.kind,status:d.status,name:d.name,priority:d.priority,updated_at:'2026-12-31T11:00:00Z',event_date:d.eventDate};
    if(Object.hasOwn(d,'categoryId'))row.category_id=d.categoryId;
    if(ack==='wrong')return Response.json({ok:true,row:{...row,status:'cancelled'}});
    rows.tourEvents=[row,...rows.tourEvents.filter(r=>r.id!==id)];
    return Response.json({ok:true,row});
   }
   if(kind==='tourEvent.status'){
    const old=rows.tourEvents.find(r=>r.id===d.id);assert(old);assert.equal(d.expectedStatus,old.status);assert.equal(d.updatedAt,old.updated_at);
    const row={...old,status:d.status,updated_at:'2026-12-31T12:00:00Z'};
    if(ack==='wrong')return Response.json({ok:true,row:{...row,status:old.status}});
    rows.tourEvents=rows.tourEvents.map(r=>r.id===row.id?row:r);
    return Response.json({ok:true,row});
   }
   if(kind==='product.save'){
    const old=rows.products.find(r=>r.id===d.id),id=d.id||'fixture-created-product';
    const row={...old,id,revision:'2026-12-31 11:00:00.123456+00',name:d.name,price:d.price,cost_price:d.costPrice,active:d.active,category:d.category,description:d.description,image:d.image,photos:d.photos,size_guide:d.sizeGuide,name_on_back_enabled:d.nameOnBackEnabled,made_to_order:d.madeToOrder};
    if(ack==='wrong')return Response.json({ok:true,row:{...row,price:d.price+1,active:false}});
    rows.products=[row,...rows.products.filter(r=>r.id!==row.id)];return Response.json({ok:true,row});
   }
   if(kind==='product.delete'){
    const old=rows.products.find(r=>r.id===d.id);assert(old);
    if(ack==='wrong')return Response.json({ok:false});
    rows.products=rows.products.map(r=>r.id===d.id?{...r,active:false,revision:'2026-12-31 12:00:00.123456+00'}:r);
    return Response.json({ok:true});
   }
   if(kind==='product.restore'){
    const old=rows.products.find(r=>r.id===d.id);assert(old&&!old.active);assert.deepEqual(Object.keys(d).sort(),['expectedRevision','id']);assert.equal(d.expectedRevision,old.revision);
    if(ack==='wrong')return Response.json({ok:true,row:{id:d.id,active:false,revision:old.revision}});
    const next={...old,active:true,revision:'2026-12-31 13:00:00.123456+00'};rows.products=rows.products.map(r=>r.id===d.id?next:r);return Response.json({ok:true,row:{id:d.id,active:true,revision:next.revision}});
   }
   throw Error('Unexpected mutation kind '+kind);
  }
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  const view=u.searchParams.get('view');
  if(u.pathname==='/api/admin/ops'&&Object.hasOwn(responses,view)){
   const mode=responses[view];
   if(mode==='failed')return Response.json({error:'fixture_unavailable'},{status:503});
   if(mode==='unconfirmed')return Response.json({ok:false,rows:[]});
   return Response.json({ok:true,rows:mode==='empty'?[]:rows[view]});
  }
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 return {w,calls,errors,responses,writes,setAck:v=>{ack=v},rows:()=>rows};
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

function change(w,el,value){
 assert(el,'Missing editable field');
 const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?w.HTMLTextAreaElement.prototype:w.HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(value));
 el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}));
}
const textIs=(w,t)=>readText(w).includes(t);
async function settleButton(w,label){let stable=0;await until(()=>{const b=button(w,label);stable=b&&!b.disabled?stable+1:0;return stable>=3},label+' did not settle');return button(w,label)}
const fixture=async tab=>{const h=harness(tab,'super_admin',[],true);h.responses[paths[tab]]='ready';h.w.eval(js);await until(()=>textIs(h.w,example[tab].name),tab+' fixture load');return h};
{
 const h=await fixture('Events'),w=h.w;
 try{
  button(w,'Edit event').click();await until(()=>textIs(w,'The saved category assignment is unavailable'),'existing category guard');
  change(w,w.document.querySelector('#tour-event-name'),'Fixture edited event');
  button(w,'Save event').click();await until(()=>h.writes.length===1,'edit write absent');await until(()=>button(w,'Save event')&&!button(w,'Save event').disabled,'save remained busy');
  assert(!Object.hasOwn(h.writes[0].data,'categoryId'));assert.equal(h.writes[0].data.id,example.Events.id);assert.equal(h.writes[0].data.name,'Fixture edited event');assert.equal(w.document.querySelector('#tour-event-name').value,'Fixture edited event');
  h.setAck('wrong');button(w,'Save event').click();await until(()=>textIs(w,'The server did not confirm this save'),'wrong status ack accepted');assert(w.document.querySelector('#tour-event-name'));
  h.setAck('ready');button(w,'Save event').click();await until(()=>textIs(w,'Draft saved. It is not public.'),'confirmed edit missing');await until(()=>button(w,'+ New event')&&!button(w,'+ New event').disabled,'edit reload absent');
  assert(textIs(w,'Fixture edited event'));assert(!Object.hasOwn(h.writes[2].data,'categoryId'));
  button(w,'+ New event').click();await until(()=>w.document.querySelector('#tour-event-name'),'new event editor missing');
  change(w,w.document.querySelector('#tour-event-name'),'Fixture created event');button(w,'Save event').click();await until(()=>button(w,'+ New event')&&!button(w,'+ New event').disabled,'create did not return verified list');assert(textIs(w,'Fixture created event'));assert(!Object.hasOwn(h.writes[3].data,'id'));
  const select=()=>w.document.querySelector('select[aria-label="Status for Fixture edited event"]');
  change(w,select(),'archived');await until(()=>button(w,'Confirm status'),'archive confirmation absent');
  h.setAck('unconfirmed');button(w,'Confirm status').click();await until(()=>textIs(w,'The server did not confirm the status change'),'unconfirmed archived ack accepted');assert(textIs(w,'Saved status: Draft.'));
  h.setAck('ready');button(w,'Confirm status').click();await until(()=>textIs(w,'Status saved. This event is hidden'),'archive success missing');await until(()=>select()?.value==='archived','archived readback missing');
  change(w,select(),'draft');await until(()=>button(w,'Confirm status'),'restore draft confirmation absent');button(w,'Confirm status').click();await until(()=>select()?.value==='draft'&&!button(w,'Confirm status'),'restore status absent');
  assert.equal(h.writes.length,7);assert.deepEqual(h.errors,[]);
 }finally{await w.happyDOM.close()}
 console.log('PASS Events mock edit/create/archive/restore plus denied and wrong acknowledgments, unknown category preserved');
}
{
 const h=await fixture('Products'),w=h.w;
 try{
  button(w,'Edit').click();await until(()=>textIs(w,'EDIT PRODUCT'),'product edit absent');const name=()=>w.document.querySelector('input[placeholder="e.g. Magenta Oversized Tee"]');
  change(w,name(),'Fixture edited product');button(w,'Save product').click();
  await until(()=>textIs(w,'The server did not confirm this product save'),'failed product ack absent');assert.equal(name().value,'Fixture edited product');
  h.setAck('wrong');(await settleButton(w,'Save product')).click();await until(()=>h.writes.length===2&&button(w,'Save product')&&!button(w,'Save product').disabled,'wrong product ack did not settle');assert(name());assert.equal(h.writes[1].data.name,'Fixture edited product');
  h.setAck('ready');(await settleButton(w,'Save product')).click();await until(()=>button(w,'+ New product')&&!button(w,'+ New product').disabled,'edit did not read back');assert(textIs(w,'Fixture edited product'));
  button(w,'+ New product').click();await until(()=>name(),'new product editor absent');change(w,name(),'Fixture created product');change(w,w.document.querySelector('input[type="number"]'),1500);
  button(w,'Save product').click();await until(()=>button(w,'+ New product')&&!button(w,'+ New product').disabled,'create did not read back');assert(textIs(w,'Fixture created product'));assert(!Object.hasOwn(h.writes[3].data,'id'));
  const row=()=>[...w.document.querySelectorAll('tr')].find(r=>r.textContent.includes('Fixture edited product'));
  const action=label=>[...row().querySelectorAll('button')].find(b=>b.textContent===label);
  h.setAck('unconfirmed');action('Retire').click();await until(()=>textIs(w,'Retirement could not be confirmed'),'retire failed confirmation absent');await until(()=>action('Retire')&&!action('Retire').disabled,'failed retire hid active row');
  h.setAck('ready');action('Retire').click();await until(()=>!row()&&button(w,'+ New product')&&!button(w,'+ New product').disabled,'retired product not hidden on readback');
  [...w.document.querySelectorAll('label')].find(l=>l.textContent.includes('Show retired')).querySelector('input').click();await until(()=>row()&&action('Restore'),'restore button absent');
  h.setAck('wrong');action('Restore').click();await until(()=>textIs(w,'Restoration could not be confirmed'),'wrong restore accepted');await until(()=>action('Restore')&&!action('Restore').disabled,'failed restoration did not retain retired row');
  h.setAck('ready');action('Restore').click();await until(()=>action('Retire')&&!action('Retire').disabled,'restore readback absent');
  assert.equal(h.writes.length,8);assert.deepEqual(h.errors,[]);
 }finally{await w.happyDOM.close()}
 console.log('PASS Products mock edit/create/retire/restore plus denied and wrong acknowledgments');
}
