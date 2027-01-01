// Isomorphic procurement request contract. No provider or database access.
export class ProcurementError extends Error {
 code:string;status:number;
 constructor(code:string,status=409){super(code);this.code=code;this.status=status;}
}
export const procurementKinds=['merchQuote.save','merchQuote.delete','merchPurchaseOrder.save','merchPurchaseOrder.cancel','merchProcurement.reconcile'] as const;
export type ProcurementKind=typeof procurementKinds[number];
export function procurementKind(kind:string):kind is ProcurementKind{return (procurementKinds as readonly string[]).includes(kind)}
const fail=(code:string,status=400):never=>{throw new ProcurementError(code,status)};
const str=(v:any,max:number,required=false)=>typeof v==='string'&&v.length<=max&&(!required||!!v.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)?v:fail('invalid_procurement_field');
const int=(v:any,min=1,max=2147483647)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:fail('invalid_procurement_number');
const optInt=(v:any,min=0)=>v===null?null:int(v,min);
const id=(v:any)=>{const s=typeof v==='bigint'||typeof v==='number'&&Number.isSafeInteger(v)?String(v):v;if(typeof s!=='string'||!/^\d{1,18}$/.test(s)||s==='0'||s[0]==='0')return fail('invalid_procurement_id');return s as string};
const date=(v:any)=>{if(v===null||v==='')return null;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return fail('invalid_quote_date');const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==v)return fail('invalid_quote_date');return v as string};
const time=(v:any)=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)return fail('invalid_order_revision');return v as string};
const uuid=(v:any)=>typeof v==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(v)?v:fail('procurement_operation_key_required');
export const orderStates=['draft','approved','sent','in_production','received','cancelled'] as const;
const state=(v:any)=>typeof v==='string'&&(orderStates as readonly string[]).includes(v)?v:fail('invalid_production_state');
const object=(v:any)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid_procurement_record');return v};
export function quoteFields(raw:any){
 const d=object(raw);return {supplierId:int(d.supplierId),productId:str(d.productId,60,true),productionMethod:str(d.productionMethod,120),minimumQuantity:optInt(d.minimumQuantity,1),unitCost:optInt(d.unitCost),setupCost:optInt(d.setupCost),validUntil:date(d.validUntil),note:str(d.note,2000)};
}
export function quoteSnapshot(row:any){return {id:int(Number(row.id)),...quoteFields({supplierId:Number(row.supplier_id),productId:row.product_id,productionMethod:row.production_method,minimumQuantity:row.minimum_quantity===null?null:Number(row.minimum_quantity),unitCost:row.unit_cost===null?null:Number(row.unit_cost),setupCost:row.setup_cost===null?null:Number(row.setup_cost),validUntil:row.valid_until===null?null:String(row.valid_until).slice(0,10),note:row.note})}}
function orderFields(raw:any){
 const d=object(raw);return {supplierId:int(d.supplierId),quoteId:int(d.quoteId),productId:str(d.productId,60,true),quantity:int(d.quantity,1,100000),status:state(d.status),reference:str(d.reference,160),note:str(d.note,2000)};
}
export function orderSnapshot(row:any){return {id:id(row.id),...orderFields({supplierId:Number(row.supplier_id),quoteId:Number(row.quote_id),productId:row.product_id,quantity:Number(row.quantity),status:row.status,reference:row.reference,note:row.note}),updatedAt:time(row.updated_at instanceof Date?row.updated_at.toISOString():row.updated_at)}}
function expectedOrder(raw:any){const d=object(raw);return {id:id(d.id),...orderFields(d),updatedAt:time(d.updatedAt)};}
export function parseProcurementKey(raw:any){const d=object(raw);const requestId=uuid(d.requestId),digest=str(d.digest,64,true),kind=str(d.kind,60,true);if(!/^[\da-f]{64}$/.test(digest)||!['merchQuote.save','merchPurchaseOrder.save','merchPurchaseOrder.cancel'].includes(kind))fail('procurement_operation_key_required');return {requestId,digest,kind};}
export function parseProcurement(kind:string,raw:any){
 const d=object(raw);
 if(kind==='merchQuote.delete'||kind==='merchQuote.save'&&d.id!==null&&d.id!==undefined)return fail('quote_history_immutable_record_replacement',409);
 const requestId=uuid(d.requestId);
 if(kind==='merchQuote.save'){const quote=quoteFields(d);if(!quote.note.trim())return fail('quote_source_note_required');return {kind,requestId,quote} as const;}
 if(kind==='merchPurchaseOrder.cancel'){const expected=expectedOrder(d.expected);if(d.id!==undefined&&id(d.id)!==expected.id)return fail('production_order_target_mismatch',409);return {kind,requestId,expected} as const;}
 if(kind==='merchPurchaseOrder.save'){
  const orderId=d.id===null?null:id(d.id),order=orderFields(d),q=object(d.quote);
  const quote={id:int(q.id),...quoteFields(q)};
  const expected=orderId===null?null:expectedOrder(d.expected);
  if(expected&&expected.id!==orderId||quote.id!==order.quoteId||quote.supplierId!==order.supplierId||quote.productId!==order.productId)return fail('quote_relationship_mismatch',409);
  return {kind,requestId,id:orderId,order,quote,expected} as const;
 }
 return fail('invalid_procurement_kind');
}
export type ProcurementInput=ReturnType<typeof parseProcurement>;
export type ProcurementKey=ReturnType<typeof parseProcurementKey>;
export async function procurementDigest(value:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),n=>n.toString(16).padStart(2,'0')).join('')}
export const procurementSame=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
