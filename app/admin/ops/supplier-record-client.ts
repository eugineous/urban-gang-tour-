// Browser-only validation and stable supplier operation marker.
type Result={status:number;data:any};
const hex=/^[0-9a-f]{64}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const positive=(v:any)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0&&v<=2147483647;
const date=(v:any)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
export type SupplierOperation={operationId:string;digest:string;id:number|null;expectedRevision:string|null};
export const supplierStorageKey='ugt:supplier:pending-v1';
export function validSupplierOperation(v:any):v is SupplierOperation{
 return !!v&&typeof v.operationId==='string'&&uuid.test(v.operationId)&&typeof v.digest==='string'&&hex.test(v.digest)&&(v.id===null?v.expectedRevision===null:positive(v.id)&&typeof v.expectedRevision==='string'&&hex.test(v.expectedRevision));
}
const validRow=(r:any)=>{
 return !!r&&positive(r.id)&&typeof r.name==='string'&&!!r.name.trim()&&typeof r.category==='string'&&typeof r.default_rate==='number'&&Number.isSafeInteger(r.default_rate)&&r.default_rate>=0&&r.default_rate<=2147483647&&typeof r.created_at==='string'&&!!r.created_at&&['phone','email','address','notes'].every(k=>r[k]===null||typeof r[k]==='string')&&(r.last_used_at===null||date(r.last_used_at))&&typeof r.revision==='string'&&hex.test(r.revision);
};
export function supplierList(r:Result){
 const d=r.data;
 if(r.status!==200||d?.ok!==true||d.error||d.supplierRecordVersion!==1||!Array.isArray(d.rows)||!d.rows.every(validRow)||new Set(d.rows.map((x:any)=>x.id)).size!==d.rows.length)return null;
 return d.rows;
}
export function sameSupplier(a:any,b:any){
 return validRow(a)&&validRow(b)&&['id','name','category','phone','email','address','default_rate','notes','last_used_at','created_at','revision'].every(k=>a[k]===b[k]);
}
export function supplierAcknowledgement(r:Result,operation:SupplierOperation){
 const d=r.data;
 if(r.status!==200||d?.ok!==true||d.error||d.supplierRecordVersion!==1||d.operationId!==operation.operationId||d.digest!==operation.digest||typeof d.replayed!=='boolean'||!validRow(d.row)||(operation.id!==null&&d.row.id!==operation.id))return null;
 return d.row;
}
export async function supplierDraftDigest(d:any){
 const bytes=new TextEncoder().encode(JSON.stringify(['ugt-supplier-save-v1',d.operationId,d.id,d.expectedRevision,d.name,d.category,d.phone,d.email,d.address,d.defaultRate,d.notes,d.lastUsedAt]));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function exactSupplierDraft(row:any,d:any){
 return validRow(row)&&(d.id===null||row.id===d.id)&&row.name===d.name&&row.category===d.category&&row.phone===d.phone&&row.email===d.email&&row.address===d.address&&row.default_rate===d.defaultRate&&row.notes===d.notes&&row.last_used_at===d.lastUsedAt;
}
export function supplierTerminalRefusal(r:Result,operation:SupplierOperation){
 const d=r.data;
 return r.status===409&&d?.ok===false&&d.supplierRecordVersion===1&&d.operationId===operation.operationId&&d.digest===operation.digest&&d.rejected===true&&d.reason==='supplier_changed_or_missing'&&operation.id!==null&&d.id===operation.id;
}
export function validSupplierDraft(d:any){
 const text=(v:any,max:number,required=false)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)&&(!required||!!v.trim());
 return !!d&&typeof d.operationId==='string'&&uuid.test(d.operationId)&&(d.id===null?d.expectedRevision===null:positive(d.id)&&typeof d.expectedRevision==='string'&&hex.test(d.expectedRevision))&&text(d.name,200,true)&&['PA','Printing','Catering','Staging','Security','Other'].includes(d.category)&&text(d.phone,40)&&text(d.email,200)&&text(d.address,300)&&text(d.notes,2000)&&typeof d.defaultRate==='number'&&Number.isSafeInteger(d.defaultRate)&&d.defaultRate>=0&&d.defaultRate<=2147483647&&(d.lastUsedAt===null||date(d.lastUsedAt)&&!d.lastUsedAt.startsWith('0000'));
}
