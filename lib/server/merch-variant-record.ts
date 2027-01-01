// Immutable merchandising identity. No stock, order, provider or schema writes.
export class VariantError extends Error{code:string;status:number;constructor(code:string,status=409){super(code);this.code=code;this.status=status}}
type Q={query<T=any>(sql:string,args?:any[]):Promise<{rows:T[]}>};
const fail=(code:string,status=409):never=>{throw new VariantError(code,status)};
const uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const hex=/^[\da-f]{64}$/;
const positiveId=(v:any)=>{if(!(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v))||!Number.isSafeInteger(Number(v))||Number(v)<1)fail('invalid_variant_id',400);return String(Number(v))};
const field=(v:any,max:number,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim()||/[\u0000-\u001f\u007f]/.test(v))fail('invalid_variant_field',400);return v as string};
const bool=(v:any)=>{if(typeof v!=='boolean')fail('invalid_variant_active',400);return v as boolean};
const price=(v:any)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<-1000000||v>1000000)fail('invalid_variant_adjustment',400);return v as number};
export const variantDigest=async(x:any)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),n=>n.toString(16).padStart(2,'0')).join('');
export function parseVariantKey(d:any){
 if(!d||typeof d!=='object'||Array.isArray(d)||typeof d.requestId!=='string'||!uuid.test(d.requestId)||typeof d.digest!=='string'||!hex.test(d.digest))fail('variant_operation_key_required',400);
 return {requestId:d.requestId as string,digest:d.digest as string,productId:field(d.productId,60,true)};
}
export function parseVariant(kind:string,d:any){
 if(!['merchVariant.save','merchVariant.delete'].includes(kind)||!d||typeof d!=='object'||Array.isArray(d)||typeof d.requestId!=='string'||!uuid.test(d.requestId))fail('variant_operation_key_required',400);
 const id=d.id===null?null:positiveId(d.id),productId=field(d.productId,60,true),label=field(d.label,100,true),sku=field(d.sku,100),priceAdjustment=price(d.priceAdjustment),active=bool(d.active);
 if(label!==label.trim())fail('invalid_variant_field',400);
 if(id===null&&(kind!=='merchVariant.save'||d.expectedFingerprint!==null)||id!==null&&(typeof d.expectedFingerprint!=='string'||!hex.test(d.expectedFingerprint)))fail('observed_variant_required',400);
 if(kind==='merchVariant.delete'&&active!==false)fail('variant_archive_required',400);
 return {kind,requestId:d.requestId as string,id,productId,label,sku,priceAdjustment,active,expectedFingerprint:d.expectedFingerprint as string|null};
}
type Input=ReturnType<typeof parseVariant>;
type Key=ReturnType<typeof parseVariantKey>;
const cols="id,product_id,label,sku,price_adjustment,active,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS revision";
function snapshot(r:any){
 if(typeof r?.revision!=='string'||!r.revision)fail('variant_revision_unverified',503);
 return {id:positiveId(r.id),productId:field(r.product_id,60,true),label:field(r.label,100,true),sku:field(r.sku??'',100),priceAdjustment:price(Number(r.price_adjustment)),active:bool(r.active),revision:r.revision as string};
}
function auditSnapshot(r:any){
 if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.id!=='string'||positiveId(r.id)!==r.id||typeof r.revision!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(r.revision))fail('variant_audit_unverified');
 return {id:r.id as string,productId:field(r.productId,60,true),label:field(r.label,100,true),sku:field(r.sku,100),priceAdjustment:price(r.priceAdjustment),active:bool(r.active),revision:r.revision as string};
}
const action='ops.merch.variant.guard';
const actorId=(actor:string)=>{if(!actor||actor==='admin')fail('variant_actor_unverified',503);return actor.trim().toLowerCase()};
export async function readVariantSnapshot(client:Q,id:string){
 const rid=positiveId(id);
 const rows=(await client.query('SELECT '+cols+' FROM merch_variants WHERE id=$1',[rid])).rows;
 if(rows.length!==1)fail('variant_not_found',404);
 const observed=snapshot(rows[0]);return {ok:true,variantSnapshotVersion:1,row:observed,fingerprint:await variantDigest(observed)};
}
const reasons=['variant_stale_review','variant_identity_immutable','variant_already_archived','unknown_product','variant_label_reserved','variant_history_inconsistent','invalid_variant_price','variant_not_found'];
async function lookup(client:Q,key:Key,actor:string){
 const rows=(await client.query("SELECT actor,detail FROM audit_log WHERE action=$1 AND detail->>'variantGuardVersion'='1' AND detail->>'requestId'=$2 LIMIT 2",[action,key.requestId])).rows;
 if(!rows.length)return null;
 const a=rows[0],d=typeof a.detail==='string'?JSON.parse(a.detail):a.detail;
 if(rows.length!==1||a.actor!==actor||d.digest!==key.digest||d.productId!==key.productId)fail('variant_operation_conflict');
 if(d.result==='rejected'){if(!reasons.includes(d.reason))fail('variant_audit_unverified');return {ok:true,variantOperationVersion:1,requestId:key.requestId,digest:key.digest,result:'rejected',reason:d.reason,replayed:true}}
 if(d.result!=='recorded'||!d.row||!d.input)fail('variant_audit_unverified');
 let input:Input,row:ReturnType<typeof auditSnapshot>;
 try{input=parseVariant(d.input.kind,d.input);row=auditSnapshot(d.row)}catch{return fail('variant_audit_unverified')}
 // JSONB object order is not a serialization contract. Reconstruct strictly
 // validated canonical field order before hashing, and return that same row.
 if(await variantDigest(input)!==key.digest||row.productId!==key.productId||row.label!==input.label||row.sku!==input.sku||row.active!==input.active||row.priceAdjustment!==input.priceAdjustment||input.id!==null&&row.id!==input.id||typeof d.rowFingerprint!=='string'||!hex.test(d.rowFingerprint)||await variantDigest(row)!==d.rowFingerprint)fail('variant_audit_unverified');
 const current=(await client.query('SELECT '+cols+' FROM merch_variants WHERE id=$1',[row.id])).rows;
 if(current.length!==1||current[0].product_id!==key.productId||current[0].label!==row.label)fail('variant_identity_review');
 return {ok:true,variantOperationVersion:1,requestId:key.requestId,digest:key.digest,result:'recorded',row,rowFingerprint:d.rowFingerprint,superseded:await variantDigest(snapshot(current[0]))!==d.rowFingerprint,replayed:true};
}
async function locked<T>(client:Q,f:()=>Promise<T>){
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{await client.query("SET LOCAL lock_timeout='3s'");await client.query("SET LOCAL statement_timeout='8s'");await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:merch-inventory:v1'))");const r=await f();await client.query('COMMIT');return r}
 catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}
}
export async function reconcileVariant(client:Q,key:Key,actor:string){
 actor=actorId(actor);return locked(client,async()=>{const r=await lookup(client,key,actor);if(!r)return fail('variant_not_recorded_retry_same_key',404);return r});
}
export async function recordVariant(client:Q,x:Input,actor:string){
 actor=actorId(actor);const key={requestId:x.requestId,productId:x.productId,digest:await variantDigest(x)};
 return locked(client,async()=>{
  const prior=await lookup(client,key,actor);if(prior)return prior;
  const base={variantGuardVersion:1,...key};
  const witness=async(detail:any)=>{
   const rows=(await client.query('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb) RETURNING id',[actor,action,JSON.stringify(detail)])).rows;
   if(rows.length!==1)fail('variant_audit_unverified',503);
   const read=(await client.query('SELECT id FROM audit_log WHERE id=$1 AND actor=$2 AND action=$3 AND detail=$4::jsonb',[rows[0].id,actor,action,JSON.stringify(detail)])).rows;
   if(read.length!==1)fail('variant_audit_unverified',503);
   const r=await lookup(client,key,actor);if(!r)fail('variant_audit_unverified',503);return {...r,replayed:false};
  };
  const reject=(reason:string)=>witness({...base,result:'rejected',reason});
  // Read immutable identity before any row lock. Product then variant locks follow the order used by stock/payment settlement.
  const old=x.id===null?null:(await client.query('SELECT product_id,label FROM merch_variants WHERE id=$1',[x.id])).rows[0];
  if(x.id!==null&&!old)return reject('variant_not_found');
  if(old&&(old.product_id!==x.productId||old.label!==x.label))return reject('variant_identity_immutable');
  const p=(await client.query('SELECT id,price FROM products WHERE id=$1 FOR UPDATE',[x.productId])).rows[0];
  if(!p)return reject('unknown_product');
  if(x.active&&(!Number.isSafeInteger(Number(p.price))||Number(p.price)+x.priceAdjustment<0))return reject('invalid_variant_price');
  let row:any;
  if(x.id!==null){
   const prev=(await client.query('SELECT '+cols+' FROM merch_variants WHERE id=$1 FOR UPDATE',[x.id])).rows[0];
   if(!prev)return reject('variant_not_found');
   if(prev.product_id!==x.productId||prev.label!==x.label)return reject('variant_identity_immutable');
   if(await variantDigest(snapshot(prev))!==x.expectedFingerprint)return reject('variant_stale_review');
   const invalid=(await client.query('SELECT id FROM merch_inventory_moves WHERE variant_id=$1 AND product_id IS DISTINCT FROM $2 LIMIT 1',[x.id,x.productId])).rows;
   if(invalid.length)return reject('variant_history_inconsistent');
   if(x.kind==='merchVariant.delete'&&prev.active===false)return reject('variant_already_archived');
   if(x.kind==='merchVariant.delete'&&(x.sku!==(prev.sku??'')||x.priceAdjustment!==Number(prev.price_adjustment)))return reject('variant_stale_review');
   // Identity columns deliberately absent from UPDATE. Retired labels remain reserved.
   const updated=(await client.query('UPDATE merch_variants SET sku=$1,price_adjustment=$2,active=$3,updated_at=now() WHERE id=$4 AND product_id=$5 AND label=$6 RETURNING '+cols,[x.sku,x.priceAdjustment,x.active,x.id,x.productId,x.label])).rows;
   if(updated.length!==1)fail('variant_write_unverified',503);row=snapshot(updated[0]);
  }else{
   const exists=(await client.query('SELECT id FROM merch_variants WHERE product_id=$1 AND label=$2 LIMIT 1',[x.productId,x.label])).rows;
   // Old orders reference product + label, not variant ID. Do not resurrect an orphaned historical label.
   const historical=(await client.query("SELECT id FROM orders WHERE items @> jsonb_build_array(jsonb_build_object('id',$1::text,'variant',$2::text)) LIMIT 1",[x.productId,x.label])).rows;
   if(exists.length||historical.length)return reject('variant_label_reserved');
   const inserted=(await client.query('INSERT INTO merch_variants(product_id,label,sku,price_adjustment,active) VALUES($1,$2,$3,$4,$5) RETURNING '+cols,[x.productId,x.label,x.sku,x.priceAdjustment,x.active])).rows;
   if(inserted.length!==1)fail('variant_write_unverified',503);row=snapshot(inserted[0]);
  }
  const actual=(await client.query('SELECT '+cols+' FROM merch_variants WHERE id=$1',[row.id])).rows;
  const fingerprint=await variantDigest(row);
  if(actual.length!==1||await variantDigest(snapshot(actual[0]))!==fingerprint)fail('variant_readback_unverified',503);
  return witness({...base,result:'recorded',input:x,row,rowFingerprint:fingerprint});
 });
}
