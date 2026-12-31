// Do not conflate a failed read with a verified empty collection.
export type ReadResult<T>={state:'loading'|'ready'|'unavailable';value:T|null};
export const waiting=<T>(prior:T|null=null):ReadResult<T>=>({state:'loading',value:prior});
export function verifiedRows(status:number,data:unknown):any[]|null{
 if(status!==200||!data||typeof data!=='object')return null;
 const body=data as {ok?:unknown;error?:unknown;rows?:unknown};
 if(body.ok!==true||body.error||!Array.isArray(body.rows)||body.rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))return null;
 return body.rows;
}
export function verifiedTrafficRows(status:number,data:unknown):any[]|null{
 const rows=verifiedRows(status,data);
 if(!rows)return null;
 const seen=new Set<string>();let total=0;
 for(const r of rows){
  const hits=typeof r.hits==='number'?r.hits:typeof r.hits==='string'&&/^\d+$/.test(r.hits)?Number(r.hits):NaN;
  if(!Number.isSafeInteger(hits)||hits<0||!Number.isSafeInteger(total+=hits)||!['recent','previous','page'].includes(r.period))return null;
  const key=r.period==='page'?r.path:r.day;
  if(typeof key!=='string'||!key||seen.has(r.period+':'+key))return null;
  seen.add(r.period+':'+key);
 }
 return rows;
}
export function applyRead<T>(previous:ReadResult<T>,value:T|null):ReadResult<T>{
 return value===null?{state:'unavailable',value:previous.value}:{state:'ready',value};
}
export function verifiedSettingsResponse(status:number,data:unknown):Record<string,unknown>|null{
 const rows=verifiedRows(status,data);
 if(!rows||!rows.every(row=>typeof row.key==='string'&&Object.hasOwn(row,'value'))||new Set(rows.map(row=>row.key)).size!==rows.length)return null;
 const settings=Object.fromEntries(rows.map(row=>[row.key,row.value]));
 // Objects edited by this screen must be objects, not a malformed stored scalar.
 if(Object.entries(settings).some(([k,v])=>(k==='site'||k.startsWith('seo:'))&&(v===null||typeof v!=='object'||Array.isArray(v))))return null;
 return settings;
}
const canonical=(v:unknown):string|undefined=>v===undefined?undefined:JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
export const sameSetting=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
export type SettingDraft={base:unknown;value:Record<string,unknown>};
export function editSetting(drafts:Record<string,SettingDraft>,saved:Record<string,unknown>,key:string,field:string,value:string){
 const old=drafts[key]||{base:saved[key],value:{...(saved[key] as Record<string,unknown>||{})}};
 return {...drafts,[key]:{base:old.base,value:{...old.value,[field]:value}}};
}
export function canSaveSetting(read:ReadResult<Record<string,unknown>>,key:string,draft:SettingDraft|undefined){
 return read.state==='ready'&&!!read.value&&!!draft&&sameSetting(draft.base,read.value[key]);
}
