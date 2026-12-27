'use client';
import {useEffect,useRef,useState} from 'react';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {mediaMessages} from '@/ui/i18n/catalogues/media';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import type {photoWindow} from '@/lib/server/gallery-window';
import {PhotoGallery} from './PhotoGallery';
import styles from './TourPhotoStream.module.css';

type Page=Awaited<ReturnType<typeof photoWindow>>;
type Cursor=string|null;
type Load={term:string;after:Cursor;move:'search'|'append'|'next'|'back'};
const empty:Page={photos:[],next:null};
const initial:Load={term:'',after:null,move:'search'};
const batchesPerGroup=3;

export default function TourPhotoStream({first}:{first:Page|null}){
 const t=useMessages(mediaMessages);
 const [page,setPage]=useState(first??empty);
 const [query,setQuery]=useState('');
 const [failed,setFailed]=useState<Load|null>(first?null:initial);
 const [busy,setBusy]=useState(false);
 const [batches,setBatches]=useState(1);
 // Keep navigation cursors, never a second copy of earlier photos or captions.
 const [starts,setStarts]=useState<Cursor[]>([null]);
 const marker=useRef<HTMLButtonElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const active=useRef<AbortController|null>(null);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>()=>active.current?.abort(),[]);

 async function load(request:Load){
   const {term,after,move}=request;
   active.current?.abort();
   const controller=new AbortController();
   active.current=controller;
   setBusy(true);
   setFailed(null);
   if(move==='search'){
     setQuery(term);
     setPage(empty);
     setStarts([null]);
   }
   try{
     const params=new URLSearchParams({view:'photos',q:term});
     if(after)params.set('after',after);
     const response=await fetchWithTimeout('/api/site-data/gallery?'+params,{signal:controller.signal,cache:'no-store',referrerPolicy:'no-referrer'});
     if(!response.ok)throw Error();
     const data=await response.json() as Page;
     if(!Array.isArray(data.photos)||data.photos.length>40||
       !(data.next===null||(typeof data.next==='string'&&data.next!==after&&data.photos.length>0)))throw Error();
     if(controller.signal.aborted)return;
     if(move==='append'){
       setPage(previous=>{
         const photos=new Map(previous.photos.map(photo=>[photo.id,photo]));
         for(const photo of data.photos)photos.set(photo.id,photo);
         return {photos:[...photos.values()],next:data.next};
       });
       setBatches(n=>n+1);
     }else{
       setPage(data);
       setBatches(1);
       setAttempt(n=>n+1);
       if(move==='next')setStarts(previous=>[...previous,after]);
       if(move==='back')setStarts(previous=>previous.slice(0,-1));
       if(move!=='search'){
         heading.current?.focus({preventScroll:true});
         heading.current?.scrollIntoView({block:'start'});
       }
     }
   }catch{if(!controller.signal.aborted)setFailed(request)}
   finally{if(!controller.signal.aborted){active.current=null;setBusy(false)}}
 }
 useEffect(()=>{
   if(batches>=batchesPerGroup||failed||busy||!marker.current||!page.next||!('IntersectionObserver' in window))return;
   let disposed=false;
   const observer=new IntersectionObserver(entries=>{
     if(disposed||active.current||!entries.some(entry=>entry.isIntersecting))return;
     disposed=true;
     observer.disconnect();
     void load({term:query,after:page.next,move:'append'});
   },{rootMargin:'350px'});
   observer.observe(marker.current);
   return ()=>{disposed=true;observer.disconnect()};
 },[page.next,batches,failed,busy,query]);

 return <section className={'wrap section '+styles.stream} aria-labelledby="latest-published-photos">
  <h2 ref={heading} tabIndex={-1} id="latest-published-photos">{t('latestPhotos')}</h2>
  <form role="search" onSubmit={e=>{
    e.preventDefault();
    const term=String(new FormData(e.currentTarget).get('term')||'').trim();
    void load({...initial,term});
  }}>
    <input type="search" name="term" maxLength={100} aria-label={t('searchArchive')} placeholder={t('searchArchive')}/>
    <button>{t('findPhotos')}</button>
  </form>
  {starts.length>1&&<button type="button" disabled={busy} onClick={()=>void load({term:query,after:starts[starts.length-2],move:'back'})}>{t('previousPhotos')}</button>}
  {page.photos.length>0&&<PhotoGallery key={attempt} photos={page.photos} showCategories={false}/>}
  <p role="status">{busy?t('loadingPhoto'):failed?t('photosUnavailable'):!page.photos.length?t('noPhotos'):''}</p>
  {(failed||page.next)&&<button ref={marker} type="button" disabled={busy} onClick={()=>void load(failed??{term:query,after:page.next,move:batches>=batchesPerGroup?'next':'append'})}>{t(failed?'retry':'morePhotos')}</button>}
 </section>;
}
