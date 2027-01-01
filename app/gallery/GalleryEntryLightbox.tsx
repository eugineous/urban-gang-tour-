'use client';
import {useCallback,useEffect,useRef,useState,useMemo,type MouseEvent,type ReactNode} from 'react';
import type {GalleryImage} from '@/data/gallery-collections';
import {createSwipeTracker,lockScroll,wrapIndex} from '@/ui/components/GalleryLightbox';
import styles from './GalleryViewer.module.css';
import GalleryEngagement from '@/ui/components/GalleryEngagement';
import SchoolAlbumAccess from './SchoolAlbumAccess';
import {useManagedSchoolAlbum} from './useManagedSchoolAlbum';

export type GalleryViewerCollection={slug:string;title:string;category:string;description?:string;images:GalleryImage[];posters?:GalleryImage[]};
function ViewerImage({image,full=false}:{image:GalleryImage;full?:boolean}){
 const [original,setOriginal]=useState(full);
 return <img src={original?image.src:image.display} srcSet={!original&&image.srcSet?image.srcSet:undefined} sizes={!original&&image.srcSet?'120px':undefined} width={image.width} height={image.height} alt={image.alt} loading={full?'eager':'lazy'} decoding="async" style={full?{objectFit:'contain'}:{objectPosition:image.objectPosition}} onError={()=>{if(!original)setOriginal(true);}}/>;
}
export default function GalleryEntryLightbox({collection,children,className}:{collection:GalleryViewerCollection;children:ReactNode;className?:string}){
 const [index,setIndex]=useState<number|null>(null), dialog=useRef<HTMLDialogElement>(null),opener=useRef<HTMLAnchorElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 const historyOwner=useRef<string|null>(null),lastMarker=useRef<string|null>(null),lastIndex=useRef(0),swipe=useRef(createSwipeTracker());
 const isSchool=collection.category==='High schools'&&/^school-[a-z0-9-]+$/.test(collection.slug);
 const managed=useManagedSchoolAlbum(collection.slug,isSchool&&index!==null);
 const images=useMemo(()=>([...collection.images,...managed.rows]) as Array<GalleryImage&{managedPhotoId?:string}>,[collection.images,managed.rows]);
 const current=index===null?undefined:images[index],open=index!==null&&!!current;
 const href='/gallery/'+encodeURIComponent(collection.slug);
 const move=useCallback((step:number)=>setIndex(i=>i===null?null:wrapIndex(i,step,images.length)),[images.length]);
 const dismiss=useCallback((restore=true)=>{
  const marker=historyOwner.current;historyOwner.current=null;setIndex(null);swipe.current.cancel();
  if(restore&&marker&&history.state?.ugtGalleryViewer?.id===marker)history.back();
  requestAnimationFrame(()=>opener.current?.focus());
 },[]);
 useEffect(()=>{
  if(!open||!dialog.current)return;
  const d=dialog.current;d.showModal();closeButton.current?.focus();
  const unlock=lockScroll(document.body.style);
  return ()=>{if(d.open)d.close();unlock();};
 },[open,dismiss]);
 useEffect(()=>{if(index!==null)lastIndex.current=index;},[index]);
 useEffect(()=>{
  const pop=()=>{
   const marker=history.state?.ugtGalleryViewer;
   if(marker?.slug===collection.slug&&marker.id===lastMarker.current&&images.length){
    historyOwner.current=marker.id;setIndex(Math.min(lastIndex.current,images.length-1));
   }else if(historyOwner.current)dismiss(false);
  };
  window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop);
 },[collection.slug,images.length,dismiss]);
 function start(event:MouseEvent<HTMLAnchorElement>){
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!images.length)return;
  event.preventDefault();
  const marker=crypto.randomUUID();
  history.pushState({...history.state,ugtGalleryViewer:{id:marker,slug:collection.slug}},'',href);historyOwner.current=marker;lastMarker.current=marker;lastIndex.current=0;setIndex(0);
 }
 return <>
  <a ref={opener} href={href} className={className} data-archive-link={collection.slug} onClick={start} aria-haspopup={images.length?'dialog':undefined}>{children}</a>
  <dialog className={styles.dialog} ref={dialog} aria-label={collection.title+' photo album'} onCancel={e=>{e.preventDefault();dismiss();}} onClick={e=>{if(e.target===e.currentTarget)dismiss();}} onKeyDown={e=>{if((e.target as HTMLElement|undefined)?.closest?.('input,textarea,select,[contenteditable], [aria-label="School-issued private photos"], [aria-label="Urban Gang Tour website feedback"]'))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}}}>
   {current&&<div className={styles.photoLayout}>
    <header className={styles.header}><div><span className={styles.kicker}>{collection.category}</span><h2>{collection.title}</h2></div><button type="button" ref={closeButton} className={styles.icon} onClick={()=>dismiss()} aria-label="Close album">×</button></header>
    <figure className={styles.figure} onPointerDown={e=>swipe.current.start(e)} onPointerUp={e=>{const step=swipe.current.end(e);if(step)move(step);}} onPointerCancel={()=>swipe.current.cancel()}>
     <ViewerImage key={current.id} image={current} full/>
     <figcaption>{current.caption}{current.managedPhotoId&&<GalleryEngagement key={current.managedPhotoId} id={current.managedPhotoId}/>}</figcaption>
     {images.length>1&&<div className={styles.arrows}><button type="button" onClick={()=>move(-1)} aria-label="Previous photo">←</button><span aria-live="polite">{(index??0)+1} / {images.length}</span><button type="button" onClick={()=>move(1)} aria-label="Next photo">→</button></div>}
    </figure>
    <aside className={styles.related} aria-label="Photos in this album"><div className={styles.relatedTitle}><h3>In this album</h3><span>{images.length} {images.length===1?'photo':'photos'}</span></div>{collection.description&&<p>{collection.description}</p>}<div className={styles.thumbs}>{images.map((image,i)=><button key={image.id} type="button" className={styles.thumb} aria-current={index===i?'true':undefined} aria-label={'View photo '+(i+1)} onClick={()=>setIndex(i)}><ViewerImage key={image.id} image={image}/></button>)}</div>{isSchool&&<>{managed.retry&&<button type="button" className={styles.moreSchool} onClick={managed.retryLoad}>Retry photos</button>}{managed.next&&!managed.retry&&<button type="button" className={styles.moreSchool} disabled={managed.busy} onClick={()=>{if(managed.replaceNext)setIndex(0);managed.loadNext();}}>{managed.busy?'Loading photos…':managed.replaceNext?'Next photos':'More photos'}</button>}<SchoolAlbumAccess slug={collection.slug}/></>}{collection.posters?.length? <a className={styles.link} href={href}>Explore album and posters →</a>:<a className={styles.link} href={href}>Open full album →</a>}</aside>
   </div>}
  </dialog>
 </>;
}
