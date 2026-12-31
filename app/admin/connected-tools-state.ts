// Pure response validation: absence of evidence never becomes an empty result.
export type ToolKey={id:string;label:string;scopes:string[];issuer:string;expires_at:string;revoked_at:string|null;last_used_at:string|null};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const timestamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const nullableStamp=(v:unknown):v is string|null=>v===null||timestamp(v);
const scopes=(v:unknown):v is string[]=>Array.isArray(v)&&v.length>0&&v.every(x=>x==='poster:upload'||x==='event:draft')&&new Set(v).size===v.length;
export function verifiedKeyList(status:number,body:unknown):ToolKey[]|null{
 if(status!==200||!record(body)||body.error||!Array.isArray(body.keys)||body.keys.length>100)return null;
 const result:ToolKey[]=[];const ids=new Set<string>();
 for(const k of body.keys){
  if(!record(k)||!uuid(k.id)||ids.has(k.id)||typeof k.label!=='string'||typeof k.issuer!=='string'||!scopes(k.scopes)||!timestamp(k.expires_at)||!nullableStamp(k.revoked_at)||!nullableStamp(k.last_used_at))return null;
  ids.add(k.id);result.push({id:k.id,label:k.label,issuer:k.issuer,scopes:k.scopes,expires_at:k.expires_at,revoked_at:k.revoked_at,last_used_at:k.last_used_at});
 }
 return result;
}
export function confirmedIssue(status:number,body:unknown):{id:string;token:string}|null{
 if(status!==201||!record(body)||body.error||!record(body.key)||!uuid(body.key.id)||typeof body.key.label!=='string'||!scopes(body.key.scopes)||!timestamp(body.key.expires_at)||typeof body.token!=='string'||!/^ugt_edit_[A-Za-z0-9_-]{43}$/.test(body.token))return null;
 return {id:body.key.id,token:body.token};
}
export function confirmedRevoke(status:number,body:unknown):boolean{return status===200&&record(body)&&body.ok===true&&!body.error}
