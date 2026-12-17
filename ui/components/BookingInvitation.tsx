"use client";
import {useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';
import {hasConsentChoice} from '@/lib/client/consent';
import {markAutomaticPopupShown} from '@/lib/client/automatic-popup';
import {openCampaignDialog} from '@/lib/client/campaign-dialog';
import {INVITATION_DISMISSED_KEY,invitationAllowedOn,invitationCanOpen,invitationWasDismissed} from '@/lib/client/booking-invitation';
import styles from './BookingInvitation.module.css';

export function BookingInvitation({paused=false}:{paused?:boolean}){
 const path=usePathname(),dialog=useRef<HTMLDialogElement>(null),player=useRef<HTMLVideoElement>(null);
 const [open,setOpen]=useState(false),[videoPaused,setVideoPaused]=useState(false),[manualVideo,setManualVideo]=useState(false),[failed,setFailed]=useState(false),[autoplay,setAutoplay]=useState(false);
 const [visible,setVisible]=useState(false),[expanded,setExpanded]=useState(false);
 const eligible=invitationAllowedOn(path);
 function dismiss(){
  try{localStorage.setItem(INVITATION_DISMISSED_KEY,String(Date.now()))}catch{}
  setVisible(false);setOpen(false);
 }
 useEffect(()=>{
  setExpanded(false);
  setVisible(false);
  if(!eligible||paused||open)return;
  const footer=document.querySelector('[data-site-footer]');
  let atFooter=false;
  const consider=()=>{
   const safe=invitationCanOpen({eligible,privacyReady:hasConsentChoice()&&!document.querySelector('aside[aria-label="Privacy preferences"]'),hidden:document.hidden,editing:!!document.activeElement?.closest('form,input,textarea,select,[contenteditable=true]'),otherOverlay:!!document.querySelector('[data-install-banner],.fan-trivia-invite,[data-membership-prompt][data-after-reading],dialog[open],.lightbox,.film-viewer,.modal-backdrop'),fullscreen:!!document.fullscreenElement,focusView:document.documentElement.dataset.focusView==='true',width:innerWidth});
   let dismissed=false;
   try{dismissed=invitationWasDismissed(localStorage.getItem(INVITATION_DISMISSED_KEY),Date.now())}catch{}
   setVisible(safe&&!dismissed&&!atFooter);
  };
  const observer=footer&&typeof IntersectionObserver!=='undefined'?new IntersectionObserver(([entry])=>{
    atFooter=entry.isIntersecting;
    consider();
  }):null;
  if(footer)observer?.observe(footer);
  const collapse=()=>setExpanded(false);
  consider();
  const timer=setInterval(consider,1000);
  window.addEventListener('scroll',collapse,{passive:true});
  return()=>{observer?.disconnect();clearInterval(timer);window.removeEventListener('scroll',collapse)};
 },[eligible,path,paused,open]);
 useEffect(()=>{
  if(!open||paused||!dialog.current)return;
  const close=openCampaignDialog(dialog.current);
  if(!close){setOpen(false);return}
  markAutomaticPopupShown();
  return close;
 },[open,paused]);
 useEffect(()=>{if(paused)setOpen(false)},[paused]);
 useEffect(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const sync=()=>setAutoplay(!reduced.matches&&document.documentElement.dataset.focusView!=='true'&&!(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData);
  sync();reduced.addEventListener('change',sync);window.addEventListener('ugt-focus-view',sync);
  return()=>{reduced.removeEventListener('change',sync);window.removeEventListener('ugt-focus-view',sync)};
 },[]);
 useEffect(()=>{
  const sync=()=>{if(open&&!paused&&!document.hidden&&!videoPaused&&!failed&&(autoplay||manualVideo))player.current?.play().catch(()=>{});else player.current?.pause()};
  sync();document.addEventListener('visibilitychange',sync);return()=>document.removeEventListener('visibilitychange',sync);
 },[open,paused,autoplay,manualVideo,videoPaused,failed]);
 if(!eligible)return null;
 return <>
 {visible&&!paused&&!open&&<aside className={styles.teaser} data-tour-preview aria-label="Meet the hosts"
   onPointerEnter={e=>{if(e.pointerType==='mouse')setExpanded(true)}}
   onPointerLeave={e=>{if(e.pointerType==='mouse'&&!e.currentTarget.contains(document.activeElement))setExpanded(false)}}
   onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setExpanded(false)}}
   onKeyDown={e=>{if(e.key==='Escape')setExpanded(false)}}>
   <button type="button" className={styles.preview} aria-label="Booking options" aria-expanded={expanded} onClick={e=>setExpanded(e.detail>0&&matchMedia('(hover:hover)').matches?true:!expanded)}>
    {autoplay?<video autoPlay muted playsInline loop src="/media-library/contact-hosts-loop-v2.mp4" aria-hidden="true"/>:<img src="/media-library/hosts-booking-poster-v1.webp" alt=""/>}
   </button>
   {expanded&&<div><small>Event hosts</small><strong>Eugine &amp; Lucy</strong><button type="button" onClick={()=>setOpen(true)}>Let’s talk ↗</button></div>}
   <button type="button" className={styles.closePreview} aria-label="Dismiss booking options" onClick={dismiss}>×</button>
 </aside>}
 <dialog ref={dialog} data-ugt-origin-policy="automatic" className={styles.dialog} data-host-invitation aria-labelledby="invitation-title" onCancel={event=>{event.preventDefault();dismiss()}} onClick={event=>{if(event.target!==event.currentTarget)return;const rect=event.currentTarget.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dismiss()}}>
  {open&&!paused&&<><header className={styles.heading}><span>Meet the hosts</span><button type="button" autoFocus aria-label="Close booking invitation" onClick={dismiss}>Close <span aria-hidden="true">×</span></button></header>
  <div className={styles.film}><video ref={player} width={768} height={216} src="/media-library/hosts-booking-loop-v1.mp4" poster="/media-library/hosts-booking-poster-v1.webp" muted playsInline loop preload="metadata" onError={()=>setFailed(true)} aria-label="Eugine Micah and Lucy Ogunde together"/>{!failed&&<button type="button" onClick={()=>{setManualVideo(true);setVideoPaused(videoPaused||!autoplay&&!manualVideo?false:true)}}>{(autoplay||manualVideo)&&!videoPaused?'Pause video':'Play video'}</button>}</div>
  <div className={styles.copy}><p className={styles.eyebrow}>Live event hosting</p><h2 id="invitation-title">Book Us</h2><p>Hosting for school shows, campus concerts and live events.</p>
  <a className={styles.primary} href="/book">Book Us <span aria-hidden="true">↗</span></a><a className={styles.secondary} href="/contact-us">Contact us</a><small>Your programme, quote and date are agreed before confirmation.</small><button className={styles.dismiss} type="button" onClick={dismiss}>Not now</button></div></>}
 </dialog></>;
}
