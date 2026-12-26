'use client';
import {useEffect,useRef,useState} from 'react';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {mediaMessages} from '@/ui/i18n/catalogues/media';
import type {photoWindow} from '@/lib/server/gallery-window';
import {PhotoGallery} from './PhotoGallery';
import styles from './TourPhotoStream.module.css';

type Page=Awaited<ReturnType<typeof photoWindow>>;
export default function TourPhotoStream({first}:{first:Page}){
 const t=useMessages(mediaMessages);
 const [page,setPage]=useState(first);
 const [query,setQuery]=useState('');
 const [failed,setFailed]=useState(false);
 const [busy,setBusy]=useState(false);
 const [automatic,setAutomatic]=useState(2);
 const marker=useRef<HTMLButtonElement>(null);
 const active=useRef<AbortController|null>(null);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>()=>active.current?.abort(),[]);

 async function load(term:string,after:string|null){
   active.current?.abort();
   const controller=new AbortController();
   active.current=controller;
   setBusy(true);
   setFailed(false);
   try{
     const params=new URLSearchParams({view:'photos',q:term});
     if(after)params.set('after',after);
     const response=await fetch('/api/site-data/gallery?'+params,{signal:controller.signal,cache:'no-store',referrerPolicy:'no-referrer'});
     if(!response.ok)throw Error();
     const data=await response.json() as Page;
     if(!Array.isArray(data.photos)||data.photos.length>40||!(data.next===null||typeof data.next==='string'))throw Error();
     if(!controller.signal.aborted)setPage(previous=>{
       const photos=new Map((after?previous.photos:[]).map(photo=>[photo.id,photo]));
       for(const photo of data.photos)photos.set(photo.id,photo);
       return {photos:[...photos.values()],next:data.next};
     });
   }catch{if(!controller.signal.aborted)setFailed(true)}
   finally{if(!controller.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{
   if(!automatic||failed||busy||!marker.current||!page.next||!('IntersectionObserver' in window))return;
   const observer=new IntersectionObserver(entries=>{
     if(!entries.some(entry=>entry.isIntersecting))return;
     observer.disconnect();
     setAutomatic(n=>Math.max(0,n-1));
     void load(query,page.next);
   },{rootMargin:'350px'});
   observer.observe(marker.current);
   return ()=>observer.disconnect();
 },[page.next,automatic,failed,busy,query]);

 return <section className={'wrap section '+styles.stream} aria-labelledby="latest-published-photos">
  <h2 id="latest-published-photos">{t('latestPhotos')}</h2>
  <form role="search" onSubmit={e=>{
    e.preventDefault();
    const term=String(new FormData(e.currentTarget).get('term')||'').trim();
    setQuery(term);setAutomatic(2);setAttempt(n=>n+1);
    setPage({photos:[],next:null});
    void load(term,null);
  }}>
    <input type="search" name="term" maxLength={100} aria-label={t('searchArchive')} placeholder={t('searchArchive')}/>
    <button>{t('findPhotos')}</button>
  </form>
  {page.photos.length>0&&<PhotoGallery key={attempt} photos={page.photos} showCategories={false}/>}
  <p role="status">{busy?t('loadingPhoto'):failed?t('photosUnavailable'):!page.photos.length?t('noPhotos'):''}</p>
  {(failed||page.next)&&<button ref={marker} type="button" disabled={busy} onClick={()=>{setAutomatic(2);void load(query,page.next)}}>{t(failed?'retry':'morePhotos')}</button>}
 </section>;
}
