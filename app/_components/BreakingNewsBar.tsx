'use client';

import {useEffect,useState,useSyncExternalStore} from 'react';
import {usePathname} from 'next/navigation';
import styles from './BreakingNewsBar.module.css';

export type BreakingFlag={id:string;headline:string;url:string;expiresAt:string};

export const BREAKING_DISMISS_STORAGE_KEY='ugt:breaking-dismissed';
const STORAGE_KEY=BREAKING_DISMISS_STORAGE_KEY;
export const BREAKING_DISMISS_COOKIE='ugt_brk_dismissed';
/** Money, ticket and private screens never carry the bar. */
export const BREAKING_QUIET_PATHS=/^\/(?:checkout|pay|cart|orders|receipt|my-tickets|tickets|t|admin|account|organizer)(?:\/|$)/;
const QUIET_PATHS=BREAKING_QUIET_PATHS;

export function isBreakingFlag(value:unknown):value is BreakingFlag{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const v=value as Record<string,unknown>;
  return typeof v.id==='string'&&!!v.id&&typeof v.headline==='string'&&!!v.headline&&typeof v.url==='string'&&v.url.startsWith('/')&&!v.url.startsWith('//')&&typeof v.expiresAt==='string'&&Number.isFinite(Date.parse(v.expiresAt));
}

export function readDismissedBreaking():string|null{
  try{const stored=window.localStorage.getItem(STORAGE_KEY);if(stored)return stored}catch{}
  try{const match=document.cookie.match(new RegExp('(?:^|;\\s*)'+BREAKING_DISMISS_COOKIE+'=([^;]+)'));if(match)return decodeURIComponent(match[1])}catch{}
  return null;
}

/**
 * Client-only module state, so a bar remounted by a route change (AppShell keys
 * its shell by path) paints the reader's dismissal and the latest polled flag
 * in its first render instead of flashing back or shifting the page. Nothing
 * here is written during a server render, so requests never share it.
 */
let dismissedCache:string|null|undefined;
let latestFlag:{flag:BreakingFlag|null;at:number}|undefined;
const dismissListeners=new Set<()=>void>();
const notifyDismissed=()=>dismissListeners.forEach(listener=>listener());
function subscribeDismissed(listener:()=>void){
  dismissListeners.add(listener);
  const storage=(event:StorageEvent)=>{if(event.key===STORAGE_KEY||event.key===null){dismissedCache=undefined;notifyDismissed()}};
  window.addEventListener('storage',storage);
  return ()=>{dismissListeners.delete(listener);window.removeEventListener('storage',storage)};
}
export function dismissedBreakingSnapshot():string|null{
  if(dismissedCache===undefined)dismissedCache=readDismissedBreaking();
  return dismissedCache;
}
const serverDismissed=()=>null;
/** Set on <html> by the BreakingNews bootstrap before paint; read by the --breaking-h clearance CSS. */
export const BREAKING_DISMISSED_ATTR='data-breaking-dismissed';

/** Remembers only the dismissed flag id, so a new breaking story shows again. */
export function rememberDismissedBreaking(id:string){
  try{window.localStorage.setItem(STORAGE_KEY,id)}catch{}
  try{document.cookie=BREAKING_DISMISS_COOKIE+'='+encodeURIComponent(id)+'; Max-Age='+7*86400+'; Path=/; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'')}catch{}
  dismissedCache=id;notifyDismissed();
}

/**
 * The red BREAKING bar. The server render supplies `initial` (mount it through
 * BreakingNews, which reads the flag on the server) so the bar is part of the
 * first paint. After that it polls /api/site-data/breaking, hides itself when
 * the flag expires (no deploy needed), and stays dismissed for that flag id
 * across reloads.
 */
export default function BreakingNewsBar({initial=null,refreshMs=120_000}:{initial?:BreakingFlag|null;refreshMs?:number}){
  const pathname=usePathname()||'/';
  // A remount after a client navigation starts from the last polled flag; the
  // hydration render has none yet, so it matches the server HTML.
  const [flag,setFlag]=useState<BreakingFlag|null>(()=>latestFlag?latestFlag.flag:initial);
  const dismissed=useSyncExternalStore(subscribeDismissed,dismissedBreakingSnapshot,serverDismissed);
  const [now,setNow]=useState(()=>Date.now());

  // The bootstrap marks <html> with the dismissed id so the header clearance
  // stays off before hydration. Once a different flag is showing, drop it.
  useEffect(()=>{
    if(flag&&dismissedBreakingSnapshot()!==flag.id)document.documentElement.removeAttribute(BREAKING_DISMISSED_ATTR);
  },[flag]);

  useEffect(()=>{
    if(QUIET_PATHS.test(pathname))return;
    let cancelled=false,controller:AbortController|undefined;
    const load=async()=>{
      controller?.abort();controller=new AbortController();
      try{
        const response=await fetch('/api/site-data/breaking',{signal:controller.signal,headers:{Accept:'application/json'}});
        if(!response.ok)return;
        const value:unknown=await response.json();
        const next=isBreakingFlag(value)?value:null;
        latestFlag={flag:next,at:Date.now()};
        if(!cancelled)setFlag(next);
      }catch{/* a failed read keeps whatever is shown; never blocks the page */}
    };
    // A route change remounts the bar; skip the read it made moments ago.
    if(!latestFlag||Date.now()-latestFlag.at>=15_000)void load();
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load()},refreshMs);
    return ()=>{cancelled=true;controller?.abort();window.clearInterval(timer)};
  },[pathname,refreshMs]);

  // Hide exactly at expiry, even if no refresh happens in between.
  useEffect(()=>{
    if(!flag)return;
    const remaining=Date.parse(flag.expiresAt)-Date.now();
    setNow(Date.now());
    if(remaining<=0)return;
    const timer=window.setTimeout(()=>setNow(Date.now()),Math.min(remaining+50,2_147_000_000));
    return ()=>window.clearTimeout(timer);
  },[flag]);

  if(!flag||QUIET_PATHS.test(pathname)||dismissed===flag.id||Date.parse(flag.expiresAt)<=now)return null;
  return <div className={styles.bar} role="region" aria-label="Breaking news" data-breaking-id={flag.id}>
    <a className={styles.link} href={flag.url}>
      <span className={styles.pill}><span className={styles.dot} aria-hidden="true"/>Breaking</span>
      <span className={styles.headline}>{flag.headline}</span>
    </a>
    <button type="button" className={styles.dismiss} aria-label="Dismiss breaking news" onClick={()=>rememberDismissedBreaking(flag.id)}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none"/></svg>
    </button>
  </div>;
}
