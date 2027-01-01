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
function validPage(data:Page,after:Cursor){
 const cursor=data.next;
 return Array.isArray(data.photos)&&data.photos.length<=40&&
  data.photos.every(row=>row&&typeof row.id==='string'&&/^\d{1,10}$/.test(row.id)&&typeof row.url==='string'&&
   (/^\/(?!\/)/.test(row.url)||/^https:\/\//.test(row.url))&&
   [row.caption,row.category,row.altText].every(value=>typeof value==='string'))&&
  new Set(data.photos.map(row=>row.id)).size===data.photos.length&&
  (cursor===null||(typeof cursor==='string'&&/^(-?\d{1,10}):([1-9]\d{0,9})$/.test(cursor)&&cursor!==after&&data.photos.length>0));
}

export default function TourPhotoStream({first,initialAfter=null,initialTerm=''}:{first:Page|null;initialAfter?:Cursor;initialTerm?:string}){
 const t=useMessages(mediaMessages);
 const verifiedFirst=first&&validPage(first,initialAfter)?first:null;
 const [page,setPage]=useState(verifiedFirst??empty);
 const [query,setQuery]=useState(initialTerm);
 const [failed,setFailed]=useState<Load|null>(verifiedFirst?null:{...initial,term:initialTerm,after:initialAfter});
 const [busy,setBusy]=useState(false);
 const [batches,setBatches]=useState(1);
 // Keep navigation cursors, never a second copy of earlier photos or captions.
 const [starts,setStarts]=useState<Cursor[]>([initialAfter]);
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
     if((data as Page & {ok?:boolean;verified?:boolean}).ok!==true||(data as Page & {verified?:boolean}).verified!==true||!validPage(data,after))throw Error();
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

 return <section className={'wrap section '+styles.stream} aria-labelledby="latest-published-photos" data-photo-state={busy?'loading':failed?'unavailable':page.photos.length?'ready':'empty'}>
  <h2 ref={heading} tabIndex={-1} id="latest-published-photos">{t('publishedPhotos')}</h2>
  <p className={styles.explanation}>{t('publishedPhotoExplanation')}</p>
  <form role="search" method="get" action="/gallery#latest-published-photos" onSubmit={e=>{
    e.preventDefault();
    const term=String(new FormData(e.currentTarget).get('q')||'').trim();
    void load({...initial,term});
  }}>
    <input type="hidden" name="type" value="photos"/>
    <input type="search" name="q" defaultValue={initialTerm} maxLength={100} aria-label={t('searchPublishedPhotos')} placeholder={t('searchPublishedPhotos')}/>
    <button type="submit">{t('findPhotos')}</button>
  </form>
  {initialAfter&&starts.length===1&&<a href={"/gallery?type=photos"+(query?"&q="+encodeURIComponent(query):"")+"#latest-published-photos"}>{t('previousPhotos')}</a>}
  {starts.length>1&&<button type="button" disabled={busy} onClick={()=>void load({term:query,after:starts[starts.length-2],move:'back'})}>{t('previousPhotos')}</button>}
  {page.photos.length>0&&<PhotoGallery key={attempt} photos={page.photos} showCategories={false} allowEngagement/>}
  <p role="status" className={!page.photos.length?styles.emptyPanel:undefined}>{busy?t('loadingPhoto'):failed?t('photosUnavailable'):!page.photos.length?t(query.trim()?'noPhotos':'noPublishedPhotos'):''}</p>
  <noscript>{page.next&&<a href={"/gallery?type=photos"+(query?"&q="+encodeURIComponent(query):"")+"&after="+encodeURIComponent(page.next)+"#latest-published-photos"}>{t('morePhotos')}</a>}</noscript>
  {(failed||page.next)&&<button ref={marker} type="button" disabled={busy} onClick={()=>void load(failed??{term:query,after:page.next,move:batches>=batchesPerGroup?'next':'append'})}>{t(failed?'retry':'morePhotos')}</button>}
 </section>;
}
