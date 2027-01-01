import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const text=w=>w.document.body.textContent||'';
const btn=(w,t)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const until=async(fn,label)=>{for(let n=0;n<80;n++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(label)};
const change=(w,el,v)=>{assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(v));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.Event('input',{bubbles:true}));};
const lock='ugt.merch.variant.pending.v1';
const product={id:'fixture-shirt',name:'Fixture shirt',price:100,active:true,inventory_tracked:true,made_to_order:false,reorder_point:null,inventory_move_count:1,inventory_on_hand:5};
const variant={id:'7',product_id:product.id,product_name:product.name,label:'Medium',sku:'ABC',price_adjustment:5,active:true,inventory_move_count:1,inventory_on_hand:5,updated_at:'2026-01-01T00:00:00.123Z'};
const digest=async d=>Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(d)))),n=>n.toString(16).padStart(2,'0')).join('');
function fixture(width,{saved=null,ledger=new Map(),deny=false}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Merch%20Desk',width,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const writes=[],state={ack:'lost',revision:'ready'};
 w.confirm=()=>true;Object.defineProperty(w,"crypto",{value:webcrypto,configurable:true});
 if(saved)w.localStorage.setItem(lock,saved);if(deny)Object.defineProperty(w,'localStorage',{get(){throw Error('fixture denied')},configurable:true});
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@example.invalid',perms:[]});
  if(u.pathname==='/api/admin/ops'){
   if(method==='POST'){const p=JSON.parse(opts.body);writes.push(p);const d=p.data;
    if(p.kind==='merchVariant.reconcile'){const old=ledger.get(d.requestId);return old?Response.json(old):Response.json({error:'variant_not_recorded_retry_same_key'},{status:404})}
    const row={id:d.id??'8',productId:d.productId,label:d.label,sku:d.sku,priceAdjustment:d.priceAdjustment,active:d.active,revision:'2026-01-01T00:00:00.124000Z'};
    const result={ok:true,variantOperationVersion:1,requestId:d.requestId,digest:await digest(d),result:'recorded',row,rowFingerprint:await digest(row)};
    if(state.ack==='missing')return Response.json({error:'fixture unavailable'},{status:503});
    ledger.set(d.requestId,result);return state.ack==='lost'?Response.json({error:'fixture unavailable'},{status:503}):Response.json(result);
   }
   if(u.searchParams.get('view')==='merchVariantSnapshot'){
    assert.equal(u.searchParams.get('id'),'7');
    if(state.revision==='missing')return Response.json({error:'fixture unavailable'},{status:503});
    const row={id:'7',productId:product.id,label:state.revision==='stale'?'Wrong':'Medium',sku:'ABC',priceAdjustment:5,active:true,revision:'2026-01-01T00:00:00.123456Z'};
    return Response.json({ok:true,variantSnapshotVersion:1,row,fingerprint:await digest(row)});
   }
   if(u.searchParams.get('view')==='merch')return Response.json({ok:true,products:[product],suppliers:[],quotes:[],inventoryMoves:[],fulfillments:[],variants:[variant],purchaseOrders:[]});
  }
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);return {w,state,writes,ledger};
}
async function list(w){await until(()=>btn(w,'variants'),'Variants tab missing');btn(w,'variants').click();await until(()=>btn(w,'Edit'),'Variant row missing')}
async function edit(w){await list(w);btn(w,'Edit').click();await until(()=>btn(w,'Save'),'Variant form missing')}
const sku=w=>w.document.querySelector('input[placeholder="Optional internal SKU"]');
for(const width of [360,1280]){
 let h=fixture(width),{w}=h;try{
  await list(w);h.state.revision='missing';btn(w,'Edit').click();await until(()=>text(w).includes('revision unavailable'),'Missing revision allowed edit');assert(!btn(w,'Save'));
  await until(()=>!btn(w,'Edit').disabled,'Read remained busy');h.state.revision='stale';btn(w,'Edit').click();await until(()=>text(w).includes('changed since the list'),'Mismatched revision allowed edit');assert(!btn(w,'Save'));
  await until(()=>!btn(w,'Edit').disabled,'Read remained busy');h.state.revision='ready';btn(w,'Edit').click();await until(()=>btn(w,'Save'),'Exact legacy revision edit missing');
  assert([...w.document.querySelectorAll('select')].some(e=>e.disabled&&e.value===product.id));assert([...w.document.querySelectorAll('input')].some(e=>e.readOnly&&e.value==='Medium'));
  change(w,sku(w),'NEW');btn(w,'Save').click();await until(()=>h.writes.length===1&&w.localStorage.getItem(lock),'Lost acknowledgement hold missing');
  const saved=w.localStorage.getItem(lock);assert.deepEqual(Object.keys(JSON.parse(saved)).sort(),['digest','productId','requestId']);assert.equal(JSON.parse(saved).digest,await digest(h.writes[0].data));
  await w.happyDOM.close();h=fixture(width,{saved,ledger:h.ledger});w=h.w;
  await until(()=>btn(w,'Reconcile variant'),'Remount recovery missing');assert.equal(h.writes.length,0);btn(w,'Reconcile variant').click();await until(()=>!w.localStorage.getItem(lock),'Existing history not reconciled');
  h.state.ack='missing';await edit(w);btn(w,'Archive variant').click();await until(()=>h.writes.length===2&&w.localStorage.getItem(lock),'Archive hold missing');assert.equal(h.writes[1].kind,'merchVariant.delete');assert.equal(h.writes[1].data.active,false);
  const next=w.localStorage.getItem(lock);await w.happyDOM.close();h=fixture(width,{saved:next});w=h.w;await edit(w);assert.equal(h.writes.length,0);
  change(w,sku(w),'different');btn(w,'Archive variant').click();await until(()=>text(w).includes('earlier variant request is unconfirmed'),'Mismatched retry allowed');assert.equal(h.writes.length,0);
  change(w,sku(w),'ABC');h.state.ack='ok';btn(w,'Archive variant').click();await until(()=>!w.localStorage.getItem(lock),'Exact archive retry failed');assert.equal(h.writes[0].data.requestId,JSON.parse(next).requestId);
 }finally{await w.happyDOM.close()}
 const denied=fixture(width,{deny:true});try{await edit(denied.w);assert(btn(denied.w,'Save').disabled);assert(btn(denied.w,'Archive variant').disabled);assert.equal(denied.writes.length,0)}finally{await denied.w.happyDOM.close()}
}
console.log('Synthetic compiled immutable variant UI fixture passed');
