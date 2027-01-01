'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {opsGet,opsPost} from './ui';

export const sameRecord=(a:unknown,b:unknown):boolean=>{
 const normalize=(v:any):any=>Array.isArray(v)?v.map(normalize):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])])):v;
 return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
};
export const sameId=(a:unknown,b:unknown)=>a!=null&&b!=null&&String(a)===String(b);
export const validId=(v:unknown)=>v!=null&&v!==''&&Number.isSafeInteger(Number(v))&&Number(v)>0;

export const validRevision=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);

type Phase='loading'|'ready'|'unavailable';
export function useVerifiedOpsRows<T extends {id:number}>(view:string,parse:(row:any)=>T|null) {
 const [rows,setRows]=useState<T[]>([]);
 const [phase,setPhase]=useState<Phase>('loading');
 const [busy,setBusy]=useState(false);
 const [warning,setWarning]=useState('');
 const [uncertain,setUncertain]=useState(false);
 const lock=useRef(false), version=useRef(0);
 const read=useCallback(async()=>{
   const {data}=await opsGet(view);
   if(data.error||data.complete!==true||!Array.isArray(data.rows))return null;
   try{
     const parsed=data.rows.map(parse);
     if(parsed.some((row:any)=>!row)||new Set(parsed.map((row:any)=>String(row.id))).size!==parsed.length)return null;
     return parsed as T[];
   }catch{return null;}
 },[view,parse]);
 const reload=useCallback(async()=>{
   if(lock.current)return;
   const id=++version.current;
   setPhase('loading');
   const result=await read();
   if(id!==version.current)return;
   if(result){setRows(result);setPhase('ready');}
   else{setPhase('unavailable');setWarning('Records unavailable. Existing records and drafts are not treated as empty.');}
 },[read]);
 useEffect(()=>{reload();return()=>{version.current++}},[reload]);
 const mutate=async(kind:string,payload:any,expected:(fresh:T[])=>boolean,verify:(ack:any,fresh:T[])=>boolean)=>{
   if(lock.current||phase!=='ready'||uncertain)return false;
   lock.current=true;setBusy(true);setWarning('');++version.current;
   try{
     const fresh=await read();
     if(!fresh){setPhase('unavailable');setWarning('Fresh records unavailable; no write was attempted.');return false;}
     setRows(fresh);
     if(!expected(fresh)){setWarning('Records changed before saving. No write was attempted. Review current records and your draft.');return false;}
     const {data}=await opsPost(kind,payload);
     const after=await read();
     if(after){setRows(after);setPhase('ready');}else setPhase('unavailable');
     if(data.error||!after||!verify(data,after)){
       setUncertain(true);setWarning('Write not independently verified. Do not repeat it. Check the saved records before starting another action.');return false;
     }
     setWarning('Saved and verified.');return true;
   }finally{lock.current=false;setBusy(false);}
 };
 return {rows,phase,busy,warning,uncertain,reload,mutate,acknowledge:()=>{if(!lock.current&&phase==='ready'){setUncertain(false);setWarning('Review current records before starting a fresh action.');}}};
}
