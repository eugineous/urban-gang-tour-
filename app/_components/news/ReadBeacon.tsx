'use client';
import {useEffect} from 'react';
import {recordStoryRead} from '@/app/_components/Notify/push-client';

/** Visible time before a read counts. */
export const READ_VISIBLE_MS=10_000;
/** Share of the page scrolled before a read counts. */
export const READ_SCROLL_SHARE=0.5;
const SENT_PREFIX='ugt-news-read-sent:';

function alreadySent(id:string):boolean{
  try{return sessionStorage.getItem(SENT_PREFIX+id)==='1'}catch{return false}
}
function markSent(id:string){
  try{sessionStorage.setItem(SENT_PREFIX+id,'1')}catch{/* storage denied: at worst one more count this visit */}
}

/** Send one anonymous read for a story: the body is only {"id"}; nothing about the reader is sent or stored. */
export function sendRead(id:string,nav:Pick<Navigator,'sendBeacon'>|undefined=typeof navigator==='undefined'?undefined:navigator):boolean{
  if(alreadySent(id))return false;
  markSent(id);
  // Read/unread dots on /news/latest live on this device only.
  recordStoryRead(id);
  const body=JSON.stringify({id});
  try{
    if(nav?.sendBeacon?.('/api/news/read',new Blob([body],{type:'text/plain;charset=UTF-8'})))return true;
    void fetch('/api/news/read',{method:'POST',body,keepalive:true,credentials:'same-origin',headers:{'Content-Type':'text/plain;charset=UTF-8'}}).catch(()=>{});
    return true;
  }catch{return false}
}

/**
 * Counts an engaged read of a story page for Trending: after the page has
 * been visible for 10 seconds, or half of it has been scrolled. Once per story
 * per browser session (sessionStorage). Renders nothing.
 */
export default function ReadBeacon({id}:{id:string}){
  useEffect(()=>{
    if(!id||alreadySent(id))return;
    let done=false,visibleSince=document.hidden?0:Date.now(),dwell=0;
    const finish=()=>{if(done)return;done=true;cleanup();sendRead(id)};
    const onScroll=()=>{
      const doc=document.documentElement;
      if(doc.scrollHeight>0&&(scrollY+innerHeight)/doc.scrollHeight>=READ_SCROLL_SHARE&&scrollY>0)finish();
    };
    const tick=()=>{
      if(!document.hidden&&visibleSince)dwell+=Date.now()-visibleSince;
      visibleSince=document.hidden?0:Date.now();
      if(dwell>=READ_VISIBLE_MS)finish();
    };
    const timer=setInterval(tick,1000);
    addEventListener('scroll',onScroll,{passive:true});
    document.addEventListener('visibilitychange',tick);
    function cleanup(){clearInterval(timer);removeEventListener('scroll',onScroll);document.removeEventListener('visibilitychange',tick)}
    return cleanup;
  },[id]);
  return null;
}
