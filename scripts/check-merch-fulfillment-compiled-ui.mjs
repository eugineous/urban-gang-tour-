import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const text=w=>w.document.body.textContent||'';
const btn=(w,t)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const until=async(fn,label)=>{for(let n=0;n<80;n++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(label)};
const change=(w,el,v)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?w.HTMLTextAreaElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(v));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.Event('input',{bubbles:true}));};
const lock='ugt.merch.fulfillment.pending.v1';
const order={order_id:'fixture-order',customer_name:'Fixture buyer',customer_email:'buyer@fixture.invalid',customer_phone:'',items:[{id:'fixture-shirt',name:'Fixture shirt',quantity:1}],total:100,order_status:'paid',order_created_at:'2026-01-01T00:00:00Z',status:'new',assignee:'',handoff_method:'',reference:'',note:'',updated_at:null};
const digest=async d=>Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(d)))),n=>n.toString(16).padStart(2,'0')).join('');
function fixture(width,{saved=null,ledger=new Map(),deny=false}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Merch%20Desk',width,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const writes=[],state={ack:'lost',revision:'ready'};
 w.confirm=()=>true;Object.defineProperty(w,"crypto",{value:webcrypto,configurable:true});
 if(saved)w.localStorage.setItem(lock,saved);if(deny)Object.defineProperty(w,'localStorage',{get(){throw Error('fixture deny storage')},configurable:true});
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@example.invalid',perms:[]});
  if(u.pathname==='/api/admin/ops'){
   if(method==='POST'){const p=JSON.parse(opts.body);writes.push(p);const d=p.data;
    if(p.kind==='merchFulfillment.reconcile'){const prior=ledger.get(d.requestId);return prior?Response.json(prior):Response.json({error:'fulfillment_not_recorded_retry_same_key'},{status:404})}
    const result={ok:true,fulfillmentOperationVersion:1,requestId:d.requestId,digest:await digest(d),result:'recorded',status:d.status,orderStatus:'fulfilled',eventId:'91'};
    if(state.ack==='missing')return Response.json({error:'fixture lost'},{status:503});
    ledger.set(d.requestId,result);
    return state.ack==='lost'?Response.json({error:'fixture lost'},{status:503}):Response.json(result);
   }
   if(u.searchParams.get('view')==='merchFulfillmentSnapshot'){
    assert.equal(u.searchParams.get('orderId'),order.order_id);
    if(state.revision==='missing')return Response.json({error:'fixture unavailable'},{status:503});
    const snapshot={orderStatus:'paid',status:state.revision==='stale'?'packed':'new',assignee:'',handoffMethod:'',reference:'',note:'',updatedAt:null};
    return Response.json({ok:true,fulfillmentSnapshotVersion:1,orderId:order.order_id,snapshot,fingerprint:await digest(snapshot)});
   }
   if(u.searchParams.get('view')==='merch')return Response.json({ok:true,products:[],suppliers:[],quotes:[],inventoryMoves:[],fulfillments:[order],variants:[],purchaseOrders:[]});
  }
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);return {w,writes,state,ledger};
}
async function list(w){
 await until(()=>[...w.document.querySelectorAll('button')].some(b=>/fulfilment/i.test(b.textContent)),'Merch Desk missing');
 const tab=[...w.document.querySelectorAll('button')].find(b=>/^fulfilment(?:\s|$)/i.test(b.textContent.trim()));assert(tab);tab.click();
 await until(()=>btn(w,'Open'),'Fulfilment order missing');
}
async function open(w){await list(w);btn(w,'Open').click();await until(()=>btn(w,'Save'),'Fulfilment edit missing');}
async function fill(w,ref='Fixture proof'){
 const selects=[...w.document.querySelectorAll('select')];
 change(w,selects.find(e=>[...e.options].some(o=>o.value==='delivered')),'delivered');
 change(w,selects.find(e=>[...e.options].some(o=>o.value==='courier')),'delivery');
 change(w,w.document.querySelector('input[placeholder="Staff member"]'),'Fixture staff');
 change(w,w.document.querySelector('input[placeholder="Verified handover or tracking reference"]'),ref);
 change(w,w.document.querySelector('input[type="date"]'),'2026-01-01');await new Promise(r=>setTimeout(r,100));
}
for(const width of [360,1280]){
 let h=fixture(width),{w}=h;try{
  await list(w);h.state.revision='missing';btn(w,'Open').click();await until(()=>text(w).includes('revision unavailable'),'Missing revision accepted');assert(!btn(w,'Save'));assert.equal(h.writes.length,0);
  await until(()=>!btn(w,'Open').disabled,'Missing revision remained busy');h.state.revision='stale';btn(w,'Open').click();await until(()=>text(w).includes('changed since the list'),'Conflicting snapshot accepted');assert(!btn(w,'Save'));assert.equal(h.writes.length,0);
  await until(()=>!btn(w,'Open').disabled,'Stale read remained busy');h.state.revision='ready';btn(w,'Open').click();await until(()=>btn(w,'Save'),'Legacy list without revision could not open');const selects=[...w.document.querySelectorAll('select')];change(w,selects.find(e=>[...e.options].some(o=>o.value==='delivered')),'delivered');btn(w,'Save').click();await until(()=>text(w).includes('actual reported date'),'Evidence missing not rejected');assert.equal(h.writes.length,0);
  await fill(w);btn(w,'Save').click();await until(()=>h.writes.length===1&&w.localStorage.getItem(lock),'Lost acknowledgement marker missing');
  const saved=w.localStorage.getItem(lock),key=JSON.parse(saved);assert.deepEqual(Object.keys(key).sort(),['digest','orderId','requestId']);assert.equal(key.digest,await digest(h.writes[0].data));
  await w.happyDOM.close();h=fixture(width,{saved,ledger:h.ledger});w=h.w;
  await until(()=>btn(w,'Reconcile fulfilment'),'Remount reconcile button missing');assert.equal(h.writes.length,0);btn(w,'Reconcile fulfilment').click();await until(()=>!w.localStorage.getItem(lock),'Existing operation not reconciled');assert.equal(h.writes[0].kind,'merchFulfillment.reconcile');
  h.state.ack='missing';await open(w);await fill(w);btn(w,'Save').click();await until(()=>h.writes.length===2&&w.localStorage.getItem(lock),'Second hold missing');const next=w.localStorage.getItem(lock);
  await w.happyDOM.close();h=fixture(width,{saved:next});w=h.w;await open(w);assert.equal(h.writes.length,0);
  await fill(w,'Mismatch');btn(w,'Save').click();await until(()=>text(w).includes('earlier request is unconfirmed'),'Mismatch submitted');assert.equal(h.writes.length,0);
  await fill(w);h.state.ack='ok';btn(w,'Save').click();await until(()=>!w.localStorage.getItem(lock),'Exact retry not resolved');assert.equal(h.writes[0].data.requestId,JSON.parse(next).requestId);
 }finally{await w.happyDOM.close()}
 const h2=fixture(width,{deny:true});try{await open(h2.w);assert(btn(h2.w,'Save').disabled);assert.equal(h2.writes.length,0)}finally{await h2.w.happyDOM.close()}
}
console.log('Synthetic compiled fulfilment workflow fixture passed');
