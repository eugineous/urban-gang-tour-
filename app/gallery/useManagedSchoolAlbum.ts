'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {GalleryImage} from '@/data/gallery-collections';
export type ManagedAlbumImage=GalleryImage&{managedPhotoId:string};
const validSlug=/^school-[a-z0-9-]{1,80}$/;
const idPattern=/^[1-9]\d{0,9}$/;
const idOk=(v:unknown):v is string=>typeof v==='string'&&idPattern.test(v)&&Number(v)<=2147483647;
const imagePath=(v:unknown):v is string=>typeof v==='string'&&/^\/media\/gallery\/[A-Za-z0-9/_\-.]{1,220}$/.test(v)&&!v.includes('..');
const api='/api/site-data/gallery-engagement';
type Page={photos:ManagedAlbumImage[];next:string|null};
const EMPTY_ROWS:ManagedAlbumImage[]=[];
function pageOf(value:unknown,after:string|null):Page|null{
 if(!value||typeof value!=='object')return null;
 const v=value as {ok?:boolean;verified?:boolean;photos?:unknown[];next?:unknown};
 if(v.ok!==true||v.verified!==true||!Array.isArray(v.photos)||v.photos.length>40||!(v.next===null||idOk(v.next)&&v.next!==after))return null;
 const rows:ManagedAlbumImage[]=[];
 for(const raw of v.photos){
  const r=raw as {id?:unknown;url?:unknown;caption?:unknown;altText?:unknown;downloadable?:unknown;width?:unknown;height?:unknown};
  if(!r||!idOk(r.id)||!imagePath(r.url)||typeof r.caption!=='string'||typeof r.altText!=='string'||r.downloadable!==true)return null;
  const dim=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0&&v<=16000?v:1;
  rows.push({id:'managed-'+r.id,managedPhotoId:r.id,src:r.url,display:r.url,srcSet:'',width:dim(r.width),height:dim(r.height),alt:r.altText||'School event photograph',caption:r.caption,kind:'photograph',objectPosition:'50% 50%'});
 }
 if(new Set(rows.map(row=>row.managedPhotoId)).size!==rows.length||v.next!==null&&rows.length===0)return null;
 return {photos:rows,next:v.next};
}
/** Only owner-mapped, current-public, redistribution-cleared photos. Never infer
 * the school from caption/category/private folder. No API request until the
 * known school album is actually shown. Bounded 40 rows/120 DOM, no stale auth. */
export function useManagedSchoolAlbum(slug:string,enabled:boolean){
 const [rows,setRows]=useState<ManagedAlbumImage[]>([]),[next,setNext]=useState<string|null>(null),[busy,setBusy]=useState(false),[retry,setRetry]=useState<{after:string|null;append:boolean}|null>(null);
 const [group,setGroup]=useState(0),[firstLoaded,setFirstLoaded]=useState(false);
 const active=useRef<AbortController|null>(null);
 const request=useCallback(async(after:string|null,append:boolean)=>{
  if(!enabled||!validSlug.test(slug))return;
  active.current?.abort();const controller=new AbortController();active.current=controller;
  setBusy(true);setRetry(null);
  try{
   const params=new URLSearchParams({album:slug});if(after)params.set('after',after);
   const response=await fetch(api+'?'+params,{credentials:'omit',cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('unavailable');const data=pageOf(await response.json(),after);
   if(!data)throw Error('unverified');if(controller.signal.aborted)return;
   setRows(prev=>append?[...prev,...data.photos.filter(row=>!prev.some(old=>old.id===row.id))]:data.photos);setNext(data.next);setFirstLoaded(true);
   setGroup(prev=>append?prev+1:1);
  }catch{if(!controller.signal.aborted)setRetry({after,append});}
  finally{if(!controller.signal.aborted){setBusy(false);active.current=null;}}
 },[slug,enabled]);
 useEffect(()=>{active.current?.abort();setRows([]);setNext(null);setRetry(null);setGroup(0);setBusy(false);setFirstLoaded(false);if(enabled&&validSlug.test(slug))void request(null,false);return()=>active.current?.abort();},[slug,enabled,request]);
 const loadNext=()=>{if(next&&!busy)void request(next,group<3);};
 const retryLoad=()=>{if(retry&&!busy)void request(retry.after,retry.append);};
 return {rows:enabled?rows:EMPTY_ROWS,next:enabled?next:null,busy,retry:enabled&&retry!==null,firstLoaded,replaceNext:group>=3,loadNext,retryLoad};
}
