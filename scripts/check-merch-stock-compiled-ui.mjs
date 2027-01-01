import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const text=w=>w.document.body.textContent||'';
const btn=(w,t)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const until=async(fn,label)=>{for(let n=0;n<80;n++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(label)};
const change=(w,el,v)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(v));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.Event('input',{bubbles:true}));};
const lock='ugt.merch.stock.pending.v1';
const product={id:'fixture-product',name:'Fixture stock',price:100,active:true,inventory_tracked:true,made_to_order:false,reorder_point:null,inventory_move_count:1,inventory_on_hand:10};
async function digest(d){return Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(d)))),n=>n.toString(16).padStart(2,'0')).join('')}
function fixture(width,{saved=null,deny=false,ledger=new Map()}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Merch%20Desk',width,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const writes=[],errors=[],state={ack:'lost'};
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.confirm=()=>true;Object.defineProperty(w,"crypto",{value:webcrypto,configurable:true});
 if(saved)w.localStorage.setItem(lock,saved);
 if(deny)Object.defineProperty(w,"localStorage",{get(){throw Error('fixture storage denied')},configurable:true});
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@example.invalid',perms:[]});
  if(u.pathname==='/api/admin/ops'){
   if(method==='POST'){
    const p=JSON.parse(opts.body);writes.push(p);const d=p.data;
    if(p.kind==='merchInventory.reconcile'){
     const old=ledger.get(d.requestId);
     if(!old)return Response.json({error:'stock_operation_not_recorded_retry_same_key'},{status:404});
     return Response.json(old);
    }
    const hash=await digest(d),row={id:105,product_id:d.productId,variant_id:d.variantId,quantity:d.quantity,move_type:d.moveType,note:d.note,reference:d.reference};
    const result={ok:true,row,requestId:d.requestId,digest:hash,stockOperationVersion:1,result:'recorded'};
    if(state.ack==='lost'){ledger.set(d.requestId,result);return Response.json({error:'fixture_unknown'},{status:503})}
    if(state.ack==='missing')return Response.json({error:'fixture_unknown'},{status:503});
    ledger.set(d.requestId,result);return Response.json(result);
   }
   if(u.searchParams.get('view')==='merch')return Response.json({ok:true,products:[product],suppliers:[],quotes:[],inventoryMoves:[],fulfillments:[],variants:[],purchaseOrders:[]});
  }
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);return {w,writes,errors,state,ledger};
}
const edit=async(w,n=2)=>{btn(w,'+ Stock move').click();await until(()=>btn(w,'Save'),'Stock form missing');change(w,[...w.document.querySelectorAll('select')].find(el=>[...el.options].some(x=>x.value==='fixture-product')),'fixture-product');change(w,w.document.querySelector('input[type=number]'),n);await new Promise(r=>setTimeout(r,100))};
for(const width of [360,1280]){
 let h=fixture(width),{w}=h;
 try{
  await until(()=>btn(w,'+ Stock move'),'Merch Desk did not load');
  await edit(w);btn(w,'Save').click();await until(()=>h.writes.length===1&&w.localStorage.getItem(lock)&&text(w).includes('Stock operation not confirmed:'),'Lost acknowledgement hold missing');
  const saved=w.localStorage.getItem(lock),key=JSON.parse(saved);
  assert.deepEqual(Object.keys(key).sort(),['digest','productId','requestId']);assert.equal(key.digest,await digest(h.writes[0].data));
  assert.equal(h.writes[0].data.expected.balance,10);
  await w.happyDOM.close();h=fixture(width,{saved,ledger:h.ledger});w=h.w;
  await until(()=>btn(w,'Reconcile stock operation'),'Remount recovery missing');assert.equal(h.writes.length,0);
  btn(w,'Reconcile stock operation').click();await until(()=>!w.localStorage.getItem(lock),'Committed movement not reconciled');assert.equal(h.writes.length,1);assert.equal(h.writes[0].kind,'merchInventory.reconcile');
  await until(()=>btn(w,'+ Stock move'),'Desk not refreshed');
  h.state.ack='missing';await edit(w);btn(w,'Save').click();await until(()=>h.writes.length===2&&w.localStorage.getItem(lock),'Missing operation hold absent');
  const second=w.localStorage.getItem(lock);await w.happyDOM.close();h=fixture(width,{saved:second});w=h.w;
  await until(()=>btn(w,'Reconcile stock operation'),'Missing remount reconcile absent');assert.equal(h.writes.length,0);btn(w,'Reconcile stock operation').click();await until(()=>h.writes.length===1,'Reconcile not submitted');assert.equal(w.localStorage.getItem(lock),second);
  await until(()=>btn(w,'+ Stock move'),'Desk absent');await edit(w,3);btn(w,'Save').click();await until(()=>text(w).includes('Draft does not exactly match'),'Mismatched retry accepted');assert.equal(h.writes.length,1);
  change(w,w.document.querySelector('input[type=number]'),2);h.state.ack='ready';btn(w,'Save').click();await until(()=>!w.localStorage.getItem(lock),'Exact retry did not resolve');assert.equal(h.writes.length,2);assert.equal(h.writes[1].data.requestId,JSON.parse(second).requestId);
 }finally{await w.happyDOM.close()}
 const denied=fixture(width,{deny:true});try{await until(()=>btn(denied.w,'+ Stock move'),'Storage denied view missing');await edit(denied.w);assert(btn(denied.w,'Save').disabled);assert.equal(denied.writes.length,0)}finally{await denied.w.happyDOM.close()}
}
console.log('Compiled manual stock remount/reconciliation fixture passed');
