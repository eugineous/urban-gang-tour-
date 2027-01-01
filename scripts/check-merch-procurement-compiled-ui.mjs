import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const lock='ugt.merch.procurement.pending.v1';
const txt=w=>w.document.body.textContent||'';
const btn=(w,t)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const until=async(fn,label)=>{for(let n=0;n<90;n++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(label)};
const change=(w,el,v)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?w.HTMLTextAreaElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(v));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.Event('input',{bubbles:true}));};
async function digest(d){return Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(d)))),n=>n.toString(16).padStart(2,'0')).join('')}
const product={id:'fixture-product',name:'Fixture product',price:100,active:true,inventory_tracked:true,made_to_order:false,reorder_point:null,inventory_move_count:0,inventory_on_hand:0};
const supplier={id:1,name:'Fixture supplier',status:'active',service:'Print',contact_name:'',phone:'',email:'',location:'',lead_days:null,minimum_order:null,notes:''};
const retainedQuote={id:1,supplier_id:1,product_id:product.id,supplier_name:supplier.name,product_name:product.name,retail_price:100,production_method:'print',minimum_quantity:null,unit_cost:null,setup_cost:null,valid_until:null,note:'Retained source',purchase_order_count:0};
function fixture(width,{saved=null,deny=false,ledger=new Map()}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Merch%20Desk',width,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const writes=[],errors=[],state={ack:'lost'};
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 Object.defineProperty(w,'crypto',{value:webcrypto,configurable:true});
 if(saved)w.sessionStorage.setItem(lock,saved);
 if(deny)Object.defineProperty(w,'sessionStorage',{get(){throw Error('fixture storage denied')},configurable:true});
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@example.invalid',perms:[]});
  if(u.pathname==='/api/admin/ops'&&method==='POST'){
   const p=JSON.parse(opts.body);writes.push(p);const d=p.data;
   if(p.kind==='merchProcurement.reconcile'){
    return ledger.has(d.requestId)?Response.json(ledger.get(d.requestId)):Response.json({error:'procurement_operation_not_recorded_retry_same_key'},{status:404});
   }
   assert.equal(p.kind,'merchQuote.save');
   const quote={supplierId:d.supplierId,productId:d.productId,productionMethod:d.productionMethod,minimumQuantity:d.minimumQuantity,unitCost:d.unitCost,setupCost:d.setupCost,validUntil:d.validUntil||null,note:d.note};
   const canonical={kind:p.kind,requestId:d.requestId,quote},row={id:105,...quote};
   const result={ok:true,procurementVersion:1,kind:p.kind,requestId:d.requestId,digest:await digest(canonical),result:'recorded',row,rowRevision:await digest(row)};
   if(state.ack==='lost'){ledger.set(d.requestId,result);return Response.json({error:'fixture_unknown'},{status:503})}
   if(state.ack==='missing')return Response.json({error:'fixture_unknown'},{status:503});
   if(state.ack==='wrong'){const forged={...row,note:'wrong fixture'};return Response.json({...result,row:forged,rowRevision:await digest(forged)})}
   ledger.set(d.requestId,result);return Response.json(result);
  }
  if(u.pathname==='/api/admin/ops'&&u.searchParams.get('view')==='merch')return Response.json({ok:true,products:[product],suppliers:[supplier],quotes:[retainedQuote],inventoryMoves:[],fulfillments:[],variants:[],purchaseOrders:[]});
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);return {w,writes,errors,state,ledger};
}
const edit=async(w,note='Fixture verbal quote source')=>{
 btn(w,'+ Quote').click();await until(()=>btn(w,'Save'),'Quote form missing');
 const selects=[...w.document.querySelectorAll('select')];
 change(w,selects.find(el=>[...el.options].some(x=>x.value==='1')),'1');
 change(w,selects.find(el=>[...el.options].some(x=>x.value===product.id)),product.id);
 change(w,w.document.querySelector('textarea'),note);
 await new Promise(r=>setTimeout(r,100));
};
for(const width of [360,1280]){
 let h=fixture(width),{w}=h;
 try{
  await until(()=>btn(w,'+ Quote'),'Merch Desk did not load');
  await edit(w);btn(w,'Save').click();await until(()=>h.writes.length===1&&w.sessionStorage.getItem(lock)&&txt(w).includes('Procurement request not confirmed:'),'Lost quote acknowledgement hold missing');
  const saved=w.sessionStorage.getItem(lock);assert.deepEqual(Object.keys(JSON.parse(saved)).sort(),['digest','kind','requestId']);
  await w.happyDOM.close();h=fixture(width,{saved,ledger:h.ledger});w=h.w;
  await until(()=>btn(w,'Reconcile procurement'),'Remount recovery missing');assert.equal(h.writes.length,0);
  btn(w,'Reconcile procurement').click();await until(()=>!w.sessionStorage.getItem(lock),'Committed quote not reconciled');assert.equal(h.writes.length,1);
  await until(()=>btn(w,'+ Quote'),'Desk not refreshed');
  h.state.ack='missing';await edit(w);btn(w,'Save').click();await until(()=>h.writes.length===2&&w.sessionStorage.getItem(lock),'Unrecorded hold missing');
  const second=w.sessionStorage.getItem(lock);
  await w.happyDOM.close();h=fixture(width,{saved:second});w=h.w;
  await until(()=>btn(w,'Reconcile procurement'),'Remount marker missing');assert.equal(h.writes.length,0);
  btn(w,'Reconcile procurement').click();await until(()=>h.writes.length===1,'Reconcile not submitted');
  await until(()=>btn(w,'+ Quote'),'Desk absent');await edit(w,'Changed quote source');btn(w,'Save').click();
  await until(()=>txt(w).includes('Restore its exact draft'),'Changed draft was accepted');assert.equal(h.writes.length,1);
  change(w,w.document.querySelector('textarea'),'Fixture verbal quote source');
  h.state.ack='wrong';btn(w,'Save').click();await until(()=>h.writes.length===2&&txt(w).includes('Outcome unconfirmed'),'Wrong ack did not preserve marker');assert.equal(w.sessionStorage.getItem(lock),second);
  h.state.ack='ready';btn(w,'Save').click();await until(()=>!w.sessionStorage.getItem(lock),'Exact retry did not resolve');assert.equal(h.writes.length,3);assert.equal(h.writes[2].data.requestId,JSON.parse(second).requestId);
 }finally{await w.happyDOM.close()}
 const denied=fixture(width,{deny:true});try{await until(()=>btn(denied.w,'+ Quote'),'Storage denied view missing');await edit(denied.w);assert(btn(denied.w,'Save').disabled);assert.equal(denied.writes.length,0)}finally{await denied.w.happyDOM.close()}
}
console.log('Compiled procurement quote recovery fixture passed');
