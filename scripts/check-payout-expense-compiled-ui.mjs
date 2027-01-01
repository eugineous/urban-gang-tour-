import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,webcrypto} from 'node:crypto';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const text=w=>w.document.body.textContent||'';
const button=(w,t)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===t);
const select=w=>[...w.document.querySelectorAll('select')].find(e=>[...e.options].some(x=>x.value==='42'));
const change=(w,el,v)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(v));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.Event('input',{bubbles:true}));};
async function until(fn,label){for(let n=0;n<80;n++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(label)}
function fixture(tab,scope='super_admin',perms=[]){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+tab,width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 Object.defineProperty(w,'crypto',{value:webcrypto,configurable:true});
 const errors=[],calls=[],writes=[],key=tab==='Payouts'?'payouts':'expenses',event={id:42,name:'Fixture event',school:'',event_date:'2026-12-30'},state={events:'failed',detail:'failed',ack:'failed',readback:'ready',rows:[]};
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.confirm=()=>true;
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 const unavailable=()=>Response.json({error:'fixture_unavailable'},{status:503});
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';calls.push([u.pathname,u.search,method]);
  if(method==='POST'){
   assert.equal(u.pathname,'/api/admin/ops');const payload=JSON.parse(opts.body);writes.push(payload);const {kind,data}=payload;
   if(kind==='expense.reconcile')return state.expenseWitness?Response.json({...state.expenseWitness,replayed:true}):Response.json({error:'expense_operation_not_recorded_retry_same_key'},{status:404});
   if(state.ack==='failed')return unavailable();
   if(state.ack==='unconfirmed')return Response.json({ok:false});
   let row;
   if(kind==='payout.save')row={id:90,event_id:42,person:data.person,phone:data.phone,role:data.role,amount:data.amount,paid:false,paid_on:null};
   if(kind==='expense.save')row={id:90,event_id:42,label:data.label,category:data.category,amount:data.amount,spent_on:data.spentOn,note:data.note};
   if(kind==='payout.togglePaid')row={...state.rows.find(x=>x.id===data.id),paid:true,paid_on:'2026-12-31'};
   if(kind==='payout.delete'){if(state.ack==='wrong')return Response.json({ok:false});state.rows=state.rows.filter(x=>x.id!==data.id);return Response.json({ok:true})}
   assert(row);if(state.ack==='wrong')return Response.json({ok:true,row:{...row,event_id:99}});
   state.rows=[...state.rows.filter(x=>x.id!==row.id),row];if(state.readback==='failed')state.detail='failed';
   if(kind==='expense.save'){
    const digest=createHash('sha256').update(JSON.stringify(['ugt-expense-record-v1',data.operationId,data.eventId,data.label,data.category,data.amount,data.spentOn,data.note,data.evidenceType,data.evidenceReference])).digest('hex');
    state.expenseWitness={ok:true,row,expenseRecordVersion:1,operationId:data.operationId,digest,replayed:false,evidence:{type:data.evidenceType,reference:data.evidenceReference,independentlyVerified:false}};
    if(state.ack==='lost')return unavailable();return Response.json(state.expenseWitness);
   }
   return Response.json({ok:true,row});
  }
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/ops'){
   const view=u.searchParams.get('view');if(view==='events'){
    if(state.events==='failed')return unavailable();
    if(state.events==='malformed')return Response.json({ok:true,rows:null});
    return Response.json({ok:true,rows:state.events==='empty'?[]:[event]});
   }
   if(view==='event'){
    if(state.detail==='failed')return unavailable();
    return Response.json({ok:true,event,access:{[key]:state.detail!=='denied',budgets:false},[key]:state.detail==='malformed'?undefined:state.rows,latestBudget:null});
   }
  }
  return unavailable();
 };
 w.eval(js);return {w,errors,calls,writes,state,key};
}
const newLabel=t=>t==='Payouts'?'Add to payout list':'Record expense';
for(const tab of ['Payouts','Expenses']){
 const h=fixture(tab),{w,state,writes}=h;
 try{
  await until(()=>text(w).includes('Event list unavailable'),tab+' event failure not shown');
  assert(!button(w,newLabel(tab)));assert(!text(w).includes('KES 0'));
  state.events='malformed';button(w,'Retry event list').click();await new Promise(r=>setTimeout(r,100));await until(()=>text(w).includes('Event list unavailable')&&button(w,'Retry event list'),'malformed list treated empty');
  state.events='empty';button(w,'Retry event list').click();await until(()=>text(w).includes('No events found in the returned list.'),'confirmed empty event list not shown');
  state.events='ready';button(w,'Reload event list').click();await until(()=>select(w),'event select missing');
  change(w,select(w),42);await until(()=>text(w).includes('Event records unavailable'),'detail failure hidden');assert(!button(w,newLabel(tab)));assert(!text(w).includes('KES 0'));
  for(const bad of ['denied','malformed']){state.detail=bad;button(w,'Retry event records').click();await new Promise(r=>setTimeout(r,100));await until(()=>text(w).includes('Event records unavailable')&&button(w,'Retry event records'),'bad detail accepted');assert(!button(w,newLabel(tab)));}
  state.detail='ready';button(w,'Retry event records').click();await until(()=>button(w,newLabel(tab)),'confirmed detail missing');assert(text(w).includes('KES 0'));assert.equal(writes.length,0);
  const input=()=>w.document.querySelector(tab==='Expenses'?'input[placeholder="e.g. 20 bags of colour powder"]':'input[aria-label="Crew member name"]');
  const amount=()=>w.document.querySelector('input[type="number"]');change(w,input(),'Fixture item');change(w,amount(),123);await new Promise(r=>setTimeout(r,100));
  if(tab==='Expenses'){
   button(w,'Record expense').click();await new Promise(r=>setTimeout(r,100));assert.equal(writes.length,0,'missing provenance must not send');
   change(w,w.document.querySelector('input[type="date"]'),'2026-12-31');
   change(w,w.document.querySelector('#expense-evidence-type'),'cash_receipt');
   change(w,w.document.querySelector('#expense-evidence-reference'),'Fixture receipt');
   const note=w.document.querySelector('#expense-note');Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(note,'Fixture note');note.dispatchEvent(new w.Event('input',{bubbles:true}));note.dispatchEvent(new w.Event('change',{bubbles:true}));
   state.ack='wrong';button(w,'Record expense').click();await until(()=>text(w).includes('Write outcome unconfirmed'),'wrong expense ack accepted');
   assert.equal(writes.length,1);const first=writes[0].data;assert(first.operationId);assert.equal(first.evidenceType,'cash_receipt');
   const stored=JSON.parse(w.sessionStorage.getItem('ugt:event-finance:pending:expenses'));assert.equal(stored.operationId,first.operationId);assert(!JSON.stringify(stored).includes('Fixture receipt'));
   change(w,amount(),124);button(w,'Retry same expense operation').click();await new Promise(r=>setTimeout(r,100));assert.equal(writes.length,1,'changed draft must not retry');
   change(w,amount(),123);state.ack='lost';button(w,'Retry same expense operation').click();await until(()=>writes.length===2&&state.expenseWitness&&button(w,'Check pending operation')&&!button(w,'Check pending operation').disabled,'lost commit review not shown');
   assert.equal(writes[1].data.operationId,first.operationId);assert.equal(state.rows.length,1);
   const locked=JSON.parse(w.sessionStorage.getItem('ugt:event-finance:pending:expenses'));assert.equal(locked.operationId,first.operationId);
   w.history.pushState(null,'','?tab=Dashboard');w.dispatchEvent(new w.PopStateEvent('popstate'));await until(()=>!text(w).includes('Write outcome unconfirmed'),'leave expense tab');
   w.history.pushState(null,'','?tab=Expenses');w.dispatchEvent(new w.PopStateEvent('popstate'));
   await until(()=>text(w).includes('Write outcome unconfirmed')&&button(w,'Check pending operation')&&!button(w,'Check pending operation').disabled,'remount expense pending');
   assert.equal(writes.length,2,'mount must never retry a write');assert.equal(input().value,'','raw sensitive draft is not persisted');
   button(w,'Check pending operation').click();await until(()=>button(w,'Record expense')&&!button(w,'Record expense').disabled,'explicit reconcile did not unlock');
   assert.equal(writes.length,3);assert.equal(writes[2].kind,'expense.reconcile');assert.equal(writes[2].data.operationId,first.operationId);assert.equal(input().value,'');assert.equal(state.rows.length,1);assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:expenses'),null);
  }else{
  state.ack='wrong';button(w,newLabel(tab)).click();await until(()=>text(w).includes('Write outcome unconfirmed'),'wrong acknowledgement accepted');assert.equal(writes.length,1);
  state.detail='ready';button(w,'Retry event records').click();await new Promise(r=>setTimeout(r,100));await until(()=>button(w,'Resolve unconfirmed attempt')&&button(w,newLabel(tab)),'review control absent');assert(button(w,newLabel(tab))?.disabled);assert.equal(input().value,'Fixture item');
  button(w,'Resolve unconfirmed attempt').click();await until(()=>!button(w,newLabel(tab)).disabled,'manual resolution did not unlock');
  state.ack='ready';state.readback='failed';button(w,newLabel(tab)).click();await until(()=>text(w).includes('Write outcome unconfirmed'),'ack without readback accepted');assert.equal(writes.length,2);
  state.detail='ready';state.readback='ready';button(w,'Retry event records').click();await until(()=>text(w).includes('Fixture item')&&!button(w,newLabel(tab)).disabled,'readback not verified');assert.equal(input().value,'');assert(text(w).includes('KES 123'));assert.equal(writes.length,2);
  }
  if(tab==='Payouts'){state.ack='ready';button(w,'Record paid today').click();await until(()=>text(w).includes('Paid record locked'),'paid record not verified');assert(!button(w,'Record paid today'));assert(!button(w,'Del'));assert.equal(writes.length,3);assert(text(w).includes('Recorded as paid'));}
  assert.deepEqual(h.errors,[]);
 }finally{await w.happyDOM.close()}
 console.log('PASS '+tab+' list/detail failures, empty, scoped readback, unknown mutation, form preservation');
}
for(const tab of ['Payouts','Expenses']){
 const h=fixture(tab,'crew_admin',['ops_bookings']);try{await until(()=>text(h.w).includes('Control Room'),'crew shell missing');await new Promise(r=>setTimeout(r,100));assert(!h.calls.some(c=>c[0]==='/api/admin/ops'&&c[1].includes('view=event')));assert(!button(h.w,newLabel(tab)));assert.equal(h.writes.length,0);}finally{await h.w.happyDOM.close()}
}
console.log('PASS out-of-scope crew makes no event finance request. Nominal 360px DOM only.');
{
 const h=fixture('Payouts'),{w,state,writes}=h;
 try{
  await until(()=>button(w,'Retry event list'),'event failure');
  state.events='ready';state.detail='ready';button(w,'Retry event list').click();await until(()=>select(w),'event selector');change(w,select(w),42);
  await until(()=>button(w,'Add to payout list'),'payout form');
  change(w,w.document.querySelector('input[aria-label="Crew member name"]'),'Fixture pending');change(w,w.document.querySelector('input[type="number"]'),250);await new Promise(r=>setTimeout(r,100));
  state.ack='failed';button(w,'Add to payout list').click();await until(()=>text(w).includes('Write outcome unconfirmed'),'unknown write lock');
  assert.equal(writes.length,1);assert.equal(w.sessionStorage.getItem('ugt:event-finance:pending:payouts'),'42');
  w.history.pushState(null,'','?tab=Expenses');w.dispatchEvent(new w.PopStateEvent('popstate'));await until(()=>!text(w).includes('Write outcome unconfirmed'),'left payout tab');
  w.history.pushState(null,'','?tab=Payouts');w.dispatchEvent(new w.PopStateEvent('popstate'));
  await until(()=>text(w).includes('Write outcome unconfirmed')&&button(w,'Add to payout list')?.disabled,'pending write after history');
  assert.equal(writes.length,1);assert.deepEqual(h.errors,[]);
 }finally{await w.happyDOM.close()}
}
console.log('PASS unknown mutation lock survives same-tab history without persisting amount or name.');

{
 const h=fixture('Payouts'),{w,state,writes}=h;
 const row=(id,person)=>({id,event_id:42,person,phone:'',role:'',amount:119,paid:false,paid_on:null});
 state.rows=[row(50,'Fixture pending A'),row(51,'Fixture pending B')];
 const action=(name,action)=>[...w.document.querySelectorAll('tr')].find(r=>r.textContent.includes(name))?.querySelectorAll('button')&&[...w.document.querySelectorAll('tr')].find(r=>r.textContent.includes(name))&&[...[...w.document.querySelectorAll('tr')].find(r=>r.textContent.includes(name)).querySelectorAll('button')].find(b=>b.textContent===action);
 try{
  await until(()=>button(w,'Retry event list'),'payout list');
  state.events='ready';state.detail='ready';button(w,'Retry event list').click();await until(()=>select(w),'selector');change(w,select(w),42);await until(()=>action('Fixture pending A','Record paid today'),'pending A');
  w.confirm=()=>false;action('Fixture pending A','Record paid today').click();assert.equal(writes.length,0);w.confirm=()=>true;
  state.rows[0].amount=121;state.ack='ready';action('Fixture pending A','Record paid today').click();await until(()=>text(w).includes('The selected record changed before the write'),'stale payout preflight prevented');assert.equal(writes.length,0);await until(()=>action('Fixture pending A','Record paid today')&&!action('Fixture pending A','Record paid today').disabled,'updated payout ready');
  state.ack='wrong';action('Fixture pending A','Record paid today').click();await until(()=>button(w,'Resolve unconfirmed attempt')&&action('Fixture pending A','Record paid today')?.disabled,'wrong paid ack lock');assert.equal(writes.length,1);assert(!state.rows[0].paid);
  button(w,'Resolve unconfirmed attempt').click();await until(()=>!action('Fixture pending A','Record paid today')?.disabled,'paid lock resolve');
  state.ack='ready';action('Fixture pending A','Record paid today').click();await until(()=>!action('Fixture pending A','Record paid today')&&text(w).includes('Paid record locked'),'paid confirmed');assert.equal(writes.length,2);
  await until(()=>action('Fixture pending B','Del')&&!action('Fixture pending B','Del').disabled,'pending B');
  state.ack='failed';action('Fixture pending B','Del').click();await until(()=>button(w,'Resolve unconfirmed attempt')&&action('Fixture pending B','Del')?.disabled,'failed delete lock');assert.equal(writes.length,3);
  button(w,'Resolve unconfirmed attempt').click();await until(()=>!action('Fixture pending B','Del')?.disabled,'delete lock resolve');
  state.ack='ready';action('Fixture pending B','Del').click();await until(()=>!text(w).includes('Fixture pending B')&&text(w).includes('Paid record locked'),'pending deletion readback');assert.equal(writes.length,4);assert.equal(state.rows.length,1);assert(state.rows[0].paid);assert.deepEqual(h.errors,[]);
 }finally{await w.happyDOM.close()}
}
console.log('PASS paid confirmation cancellation, wrong paid ack and successful readback; failed deletion lock and successful pending-only deletion.');
