import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const txt=w=>w.document.body.textContent||'';
const button=(w,label)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label&&!b.closest('[hidden]'));
const contains=(w,s)=>txt(w).includes(s);
async function until(f,m){for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,30));}throw Error(m);}
const e={id:1,name:'Fixture school event',school:'Fixture school',event_date:'2027-02-01',agreed_amount:10000,distance_band:'near',next_due_date:null,status:'planned',updated_at:'2027-01-01'};
const supplier={id:1,name:'Fixture Sound',category:'PA',phone:'',email:'',address:'',default_rate:500,notes:'',last_used_at:null,created_at:'2027-01-01'};
function change(w,input,value){assert(input);const proto=input.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(input,String(value));input.dispatchEvent(new w.Event('input',{bubbles:true}));input.dispatchEvent(new w.Event('change',{bubbles:true}));}
function harness(tab,scope='super_admin',perms=[]){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+tab,width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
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
    if(view==='suppliers')return Response.json({ok:true,rows:m==='empty'?[]:state.suppliers});
   }
   if(method==='POST'){
    const body=JSON.parse(opts.body);writes.push(body);
    if(mode.ack==='failed')return Response.json({error:'fixture_unknown'},{status:503});
    if(mode.ack==='wrong')return Response.json({ok:true,row:{id:99}});
    if(body.kind==='payment.record'){const row={id:10,event_id:body.data.eventId,amount:body.data.amount,paid_on:'2027-01-01',reference:body.data.reference,method:body.data.method};state.payments.push(row);return Response.json({ok:true,row});}
    if(body.kind==='event.save'){state.event={...state.event,agreed_amount:body.data.agreedAmount,next_due_date:body.data.nextDueDate};return Response.json({ok:true,row:state.event});}
    if(body.kind==='supplier.save'){const d=body.data,row={...supplier,id:d.id||2,name:d.name,category:d.category,phone:d.phone,email:d.email,address:d.address,default_rate:d.defaultRate,notes:d.notes,last_used_at:d.lastUsedAt};state.suppliers=[...state.suppliers.filter(x=>x.id!==row.id),row];return Response.json({ok:true,row});}
    if(body.kind==='supplier.delete'){state.suppliers=state.suppliers.filter(x=>x.id!==body.data.id);return Response.json({ok:true});}
    throw Error('Unexpected synthetic write '+body.kind);
   }
  }
  if(method!=='GET')throw Error('Unexpected mutation');
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);return{w,calls,writes,errors,mode,state};
}
{
 const f=harness('Payments'),{w}=f;
 try{
  await until(()=>contains(w,'Event records unavailable'),'failed event list visible');assert(!button(w,'Add deposit'));
  f.mode.events='empty';button(w,'Retry events').click();await until(()=>contains(w,'No events recorded yet.'),'verified empty');
  // Recreate to test event/detail flow with a fresh read.
 }finally{await w.happyDOM.close();}
}
{
 const f=harness('Payments'),{w}=f;f.mode.events='ready';
 try{
  await until(()=>w.document.querySelector('select option[value="1"]'),'event list ready');
  const select=[...w.document.querySelectorAll('select')].find(x=>x.querySelector('option[value="1"]'));change(w,select,1);
  await until(()=>contains(w,'Payment records unavailable'),'failed detail shown');assert(!contains(w,'Income received'));assert(!button(w,'Add deposit'));
  f.mode.event='denied';button(w,'Retry payment records').click();await until(()=>contains(w,'Payment records unavailable'),'denied detail');
  f.mode.event='ready';button(w,'Retry payment records').click();await until(()=>button(w,'Add deposit'),'payment detail ready');assert(contains(w,'No deposits recorded yet.'));
  const amount=[...w.document.querySelectorAll('input[type="number"]')].find(x=>x.min==='1'),ref=w.document.querySelector('input[placeholder="M-Pesa code"]');
  change(w,amount,123);change(w,ref,'FIXTURE-1');
  f.mode.ack='failed';button(w,'Add deposit').click();await until(()=>contains(w,'A previous write could not be verified'),'uncertain deposit guard');assert(button(w,'Add deposit').disabled);assert.equal(f.writes.length,1);
  assert.equal(ref.value,'FIXTURE-1');
  f.mode.ack='ready';button(w,'I have reconciled the previous attempt').click();await until(()=>button(w,'Add deposit')&&!button(w,'Add deposit').disabled,'review reset');
  change(w,amount,123);change(w,ref,'FIXTURE-2');button(w,'Add deposit').click();await until(()=>contains(w,'FIXTURE-2')&&contains(w,'Deposit recorded and verified'),'verified deposit readback');
  assert.equal(f.writes.length,2);assert.equal(f.state.payments.length,1);
  assert.deepEqual(f.errors,[]);
 }finally{await w.happyDOM.close();}
}
{
 const f=harness('Suppliers'),{w}=f;
 try{
  await until(()=>contains(w,'Supplier records unavailable'),'failed supplier list');
  assert(!contains(w,'No suppliers yet.'));assert(button(w,'+ Add supplier').disabled);
  f.mode.suppliers='malformed';button(w,'Retry suppliers').click();await until(()=>contains(w,'Supplier records unavailable'),'malformed supplier list');
  f.mode.suppliers='empty';button(w,'Retry suppliers').click();await until(()=>contains(w,'No suppliers yet.'),'verified empty');
 }finally{await w.happyDOM.close();}
}
{
 const f=harness('Suppliers'),{w}=f;f.mode.suppliers='ready';
 try{
  await until(()=>contains(w,'Fixture Sound'),'supplier source ready');button(w,'Edit').click();
  const name=w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]');change(w,name,'Fixture new name');
  f.mode.ack='wrong';button(w,'Save supplier').click();await until(()=>contains(w,'A previous supplier change could not be verified'),'wrong ack blocked');assert(button(w,'Save supplier').disabled);assert.equal(name.value,'Fixture new name');
  f.mode.ack='ready';button(w,'I have reviewed the previous attempt').click();await until(()=>button(w,'Edit'),'review reset');
  button(w,'Edit').click();change(w,w.document.querySelector('input[placeholder="e.g. Sauti Sound Systems"]'),'Fixture verified name');button(w,'Save supplier').click();
  await until(()=>contains(w,'Fixture verified name')&&button(w,'Edit'),'save readback');assert.equal(f.state.suppliers[0].name,'Fixture verified name');
  // Do not contact the simulated supplier.
  button(w,'Del').click();await until(()=>contains(w,'No suppliers yet.'),'verified deletion');assert.equal(f.state.suppliers.length,0);assert.equal(f.writes.length,3);assert.deepEqual(f.errors,[]);
 }finally{await w.happyDOM.close();}
}
for(const tab of ['Payments','Suppliers']){
 const f=harness(tab,'crew_admin',['bookings']);
 try{await until(()=>contains(f.w,'Control Room')||contains(f.w,'Bookings'),'crew navigation');assert(!f.calls.some(x=>x[0]==='/api/admin/ops'&&/view=(events|event|suppliers)/.test(x[1])));assert(!f.writes.length);}
 finally{await f.w.happyDOM.close();}
}
console.log('PASS Payments/Suppliers synthetic read, write acknowledgement, reconciliation and crew denial; 360px nominal DOM, not physical layout.');
