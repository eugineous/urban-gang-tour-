import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,webcrypto} from 'node:crypto';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const txt=w=>w.document.body.textContent||'';
const button=(w,label)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label&&!b.closest('[hidden]'));
const contains=(w,s)=>txt(w).includes(s);
async function until(f,m){for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,30));}throw Error(m);}
const e={id:1,name:'Fixture school event',school:'Fixture school',event_date:'2027-02-01',agreed_amount:10000,distance_band:'near',next_due_date:null,status:'planned',updated_at:'2027-01-01'};
const supplier={id:1,name:'Fixture Sound',category:'PA',phone:'',email:'',address:'',default_rate:500,notes:'',last_used_at:null,created_at:'2027-01-01T00:00:00.000000Z',revision:'a'.repeat(64)};
const digest=d=>createHash('sha256').update(JSON.stringify(['ugt-supplier-save-v1',d.operationId,d.id,d.expectedRevision,d.name,d.category,d.phone,d.email,d.address,d.defaultRate,d.notes,d.lastUsedAt])).digest('hex');
function change(w,input,value){assert(input);const proto=input.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(input,String(value));input.dispatchEvent(new w.Event('input',{bubbles:true}));input.dispatchEvent(new w.Event('change',{bubbles:true}));}
function harness(tab,scope='super_admin',perms=[]){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+tab,width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 Object.defineProperty(w,'crypto',{value:webcrypto,configurable:true});
 const calls=[],writes=[],errors=[],mode={events:'failed',event:'failed',suppliers:'failed',ack:'ready'},state={event:{...e},payments:[],suppliers:[{...supplier}]};
 w.confirm=()=>true;w.addEventListener('error',x=>errors.push(x.message));w.addEventListener('unhandledrejection',x=>errors.push(String(x.reason)));
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';
  calls.push([u.pathname,u.search,method]);
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/ops'){
   if(method==='GET'){
    const view=u.searchParams.get('view'),m=mode[view];
    if(m==='failed')return Response.json({error:'fixture_unavailable'},{status:503});
    if(m==='malformed')return Response.json({ok:true});
    if(view==='events')return Response.json({ok:true,rows:m==='empty'?[]:[state.event]});
    if(view==='event')return Response.json({ok:true,event:state.event,payments:state.payments,access:{payments:m!=='denied',budgets:false,payouts:false}});
    if(view==='suppliers')return Response.json({ok:true,supplierRecordVersion:m==='old'?undefined:1,rows:m==='empty'?[]:state.suppliers});
   }
   if(method==='POST'){
    const body=JSON.parse(opts.body);writes.push(body);
    if(body.kind==='supplier.reconcile')return state.witness?Response.json(state.witness.ok?{...state.witness,replayed:true}:state.witness,{status:state.witness.ok?200:409}):Response.json({error:'supplier_operation_not_recorded_retry_same_key'},{status:404});
    if(mode.ack==='failed')return Response.json({error:'fixture_unknown'},{status:503});
    if(mode.ack==='wrong')return Response.json({ok:true,row:{id:99}});
    if(body.kind==='payment.record'){const row={id:10,event_id:body.data.eventId,amount:body.data.amount,paid_on:'2027-01-01',reference:body.data.reference,method:body.data.method};state.payments.push(row);return Response.json({ok:true,row});}
    if(body.kind==='event.save'){state.event={...state.event,agreed_amount:body.data.agreedAmount,next_due_date:body.data.nextDueDate};return Response.json({ok:true,row:state.event});}
    if(body.kind==='supplier.save'){
     const d=body.data,hash=digest(d);
     if(mode.ack==='stale'){state.witness={ok:false,supplierRecordVersion:1,operationId:d.operationId,digest:hash,id:d.id,rejected:true,reason:'supplier_changed_or_missing'};return Response.json(state.witness,{status:409});}
     const row={...supplier,id:d.id||2,name:d.name,category:d.category,phone:d.phone,email:d.email,address:d.address,default_rate:d.defaultRate,notes:d.notes,last_used_at:d.lastUsedAt,revision:'b'.repeat(64)};
     state.suppliers=[...state.suppliers.filter(x=>x.id!==row.id),row];
     state.witness={ok:true,supplierRecordVersion:1,operationId:d.operationId,digest:hash,replayed:false,row};
     if(mode.ack==='lost')return Response.json({error:'fixture_unknown'},{status:503});
     return Response.json(state.witness);
    }
    if(body.kind==='supplier.delete')throw Error('Destructive supplier control must not be available');
    throw Error('Unexpected synthetic write '+body.kind);
   }
  }
  if(method!=='GET')throw Error('Unexpected mutation');
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);return{w,calls,writes,errors,mode,state};
}
{
 const f=harness('Suppliers'),{w}=f;
 try{
  await until(()=>contains(w,'Supplier records unavailable'),'failed supplier list');
  assert(!contains(w,'No suppliers yet.'));assert(button(w,'+ Add supplier').disabled);
  f.mode.suppliers='malformed';const n=f.calls.length;button(w,'Retry suppliers').click();await until(()=>f.calls.length>n&&contains(w,'Supplier records unavailable')&&button(w,'Retry suppliers')&&!button(w,'Retry suppliers').disabled,'malformed supplier list');await new Promise(r=>setTimeout(r,120));
  f.mode.suppliers='empty';button(w,'Retry suppliers').click();await until(()=>contains(w,'No suppliers yet.'),'verified empty');
 }finally{await w.happyDOM.close();}
}
{
 const f=harness('Suppliers'),{w}=f;f.mode.suppliers='ready';
 try{
  await until(()=>contains(w,'Fixture Sound'),'supplier source ready');button(w,'Edit').click();
  await until(()=>w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]'),'edit form');
  const name=()=>w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]');change(w,name(),'Fixture new name');
  f.mode.ack='wrong';button(w,'Save supplier').click();await until(()=>contains(w,'A previous supplier change could not be verified')&&button(w,'Retry same supplier operation')&&!button(w,'Retry same supplier operation').disabled,'wrong ack blocked');
  assert.equal(f.writes.length,1);assert.equal(name().value,'Fixture new name');
  const first=f.writes[0].data,marker=JSON.parse(w.sessionStorage.getItem('ugt:supplier:pending-v1'));assert.equal(marker.operationId,first.operationId);assert.equal(marker.expectedRevision,supplier.revision);assert(!JSON.stringify(marker).includes('Fixture new name'));
  change(w,name(),'Different draft');button(w,'Retry same supplier operation').click();await new Promise(r=>setTimeout(r,150));assert.equal(f.writes.length,1);
  change(w,name(),'Fixture new name');f.mode.ack='lost';button(w,'Retry same supplier operation').click();
  await until(()=>f.writes.length===2&&f.state.witness&&button(w,'Check pending supplier operation')&&!button(w,'Check pending supplier operation').disabled,'lost commit');
  assert.equal(f.writes[1].data.operationId,first.operationId);assert.equal(f.state.suppliers.length,1);
  w.history.pushState(null,'','?tab=Payouts');w.dispatchEvent(new w.PopStateEvent('popstate'));await until(()=>!contains(w,'A previous supplier change'),'leave suppliers');
  w.history.pushState(null,'','?tab=Suppliers');w.dispatchEvent(new w.PopStateEvent('popstate'));
  await until(()=>button(w,'Check pending supplier operation')&&!button(w,'Check pending supplier operation').disabled,'pending supplier remount');
  assert.equal(f.writes.length,2);assert(!name());
  button(w,'Check pending supplier operation').click();await until(()=>contains(w,'Fixture new name')&&button(w,'Edit')&&!button(w,'Edit').disabled,'explicit supplier reconcile');
  assert.equal(f.writes.length,3);assert.equal(f.writes[2].kind,'supplier.reconcile');assert.equal(w.sessionStorage.getItem('ugt:supplier:pending-v1'),null);assert.equal(f.state.suppliers.length,1);
  assert(!button(w,'Del'));assert(contains(w,'Preserved'));assert.deepEqual(f.errors,[]);
 }finally{await w.happyDOM.close();}
}
{
 const f=harness('Suppliers'),{w}=f;f.mode.suppliers='ready';
 try{
  await until(()=>button(w,'Edit'),'ready');button(w,'Edit').click();await until(()=>w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]'),'edit');
  const name=w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]');change(w,name,'Rejected draft');f.mode.ack='stale';button(w,'Save supplier').click();
  await until(()=>contains(w,'Verified stale-change refusal')&&button(w,'Cancel')&&!button(w,'Cancel').disabled,'terminal stale refusal');
  assert.equal(name.value,'Rejected draft');assert.equal(f.state.suppliers[0].name,supplier.name);assert.equal(f.writes.length,1);assert.equal(w.sessionStorage.getItem('ugt:supplier:pending-v1'),null);button(w,'Cancel').click();await until(()=>contains(w,'Fixture Sound'),'original row');
 }finally{await w.happyDOM.close();}
}
{
 const f=harness('Suppliers'),{w}=f;f.mode.suppliers='ready';
 try{
  await until(()=>button(w,'Edit'),'ready');button(w,'Edit').click();
  await until(()=>w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]'),'edit');
  change(w,w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]'),'Storage refusal fixture');
  // Override this window's storage API only; a marker that cannot be
  // persisted must prevent the mutation before network dispatch.
  Object.defineProperty(w,'sessionStorage',{configurable:true,get(){throw Error('synthetic storage denial')}});
  await new Promise(r=>setTimeout(r,100));
  button(w,'Save supplier').click();
  await until(()=>contains(w,'Cannot safely persist this operation'),'storage refusal not shown');
  assert.equal(f.writes.length,0);assert.equal(f.state.suppliers[0].name,supplier.name);
 }finally{await w.happyDOM.close();}
}
for(const tab of ['Suppliers']){
 const f=harness(tab,'crew_admin',['bookings']);
 try{await until(()=>contains(f.w,'Control Room')||contains(f.w,'Bookings'),'crew navigation');assert(!f.calls.some(x=>x[0]==='/api/admin/ops'&&/view=(events|event|suppliers)/.test(x[1])));assert(!f.writes.length);}
 finally{await f.w.happyDOM.close();}
}
console.log('PASS Suppliers bounded/versioned read, stable key, lost acknowledgement/remount, terminal stale refusal, no destructive delete and crew denial; 360px nominal DOM only.');
