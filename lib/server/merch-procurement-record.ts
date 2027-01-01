import {ProcurementError,procurementDigest,procurementSame,quoteSnapshot,orderSnapshot,orderStates,type ProcurementInput,type ProcurementKey} from '../merch-procurement-contract';
import {parseStock,fingerprint} from './merch-stock-record';
type Client={query<T=any>(sql:string,args?:any[]):Promise<{rows:T[]}>};
const fail=(code:string,status=409):never=>{throw new ProcurementError(code,status)};
const action='ops.merch.procurement.record';
const actorOf=(actor:string)=>{if(typeof actor!=='string'||!actor.trim()||actor.trim()==='admin')return fail('procurement_actor_unverified',503);return actor.trim().toLowerCase()};
const quoteSql='SELECT id,supplier_id,product_id,production_method,minimum_quantity,unit_cost,setup_cost,valid_until::text AS valid_until,note FROM merch_supplier_quotes WHERE id=$1';
const orderSql='SELECT id,supplier_id,quote_id,product_id,quantity,status,reference,note,updated_at FROM merch_purchase_orders WHERE id=$1';
async function locked<T>(client:Client,f:()=>Promise<T>){
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{
  await client.query("SET LOCAL lock_timeout='3s'");
  // Shared with stock receipts, then row locks. Never hold across provider calls.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:merch-inventory:v1'))");
  const result=await f();await client.query('COMMIT');return result;
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error}
}
async function lookup(client:Client,key:ProcurementKey,actor:string){
 const prior=(await client.query("SELECT actor,detail FROM audit_log WHERE action=$1 AND detail->>'procurementVersion'='1' AND detail->>'requestId'=$2 LIMIT 2",[action,key.requestId])).rows;
 if(!prior.length)return null;
 const a=prior[0],d=typeof a.detail==='string'?JSON.parse(a.detail):a.detail;
 if(prior.length!==1||a.actor!==actor||d.digest!==key.digest||d.kind!==key.kind)fail('procurement_operation_conflict');
 if(d.result==='rejected'&&typeof d.reason==='string')return {...key,ok:true,procurementVersion:1,result:'rejected' as const,reason:d.reason,row:null,replayed:true};
 if(d.result!=='recorded'||typeof d.rowId!=='string'||!/^\d+$/.test(d.rowId)||typeof d.revision!=='string')fail('procurement_readback_requires_review');
 const quote=key.kind==='merchQuote.save';
 const rows=(await client.query(quote?quoteSql:orderSql,[d.rowId])).rows;
 if(rows.length!==1)fail('procurement_readback_requires_review');
 const snapshot=quote?quoteSnapshot(rows[0]):orderSnapshot(rows[0]);
 if(await procurementDigest(snapshot)!==d.revision)fail('procurement_readback_requires_review');
 return {...key,ok:true,procurementVersion:1,result:'recorded' as const,row:snapshot,rowRevision:d.revision,replayed:true};
}
export async function reconcileProcurement(client:Client,key:ProcurementKey,actor:string){
 return locked(client,async()=>{const result=await lookup(client,key,actorOf(actor));if(!result)fail('procurement_operation_not_recorded_retry_same_key',404);return result!});
}
async function receiptProof(client:Client,productId:string,reference:string,quantity:number,orderId:string){
 // No reuse of a receipt reference between purchase orders, even for another product.
 const other=(await client.query("SELECT id FROM merch_purchase_orders WHERE reference=$1 AND id<>$2 LIMIT 1",[reference,orderId])).rows;
 if(other.length)return false;
 const crossProduct=(await client.query("SELECT id FROM merch_inventory_moves WHERE reference=$1 AND move_type='received' AND product_id IS DISTINCT FROM $2 LIMIT 1",[reference,productId])).rows;
 if(crossProduct.length)return false;
 const receipts=(await client.query("SELECT id,product_id,variant_id,quantity,move_type,note,reference FROM merch_inventory_moves WHERE product_id=$1 AND move_type='received' AND reference=$2 FOR UPDATE",[productId,reference])).rows;
 if(!receipts.length||receipts.reduce((n,r)=>n+Number(r.quantity),0)!==quantity)return false;
 for(const r of receipts){
  const audit=(await client.query("SELECT actor,detail FROM audit_log WHERE action='ops.merch.inventory.record' AND detail->>'stock_operation_version'='1' AND detail->>'id'=$1 LIMIT 2",[String(r.id)])).rows;
  if(audit.length!==1||!audit[0].actor||audit[0].actor==='admin')return false;
  const d=typeof audit[0].detail==='string'?JSON.parse(audit[0].detail):audit[0].detail;
  if(d.result!=='recorded'||d.productId!==productId||d.moveType!=='received'||Number(d.quantity)!==Number(r.quantity))return false;
  try{
   const stock=parseStock({requestId:d.requestId,productId:r.product_id,variantId:r.variant_id===null?null:Number(r.variant_id),quantity:Number(r.quantity),moveType:r.move_type,note:r.note,reference:r.reference,expected:d.expected,reorderPoint:d.reorderPoint});
   if(await fingerprint(stock)!==d.fingerprint)return false;
  }catch{return false}
 }
 return true;
}
export async function recordProcurement(client:Client,x:ProcurementInput,actor:string){
 actor=actorOf(actor);const key={kind:x.kind,requestId:x.requestId,digest:await procurementDigest(x)};
 return locked(client,async()=>{
  const prior=await lookup(client,key,actor);if(prior)return prior;
  const witness=async(detail:any)=>{
   const payload={procurementVersion:1,...key,...detail};
   const inserted=(await client.query('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb) RETURNING id',[actor,action,JSON.stringify(payload)])).rows;
   if(inserted.length!==1)fail('procurement_audit_unverified',503);
   const verified=(await client.query('SELECT id FROM audit_log WHERE id=$1 AND actor=$2 AND action=$3 AND detail=$4::jsonb',[inserted[0].id,actor,action,JSON.stringify(payload)])).rows;
   if(verified.length!==1)fail('procurement_audit_unverified',503);
   const result=await lookup(client,key,actor);if(!result)fail('procurement_audit_unverified',503);
   return {...result!,replayed:false};
  };
  const reject=(reason:string)=>witness({result:'rejected',reason});
  const saved=async(row:any,expected:any)=>{
   const snapshot=x.kind==='merchQuote.save'?quoteSnapshot(row):orderSnapshot(row);
   const {id,...actual}=snapshot;
   const noTime=(v:any)=>{const {updatedAt,...rest}=v;return rest};
   if(!procurementSame(noTime(actual),expected))fail('procurement_write_readback_mismatch',503);
   return witness({result:'recorded',rowId:String(id),revision:await procurementDigest(snapshot)});
  };
  if(x.kind==='merchQuote.save'){
   const q=x.quote;
   const supplier=(await client.query('SELECT id,status FROM merch_suppliers WHERE id=$1 FOR UPDATE',[q.supplierId])).rows[0];
   const product=(await client.query('SELECT id FROM products WHERE id=$1 FOR UPDATE',[q.productId])).rows[0];
   if(!supplier||!['prospect','active','paused'].includes(supplier.status)||!product)return reject('invalid_supplier_or_product');
   const row=(await client.query('INSERT INTO merch_supplier_quotes(supplier_id,product_id,production_method,minimum_quantity,unit_cost,setup_cost,valid_until,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[q.supplierId,q.productId,q.productionMethod,q.minimumQuantity,q.unitCost,q.setupCost,q.validUntil,q.note])).rows;
   if(row.length!==1)fail('procurement_write_unverified',503);
   const read=(await client.query(quoteSql,[row[0].id])).rows;
   if(read.length!==1)fail('procurement_write_unverified',503);
   return saved(read[0],q);
  }
  const expected=x.expected;
  const order=x.kind==='merchPurchaseOrder.cancel'?{...x.expected,status:'cancelled'}:x.order;
  const orderId=x.kind==='merchPurchaseOrder.cancel'?x.expected.id:x.id;
  const supplier=(await client.query('SELECT id,status FROM merch_suppliers WHERE id=$1 FOR UPDATE',[order.supplierId])).rows[0];
  const product=(await client.query('SELECT id FROM products WHERE id=$1 FOR UPDATE',[order.productId])).rows[0];
  const quote=(await client.query(quoteSql+' FOR UPDATE',[order.quoteId])).rows[0];
  if(!supplier||!product||!quote)return reject('quote_relationship_mismatch');
  const actualQuote=quoteSnapshot(quote);
  if(actualQuote.supplierId!==order.supplierId||actualQuote.productId!==order.productId||x.kind==='merchPurchaseOrder.save'&&!procurementSame(actualQuote,x.quote))return reject('quote_relationship_mismatch');
  if(orderId===null){
   if(supplier.status!=='active')return reject('supplier_not_active');
   const now=(await client.query("SELECT to_char(now() AT TIME ZONE 'Africa/Nairobi','YYYY-MM-DD') AS date")).rows[0]?.date;
   if(typeof now!=='string')fail('procurement_date_unverified',503);
   if(actualQuote.validUntil&&actualQuote.validUntil<now)return reject('quote_expired_record_a_current_quote');
   if(actualQuote.minimumQuantity!==null&&order.quantity<actualQuote.minimumQuantity)return reject('quantity_below_verified_quote_minimum');
   if(order.status!=='draft')return reject('new_production_order_must_be_draft');
  }else{
   const existing=(await client.query(orderSql+' FOR UPDATE',[orderId])).rows[0];
   if(!existing||!expected||!procurementSame(orderSnapshot(existing),expected))return reject('production_order_changed_review_required');
   if(['received','cancelled'].includes(expected.status))return reject('production_order_is_closed');
   if(expected.supplierId!==order.supplierId||expected.productId!==order.productId||expected.quoteId!==order.quoteId||expected.quantity!==order.quantity)return reject('production_order_relationship_locked');
   if(expected.reference&&expected.reference!==order.reference||!order.note.startsWith(expected.note))return reject('production_order_history_preserved');
   if(order.status!==expected.status&&order.status!=='cancelled'&&orderStates.indexOf(order.status as any)!==orderStates.indexOf(expected.status as any)+1)return reject('production_order_invalid_transition');
   if(expected.status==='draft'&&order.status==='approved'){
    const now=(await client.query("SELECT to_char(now() AT TIME ZONE 'Africa/Nairobi','YYYY-MM-DD') AS date")).rows[0]?.date;
    if(typeof now!=='string')fail('procurement_date_unverified',503);
    if(supplier.status!=='active')return reject('supplier_not_active');
    if(actualQuote.validUntil&&actualQuote.validUntil<now)return reject('quote_expired_record_a_current_quote');
    if(actualQuote.minimumQuantity!==null&&order.quantity<actualQuote.minimumQuantity)return reject('quantity_below_verified_quote_minimum');
   }
   if(order.status==='received'&&(!order.reference||!await receiptProof(client,order.productId,order.reference,order.quantity,orderId)))return reject('receipt_reference_unverified_or_used');
  }
  const vals=[order.supplierId,order.quoteId,order.productId,order.status,order.quantity,order.reference,order.note];
  const result=orderId===null?(await client.query('INSERT INTO merch_purchase_orders(supplier_id,quote_id,product_id,status,quantity,reference,note) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',vals)).rows:(await client.query('UPDATE merch_purchase_orders SET supplier_id=$1,quote_id=$2,product_id=$3,status=$4,quantity=$5,reference=$6,note=$7,updated_at=clock_timestamp() WHERE id=$8 RETURNING id',[...vals,orderId])).rows;
  if(result.length!==1)fail('procurement_write_unverified',503);
  const read=(await client.query(orderSql,[result[0].id])).rows;
  if(read.length!==1)fail('procurement_write_unverified',503);
  const input={supplierId:order.supplierId,quoteId:order.quoteId,productId:order.productId,quantity:order.quantity,status:order.status,reference:order.reference,note:order.note};
  return saved(read[0],input);
 });
}
