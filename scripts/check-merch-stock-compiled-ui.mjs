import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const text=w=>w.document.body.textContent||'';
const btn=(w,t)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const until=async(fn,label)=>{for(let n=0;n<80;n++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(label)};
const change=(w,el,v)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(v));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.Event('input',{bubbles:true}));};
for(const width of [360,1280]){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Merch%20Desk',width,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const writes=[],errors=[],product={id:'fixture-product',name:'Fixture stock',price:100,active:true,inventory_tracked:true,made_to_order:false,reorder_point:null,inventory_move_count:1,inventory_on_hand:10};
 let ack='unversioned',ready=true;
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.confirm=()=>true;Object.defineProperty(w,"crypto",{value:webcrypto,configurable:true});
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@example.invalid',perms:[]});
  if(u.pathname==='/api/admin/ops'){
   if(method==='POST'){
    const p=JSON.parse(opts.body);writes.push(p);
    const d=p.data,row={id:105,product_id:d.productId,variant_id:d.variantId,quantity:d.quantity,move_type:d.moveType,note:d.note,reference:d.reference};
    return ack==='unversioned'?Response.json({ok:true,row}):ack==='conflict'?Response.json({error:'stock_changed_review_required'},{status:409}):Response.json({ok:true,row,requestId:d.requestId,stockOperationVersion:1});
   }
   if(u.searchParams.get('view')==='merch')return ready?Response.json({ok:true,products:[product],suppliers:[],quotes:[],inventoryMoves:[],fulfillments:[],variants:[],purchaseOrders:[]}):Response.json({error:'fixture_unavailable'},{status:503});
  }
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 try{
  w.eval(js);await until(()=>btn(w,'+ Stock move'),'Merch Desk did not load');
  const edit=async()=>{btn(w,'+ Stock move').click();await until(()=>btn(w,'Save'),'Stock form missing');change(w,[...w.document.querySelectorAll('select')].find(el=>[...el.options].some(x=>x.value==='fixture-product')),'fixture-product');change(w,w.document.querySelector('input[type=number]'),2);await new Promise(r=>setTimeout(r,100))};
  await edit();btn(w,'Save').click();await until(()=>text(w).includes('Stock operation not confirmed.'),'Unversioned acknowledgement accepted');assert.equal(writes.length,1);assert.equal(writes[0].kind,'merchInventory.record');assert.equal(writes[0].data.expected.balance,10);assert.equal(writes[0].data.expected.count,1);assert.equal(w.localStorage.getItem('ugt.merch.stock.pending.v1'),writes[0].data.requestId);
  await until(()=>btn(w,'Clear hold after review')&&!btn(w,'Clear hold after review').disabled,'Review button unavailable');assert(btn(w,'Save').disabled);btn(w,'Clear hold after review').click();await until(()=>btn(w,'+ Stock move'),'Hold did not clear');
  ack='conflict';await edit();btn(w,'Save').click();await until(()=>writes.length===2&&!w.localStorage.getItem('ugt.merch.stock.pending.v1'),'Stale conflict not handled');assert.notEqual(writes[0].data.requestId,writes[1].data.requestId);
  await until(()=>!btn(w,'Save').disabled,'Stale review did not refresh');ack='ready';btn(w,'Save').click();await until(()=>btn(w,'+ Stock move'),'Versioned acknowledgement not accepted');assert.equal(writes.length,3);assert.equal(w.localStorage.getItem('ugt.merch.stock.pending.v1'),null);assert.deepEqual(errors,[]);
 }finally{await w.happyDOM.close()}
}
console.log('Compiled manual stock UI fixture passed');
