'use client';
import {useEffect,useId,useRef,useState,type MouseEvent,type ReactNode} from 'react';
import {videoHref,youtubeEmbed,type LibraryVideo} from '@/lib/shared/video-library';
import {lockScroll} from '@/ui/components/GalleryLightbox';
import {useMediaCaptions,VideoCaptionTrack,VideoTranscript} from '@/ui/components/MediaCaptions';
import styles from './GalleryViewer.module.css';
type CardVideo=Omit<LibraryVideo,'date'>&{date?:string};
const PLAY_EVENT='ugt-media-play';

export function GalleryVideoOverlay({video,children,className,ariaLabel}:{video:CardVideo;children:ReactNode;className?:string;ariaLabel?:string}){
 const [open,setOpen]=useState(false),[small,setSmall]=useState(false),[failed,setFailed]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),opener=useRef<HTMLAnchorElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 const source=video.source,key='gallery-overlay-'+video.id+'-'+useId(),nativeVideo=useRef<HTMLVideoElement>(null);
 const captions=useMediaCaptions(video.origin==='media-library'?video.id:undefined,open);
 const href=videoHref(video),providerHref=source.type==='instagram'&&/^https:\/\/(?:www\.)?instagram\.com\//.test(source.permalink)?source.permalink:href;
 function close(){setOpen(false);setSmall(false);requestAnimationFrame(()=>opener.current?.focus());}
 useEffect(()=>{
  if(!open)return;
  const stop=(event:Event)=>{if((event as CustomEvent).detail!==key){setOpen(false);setSmall(false);}};
  const back=()=>{setOpen(false);setSmall(false);};window.addEventListener(PLAY_EVENT,stop);window.addEventListener('popstate',back);
  return ()=>{window.removeEventListener(PLAY_EVENT,stop);window.removeEventListener('popstate',back);};
 },[open,key]);
 useEffect(()=>{
  const d=dialog.current;if(!open||!d)return;
  if(d.open)d.close();small?d.show():d.showModal();closeButton.current?.focus();
  const unlock=small?()=>{}:lockScroll(document.body.style);
  return ()=>{if(d.open)d.close();unlock();};
 },[open,small]);
 function start(event:MouseEvent<HTMLAnchorElement>){
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();window.dispatchEvent(new CustomEvent(PLAY_EVENT,{detail:key}));setFailed(false);setSmall(false);setOpen(true);
 }
 return <>
  <a ref={opener} className={className} href={href} onClick={start} aria-label={ariaLabel||'Play '+video.title} aria-haspopup="dialog">{children}</a>
  <dialog ref={dialog} className={small?styles.mini:styles.dialog+' '+styles.videoDialog} aria-label={video.title} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(!small&&e.target===e.currentTarget)close();}}>
   {open&&<div className={styles.videoLayout}>
    <header className={styles.header}><div><span className={styles.kicker}>{video.category}</span><h2>{video.title}</h2></div><div className={styles.actions}><button type="button" className={styles.icon} onClick={()=>setSmall(v=>!v)} aria-label={small?'Expand video':'Minimize video'}>{small?'↗':'−'}</button><button type="button" className={styles.icon} ref={closeButton} onClick={close} aria-label="Close video">×</button></div></header>
    <div className={styles.player} data-portrait={video.height>=video.width}>
     {source.type==='youtube'?<iframe src={youtubeEmbed(source.id)} title={video.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:<video ref={nativeVideo} src={source.src} controls playsInline autoPlay preload="none" aria-label={video.title} poster={video.poster} onError={()=>setFailed(true)}><VideoCaptionTrack captions={captions}/></video>}
    </div>
    {!small&&<div className={styles.videoDetails}>{failed&&<p role="alert">Playback failed. Try opening the original video.</p>}{video.description&&<p>{video.description}</p>}{source.type!=='youtube'&&<label className={styles.speed}>Playback speed <select defaultValue="1" onChange={e=>{if(nativeVideo.current)nativeVideo.current.playbackRate=Number(e.target.value);}}>{[.5,.75,1,1.25,1.5,2].map(speed=><option key={speed} value={speed}>{speed}×</option>)}</select></label>}<a className={styles.link} href={providerHref} target="_blank" rel="noopener noreferrer">{source.type==='youtube'?'Watch on YouTube ↗':source.type==='instagram'&&providerHref!==href?'Watch on Instagram ↗':'Open original video ↗'}</a>{video.collection&&<a className={styles.link} href={'/gallery/'+encodeURIComponent(video.collection)}>Explore the album →</a>}<VideoTranscript captions={captions}/></div>}
   </div>}
  </dialog>
 </>;
}
export default GalleryVideoOverlay;
