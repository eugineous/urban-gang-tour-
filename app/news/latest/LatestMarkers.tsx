'use client';
import {useEffect,useState} from 'react';
import {latestSeenAt,markLatestSeen,readStoryIds} from '@/app/_components/Notify/push-client';

/**
 * Device-only reading marks for /news/latest: a dot and "Read" on stories
 * this browser has read, "New" on stories published since its last visit to
 * this page. Reads localStorage only; nothing is sent to the server.
 */
export default function LatestMarkers({now}:{now:number}){
  const [fresh,setFresh]=useState(0);
  useEffect(()=>{
    const read=new Set(readStoryIds()),seen=latestSeenAt();
    let count=0;
    for(const item of document.querySelectorAll<HTMLElement>('[data-latest-news] [data-story-id]')){
      const id=item.dataset.storyId??'',published=Number(item.dataset.published)||0;
      const isRead=read.has(id),isNew=seen>0&&published>seen&&!isRead;
      item.toggleAttribute('data-read',isRead);
      item.toggleAttribute('data-new',isNew);
      item.querySelector<HTMLElement>('[data-read-label]')?.toggleAttribute('hidden',!isRead);
      item.querySelector<HTMLElement>('[data-new-label]')?.toggleAttribute('hidden',!isNew);
      if(isNew)count++;
    }
    setFresh(count);
    markLatestSeen(Math.min(Date.now(),now+5*60_000));
  },[now]);
  return <p role="status" aria-live="polite" className="latest-fresh">{fresh>0?`${fresh} new ${fresh===1?'story':'stories'} since you last looked.`:''}</p>;
}
