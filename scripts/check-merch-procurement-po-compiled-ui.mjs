import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const lock='ugt.merch.procurement.pending.v1';const txt=w=>w.document.body.textContent||'';const btn=(w,t)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const until=async(fn,label)=>{for(let n=0;n<100;n++){if(fn())return;await new Promise(r=>setTimeout(r,30))}throw Error(label)};
function change(w,el,v){assert(el);const proto=el.tagName==='SELECT'?w.HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?w.HTMLTextAreaElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,String(v));el.dispatchEvent(new w.Event('change',{bubbles:true}));el.dispatchEvent(new w.Event('input',{bubbles:true}));}
async function digest(d){return Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(d)))),n=>n.toString(16).padStart(2,'0')).join('')}
const product={id:'fixture-product',name:'Fixture product',price:100,active:true,inventory_tracked:true,made_to_order:false,reorder_point:null,inventory_move_count:0,inventory_on_hand:0};
const supplier={id:1,name:'Fixture supplier',status:'active',service:'Print',contact_name:'',phone:'',email:'',location:'',lead_days:null,minimum_order:null,notes:''};
const quote={id:1,supplier_id:1,product_id:product.id,supplier_name:supplier.name,product_name:product.name,retail_price:100,production_method:'print',minimum_quantity:5,unit_cost:10,setup_cost:0,valid_until:null,note:'Fixture quote source',purchase_order_count:1};
const snapshot={id:'42',supplierId:1,quoteId:1,productId:product.id,quantity:10,status:'draft',reference:'',note:'Initial note',updatedAt:'2027-01-01T01:00:00.000Z'};
const fromRow=r=>({id:r.id,supplier_id:r.supplierId,quote_id:r.quoteId,product_id:r.productId,supplier_name:supplier.name,product_name:product.name,production_method:'print',status:r.status,quantity:r.quantity,reference:r.reference,note:r.note,updated_at:r.updatedAt});
function fixture(width,{saved=null,deny=false,ledger=new Map(),rows=[snapshot]}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Merch%20Desk',width,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}}),writes=[],errors=[],state={ack:'ready',rows:[...rows]};
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));Object.defineProperty(w,'crypto',{value:webcrypto,configurable:true});w.confirm=()=>true;
 if(saved)w.sessionStorage.setItem(lock,saved);if(deny)Object.defineProperty(w,'sessionStorage',{get(){throw Error('fixture storage denied')},configurable:true});
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',email:'fixture@example.invalid',perms:[]});
 if(u.pathname==='/api/admin/ops'&&method==='POST'){
  const p=JSON.parse(opts.body);writes.push(p);const d=p.data;
  if(p.kind==='merchProcurement.reconcile')return ledger.has(d.requestId)?Response.json(ledger.get(d.requestId)):Response.json({error:'procurement_operation_not_recorded_retry_same_key'},{status:404});
  let canonical,row;
  if(p.kind==='merchPurchaseOrder.save'){
   const order={supplierId:d.supplierId,quoteId:d.quoteId,productId:d.productId,quantity:d.quantity,status:d.status,reference:d.reference,note:d.note};
   canonical={kind:p.kind,requestId:d.requestId,id:d.id===null?null:String(d.id),order,quote:d.quote,expected:d.expected};row={id:d.id===null?'43':String(d.id),...order,updatedAt:'2027-01-01T02:00:00.000Z'};
  }else{assert.equal(p.kind,'merchPurchaseOrder.cancel');canonical={kind:p.kind,requestId:d.requestId,expected:d.expected};row={...d.expected,status:'cancelled',updatedAt:'2027-01-01T03:00:00.000Z'};}
  const result={ok:true,procurementVersion:1,kind:p.kind,requestId:d.requestId,digest:await digest(canonical),result:'recorded',row,rowRevision:await digest(row)};state.rows=[...state.rows.filter(x=>x.id!==row.id),row];ledger.set(d.requestId,result);
  if(state.ack==='lost')return Response.json({error:'fixture_unknown'},{status:503});return Response.json(result);
 }
 if(u.pathname==='/api/admin/ops'&&u.searchParams.get('view')==='merch')return Response.json({ok:true,products:[product],suppliers:[supplier],quotes:[quote],inventoryMoves:[],fulfillments:[],variants:[],purchaseOrders:state.rows.map(fromRow)});return Response.json({error:'fixture_unavailable'},{status:503});};w.eval(js);return {w,writes,errors,state,ledger};
}
async function production(w){await until(()=>btn(w,'production'),'production tab absent');btn(w,'production').click();await until(()=>btn(w,'+ Production order'),'production desk missing')}
for(const width of [360,1280]){
 let f=fixture(width),{w}=f;
 try{
  await production(w);btn(w,'Open').click();await until(()=>btn(w,'Save'),'order editor missing');const selects=[...w.document.querySelectorAll('select')];assert(selects[0].disabled&&selects[1].disabled&&selects[2].disabled);const num=w.document.querySelector('input[type="number"]');assert(num?.disabled);const status=selects.find(s=>[...s.options].some(o=>o.value==='approved'));assert(status);assert.deepEqual([...status.options].map(x=>x.value),['draft','approved','cancelled']);
  change(w,status,'approved');await new Promise(r=>setTimeout(r,50));f.state.ack='lost';btn(w,'Save').click();await until(()=>f.writes.length===1&&w.sessionStorage.getItem(lock)&&txt(w).includes('Procurement request not confirmed'),'lost production approval hold missing');assert.deepEqual(f.writes[0].data.expected,snapshot);assert.equal(f.writes[0].data.status,'approved');
  const marker=w.sessionStorage.getItem(lock);assert.deepEqual(Object.keys(JSON.parse(marker)).sort(),['digest','kind','requestId']);assert(!marker.includes('Initial note'));
  await w.happyDOM.close();f=fixture(width,{saved:marker,ledger:f.ledger,rows:f.state.rows});w=f.w;await until(()=>btn(w,'Reconcile procurement'),'remount pending missing');assert.equal(f.writes.length,0);btn(w,'Reconcile procurement').click();await until(()=>!w.sessionStorage.getItem(lock),'production reconcile not confirmed');assert.equal(f.writes.length,1);
  await production(w);btn(w,'Open').click();await until(()=>btn(w,'Save'),'approved order editor missing');const status2=[...w.document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.value==='sent'));assert.deepEqual([...status2.options].map(x=>x.value),['approved','sent','cancelled']);btn(w,'Cancel').click();await until(()=>btn(w,'+ Production order'),'production after cancel editing');
  btn(w,'Cancel').click();await until(()=>f.state.rows[0].status==='cancelled'&&!w.sessionStorage.getItem(lock),'cancelled order not confirmed');assert.equal(f.writes[1].kind,'merchPurchaseOrder.cancel');assert.equal(f.writes[1].data.expected.status,'approved');assert.deepEqual(f.errors,[]);
 }finally{await w.happyDOM.close()}
 console.log('PASS production order verified locked fields, one-step transition, unknown response reconciliation and cancel; nominal DOM',width);
}
