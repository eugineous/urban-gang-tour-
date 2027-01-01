// Manual inventory only. Paid online settlements remain authoritative even when stock differs.
export class StockRecordError extends Error {
 code:string;status:number;
 constructor(code:string,status=409){super(code);this.code=code;this.status=status;}
}
const fail=(code:string,status=409):never=>{throw new StockRecordError(code,status)};
type Client={query<T=any>(sql:string,args?:any[]):Promise<{rows:T[]}>};
const integer=(v:any,min:number,max=2147483647)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)fail('invalid_stock_number',400);return v as number};
const field=(v:any,max:number,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim()||/[\u0000-\u001f\u007f]/.test(v))fail('invalid_stock_field',400);return v as string};
const nullable=(v:any,min:number,max?:number)=>v===null?null:integer(v,min,max);
const bool=(v:any)=>{if(typeof v!=='boolean')fail('invalid_stock_snapshot',400);return v as boolean};
const snapshot=(x:any)=>({tracked:bool(x?.tracked),madeToOrder:bool(x?.madeToOrder),active:bool(x?.active),reorderPoint:nullable(x?.reorderPoint,0),count:integer(x?.count,0),balance:integer(x?.balance,-2147483648),variant:x?.variant===null?null:{active:bool(x?.variant?.active),count:integer(x?.variant?.count,0),balance:integer(x?.variant?.balance,-2147483648)}});
export function parseStockKey(d:any){
 if(!d||typeof d!=='object'||Array.isArray(d))fail('invalid_stock_record',400);
 const requestId=field(d.requestId,36,true),productId=field(d.productId,60,true),digest=field(d.digest,64,true);
 if(!/^[\\da-f]{8}-[\\da-f]{4}-4[\\da-f]{3}-[89ab][\\da-f]{3}-[\\da-f]{12}$/.test(requestId)||!/^[\\da-f]{64}$/.test(digest))fail('stock_operation_key_required',400);
 return {requestId,productId,digest};
}
export function parseStock(d:any){
 if(!d||typeof d!=='object'||Array.isArray(d))fail('invalid_stock_record',400);
 const requestId=field(d.requestId,36,true);
 if(!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(requestId))fail('stock_operation_key_required',400);
 const productId=field(d.productId,60,true),variantId=nullable(d.variantId,1),moveType=field(d.moveType,30,true),quantity=integer(d.quantity,1,100000),reorderPoint=nullable(d.reorderPoint,0,100000);
 if(!['opening','received','return','event_sale','damage'].includes(moveType))fail('invalid_stock_movement',400);
 const expected=snapshot(d.expected);
 if((expected.variant===null)!==(variantId===null))fail('invalid_stock_snapshot',400);
 return {requestId,productId,variantId,moveType,quantity,reorderPoint,note:field(d.note,1000),reference:field(d.reference,120),expected};
}
type Input=ReturnType<typeof parseStock>;
const same=(a:any,b:any)=>JSON.stringify(a)===JSON.stringify(b);
export async function fingerprint(x:Input){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),n=>n.toString(16).padStart(2,'0')).join('')}
type Key=ReturnType<typeof parseStockKey>;
async function lookup(client:Client,key:Key,actor:string){
 const prior=(await client.query("SELECT actor,detail FROM audit_log WHERE action='ops.merch.inventory.record' AND detail->>'stock_operation_version'='1' AND detail->>'requestId'=$1 LIMIT 2",[key.requestId])).rows;
 if(!prior.length)return null;
 const a=prior[0],d=typeof a.detail==='string'?JSON.parse(a.detail):a.detail;
 if(prior.length!==1||a.actor!==actor||d.fingerprint!==key.digest||d.productId!==key.productId)fail('stock_operation_conflict');
 if(d.result==='rejected'){
  if(!['stock_changed_review_required','unknown_product','variant_product_mismatch','made_to_order_has_no_ready_stock','stock_not_tracked_record_opening_or_receipt_first','insufficient_inventory','variant_out_of_stock'].includes(d.reason))fail('stock_readback_requires_review');
  return {ok:true,stockOperationVersion:1,requestId:key.requestId,digest:key.digest,result:'rejected',reason:d.reason,row:null,replayed:true};
 }
 if(d.result!=='recorded'||!d.id)fail('stock_readback_requires_review');
 const rows=(await client.query('SELECT id,product_id,variant_id,quantity,move_type,note,reference FROM merch_inventory_moves WHERE id=$1',[d.id])).rows;
 const r=rows[0];if(rows.length!==1||String(r.id)!==String(d.id)||r.product_id!==key.productId||String(r.variant_id)!==String(d.variantId)||Number(r.quantity)!==d.quantity||r.move_type!==d.moveType)fail('stock_readback_requires_review');
 let rebuilt:Input;
 try{rebuilt=parseStock({requestId:key.requestId,productId:r.product_id,variantId:r.variant_id===null?null:Number(r.variant_id),quantity:Math.abs(Number(r.quantity)),moveType:r.move_type,note:r.note,reference:r.reference,expected:d.expected,reorderPoint:d.reorderPoint})}catch{return fail('stock_readback_requires_review')}
 if(await fingerprint(rebuilt)!==key.digest)fail('stock_readback_requires_review');
 return {ok:true,stockOperationVersion:1,requestId:key.requestId,digest:key.digest,result:'recorded',row:r,replayed:true};
}
function verifiedActor(actor:string){if(!actor||actor==='admin')fail('stock_actor_unverified',503);return actor.trim().toLowerCase();}
async function locked<T>(client:Client,f:()=>Promise<T>){
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{
  await client.query("SET LOCAL lock_timeout='3s'");
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:merch-inventory:v1'))");
  const result=await f();await client.query('COMMIT');return result;
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}
}
export async function reconcileStock(client:Client,key:Key,actor:string){
 const who=verifiedActor(actor);
 return locked(client,async()=>{const found=await lookup(client,key,who);if(!found)return fail('stock_operation_not_recorded_retry_same_key',404);return found;});
}
export async function recordStock(client:Client,x:Input,actor:string){
 actor=verifiedActor(actor);
 const digest=await fingerprint(x),key={requestId:x.requestId,productId:x.productId,digest};
 return locked(client,async()=>{
  const prior=await lookup(client,key,actor);if(prior)return prior;
  const signed=['event_sale','damage'].includes(x.moveType)?-x.quantity:x.quantity;
  const witness=async(detail:any)=>{
   const audited=(await client.query("INSERT INTO audit_log(actor,action,detail) VALUES($1,'ops.merch.inventory.record',$2::jsonb) RETURNING id",[actor,JSON.stringify(detail)])).rows;
   if(audited.length!==1)fail('stock_audit_unverified',503);
   const read=(await client.query("SELECT id FROM audit_log WHERE id=$1 AND actor=$2 AND action='ops.merch.inventory.record' AND detail=$3::jsonb",[audited[0].id,actor,JSON.stringify(detail)])).rows;
   if(read.length!==1)fail('stock_audit_unverified',503);
   const result=await lookup(client,key,actor);if(!result)fail('stock_audit_unverified',503);
   return {...result,replayed:false};
  };
  const reject=(reason:string)=>witness({stock_operation_version:1,requestId:x.requestId,fingerprint:digest,productId:x.productId,result:'rejected',reason});
  const p=(await client.query('SELECT id,inventory_tracked,made_to_order,active,reorder_point FROM products WHERE id=$1 FOR UPDATE',[x.productId])).rows[0];
  if(!p)return reject('unknown_product');
  let v=null;
  if(x.variantId!==null){
   v=(await client.query('SELECT id,active FROM merch_variants WHERE id=$1 AND product_id=$2 FOR UPDATE',[x.variantId,x.productId])).rows[0];
   if(!v)return reject('variant_product_mismatch');
  }
  const totals=(await client.query('SELECT COUNT(*)::int AS count,COALESCE(SUM(quantity),0)::int AS balance FROM merch_inventory_moves WHERE product_id=$1',[x.productId])).rows[0];
  const variantTotals=v?(await client.query('SELECT COUNT(*)::int AS count,COALESCE(SUM(quantity),0)::int AS balance FROM merch_inventory_moves WHERE variant_id=$1',[x.variantId])).rows[0]:null;
  const actual=snapshot({tracked:p.inventory_tracked,madeToOrder:p.made_to_order,active:p.active,reorderPoint:p.reorder_point,count:totals.count,balance:totals.balance,variant:v?{active:v.active,count:variantTotals.count,balance:variantTotals.balance}:null});
  if(!same(actual,x.expected))return reject('stock_changed_review_required');
  if(actual.madeToOrder)return reject('made_to_order_has_no_ready_stock');
  if(signed<0){if(!actual.tracked)return reject('stock_not_tracked_record_opening_or_receipt_first');
   if(actual.balance<x.quantity)return reject('insufficient_inventory');
   if(actual.variant&&(actual.variant.count===0||actual.variant.balance<x.quantity))return reject('variant_out_of_stock');
  }
  const movement=(await client.query('INSERT INTO merch_inventory_moves(product_id,variant_id,quantity,move_type,note,reference) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[x.productId,x.variantId,signed,x.moveType,x.note,x.reference])).rows;
  if(movement.length!==1)fail('stock_write_unverified',503);
  const updated=(await client.query('UPDATE products SET inventory_tracked=true,reorder_point=COALESCE($2,reorder_point),updated_at=now() WHERE id=$1 RETURNING id,inventory_tracked,reorder_point',[x.productId,x.reorderPoint])).rows;
  if(updated.length!==1||updated[0].inventory_tracked!==true||updated[0].reorder_point!==(x.reorderPoint??p.reorder_point))fail('stock_product_update_unverified',503);
  return witness({stock_operation_version:1,requestId:x.requestId,fingerprint:digest,id:movement[0].id,productId:x.productId,variantId:x.variantId,quantity:signed,moveType:x.moveType,result:'recorded',expected:x.expected,reorderPoint:x.reorderPoint});
 });
}
