import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const txt=w=>w.document.body.textContent||'';
const button=(w,label)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label&&!b.closest('[hidden]'));
const contains=(w,s)=>txt(w).includes(s);
async function until(f,m){for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,30));}throw Error(m);}
const e={id:1,name:'Fixture school event',school:'Fixture school',event_date:'2027-02-01',agreed_amount:10000,distance_band:'near',next_due_date:null,status:'planned',updated_at:'2027-01-01'};
function change(w,input,value){assert(input);const proto=input.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(input,String(value));input.dispatchEvent(new w.Event('input',{bubbles:true}));input.dispatchEvent(new w.Event('change',{bubbles:true}));}
function harness(tab,scope='super_admin',perms=[],saved=null){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+tab,width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const calls=[],writes=[],errors=[],mode={events:'failed',event:'failed',ack:'ready',documents:'ready'},invoice={id:2,doc_type:'invoice',doc_number:'FIXTURE-INV',event_id:1,invoice_id:null,lines:[{label:'Fixture service',qty:1,amount:1000}],bill_to:{name:'Fixture School'},status:'sent',paid:0,created_at:'2027-01-01',payment_terms:'',due_date:null,notes:'',pay_details:''},state={event:{...e},payments:[],documents:[invoice,{...invoice,id:3,doc_number:'FIXTURE-NO-EVENT',event_id:null}]};
 if(saved!==null)w.sessionStorage.setItem('ugt:event-finance:pending:payments',saved);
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
    if(view==='documents')return Response.json({ok:true,rows:state.documents});
    if(view==='event')return Response.json({ok:true,event:m==='wrong'?{...state.event,id:9}:state.event,payments:state.payments,access:{payments:m!=='denied',budgets:false,payouts:false}});
   }
   if(method==='POST'){
    const body=JSON.parse(opts.body);writes.push(body);
    if(mode.ack==='failed')return Response.json({error:'fixture_unknown'},{status:503});
    if(mode.ack==='wrong')return Response.json({ok:true,row:{id:99}});
    if(body.kind==='payment.record'){
      const row={id:10+state.payments.length,event_id:body.data.eventId,invoice_id:body.data.invoiceId??null,amount:body.data.amount,paid_on:'2027-01-01',reference:body.data.reference,method:body.data.method};state.payments.push(row);
      let invoiceStatus=null,receipt=null;
      if(row.invoice_id){
        const doc=state.documents.find(x=>x.id===row.invoice_id);
        doc.paid+=row.amount;doc.status=doc.paid===1000?'paid':'part-paid';invoiceStatus=doc.status;
        if(doc.status==='paid'){receipt={id:20,doc_number:'FIXTURE-RCT'};state.documents.push({...doc,...receipt,doc_type:'receipt',invoice_id:doc.id,status:'issued',paid:0});}
      }
      return Response.json({ok:true,paymentRecordVersion:1,replayed:false,row,invoiceStatus,receipt});
    }
    if(body.kind==='event.save'){state.event={...state.event,agreed_amount:body.data.agreedAmount,next_due_date:body.data.nextDueDate};return Response.json({ok:true,row:state.event});}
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
  await until(()=>button(w,'Retry payment records'),'failed detail shown');assert(!contains(w,'Income received'));assert(!button(w,'Add deposit'));
  f.mode.event='denied';button(w,'Retry payment records').click();await new Promise(r=>setTimeout(r,150));await until(()=>button(w,'Retry payment records'),'denied detail');
  f.mode.event='ready';button(w,'Retry payment records').click();await until(()=>button(w,'Add deposit'),'payment detail ready');assert(contains(w,'No deposits recorded yet.'));
  const amount=[...w.document.querySelectorAll('input[type="number"]')].find(x=>x.min==='1'),ref=w.document.querySelector('input[placeholder="M-Pesa code or genuine receipt reference"]');
  change(w,amount,123);const method=[...w.document.querySelectorAll('select')].find(x=>x.querySelector('option[value="cash"]')||[...x.options].some(o=>o.textContent==='cash'));change(w,method,'cash');button(w,'Add deposit').click();await until(()=>contains(w,'A real receipt or transaction reference is required'),'cash without receipt blocked');assert.equal(f.writes.length,0);change(w,ref,'FIXTURE-1');
  f.mode.ack='failed';button(w,'Add deposit').click();await until(()=>button(w,'I have reconciled the previous attempt')&&!button(w,'I have reconciled the previous attempt').disabled,'uncertain deposit guard');assert(button(w,'Add deposit').disabled);assert.equal(f.writes.length,1);
  assert.equal(w.document.querySelector('input[placeholder="M-Pesa code or genuine receipt reference"]').value,'FIXTURE-1');
  assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:payments'),'1');
  assert(!w.sessionStorage.getItem('ugt:event-finance:pending:payments').includes('FIXTURE'));
  w.history.pushState(null,'','/admin?tab=Expenses');w.dispatchEvent(new w.PopStateEvent('popstate'));await until(()=>!button(w,'Add deposit'),'leave Payment desk');w.history.pushState(null,'','/admin?tab=Payments');w.dispatchEvent(new w.PopStateEvent('popstate'));await until(()=>button(w,'I have reconciled the previous attempt')&&!button(w,'I have reconciled the previous attempt').disabled,'same-tab navigation restores marker');assert(button(w,'Add deposit').disabled);assert.equal(f.writes.length,1);
  f.mode.ack='ready';button(w,'I have reconciled the previous attempt').click();await until(()=>button(w,'Add deposit')&&!button(w,'Add deposit').disabled,'review reset');
  change(w,[...w.document.querySelectorAll('input[type="number"]')].find(x=>x.min==='1'),123);change(w,w.document.querySelector('input[placeholder="M-Pesa code or genuine receipt reference"]'),'FIXTURE-2');button(w,'Add deposit').click();await until(()=>contains(w,'FIXTURE-2')&&contains(w,'Deposit recorded and verified'),'verified deposit readback');
  assert.equal(f.writes.length,2);assert.equal(f.state.payments.length,1);assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:payments'),null);
  change(w,[...w.document.querySelectorAll('input[type="number"]')].find(x=>x.min==='1'),123);change(w,w.document.querySelector('input[placeholder="M-Pesa code or genuine receipt reference"]'),' fixture-2 ');button(w,'Add deposit').click();await until(()=>contains(w,'This reference is already recorded'),'duplicate reference denied');assert.equal(f.writes.length,2);assert.deepEqual(f.errors,[]);
 }finally{await w.happyDOM.close();}
}

{
 const f=harness('Payments','super_admin',[],'1'),{w}=f;f.mode.events='ready';f.mode.event='ready';
 try{
  await until(()=>button(w,'I have reconciled the previous attempt')&&!button(w,'I have reconciled the previous attempt').disabled,'persisted lock reload');
  assert(button(w,'Add deposit').disabled);assert.equal(f.writes.length,0);
  button(w,'I have reconciled the previous attempt').click();
  await until(()=>button(w,'Add deposit')&&!button(w,'Add deposit').disabled,'cleared lock');
  assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:payments'),null);
 }finally{await w.happyDOM.close();}
}
for(const tab of ['Payments']){
 const f=harness(tab,'crew_admin',['bookings']);
 try{await new Promise(r=>setTimeout(r,200));assert(!f.calls.some(x=>x[0]==='/api/admin/ops'&&/view=(events|event)/.test(x[1])));assert.equal(f.writes.length,0);}
 finally{await f.w.happyDOM.close();}
}
{
 const f=harness('Invoices'),{w}=f;f.mode.events='ready';f.mode.event='ready';
 try{
  await until(()=>button(w,'Record payment'),'invoice ready');
  assert.equal([...w.document.querySelectorAll('button')].filter(b=>b.textContent==='Record payment').length,1,'invoice without linked event must not be offered payment');
  button(w,'Record payment').click();await until(()=>button(w,'Save payment'),'invoice modal ready');
  const reference=()=>w.document.querySelector('input[required][maxlength="100"]');
  const method=[...w.document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.textContent==='cash'));
  change(w,method,'cash');button(w,'Save payment').click();await until(()=>contains(w,'A real receipt or transaction reference is required'),'invoice cash missing receipt blocked');assert.equal(f.writes.length,0);
  change(w,reference(),'FIXTURE-INVOICE-REF');f.mode.event='wrong';button(w,'Save payment').click();await until(()=>contains(w,'linked event or invoice balance changed'),'wrong event denied before write');assert.equal(f.writes.length,0);assert.equal(reference().value,'FIXTURE-INVOICE-REF');
  f.mode.event='ready';await until(()=>button(w,'Save payment')&&!button(w,'Save payment').disabled,'invoice ready again');
  f.mode.ack='wrong';button(w,'Save payment').click();await until(()=>button(w,'Review previous payment')&&!button(w,'Review previous payment').disabled,'legacy/malformed ack blocked');assert.equal(f.writes.length,1);assert.equal(reference().value,'FIXTURE-INVOICE-REF');assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:invoice-payments'),'2');
  button(w,'Review previous payment').click();await until(()=>button(w,'Record payment')&&!button(w,'Save payment'),'review cleared');assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:invoice-payments'),null);
  f.mode.ack='ready';button(w,'Record payment').click();await until(()=>button(w,'Save payment'),'invoice payment modal reopened');change(w,reference(),'FIXTURE-INVOICE-VERIFIED');button(w,'Save payment').click();
  await until(()=>contains(w,'Receipt FIXTURE-RCT verified.'),'invoice receipt readback');
  assert.equal(f.writes.length,2);assert.equal(f.state.payments.length,1);assert.equal(f.state.documents.filter(x=>x.doc_type==='receipt').length,1);
  assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:invoice-payments'),null);
 }finally{await w.happyDOM.close();}
}
console.log('PASS compiled Payments and Invoices desks: genuine references, versioned acknowledgements, matching event and receipt readback, write uncertainty, reconciliation and persisted lock restoration; synthetic fixture, no real payment.');
