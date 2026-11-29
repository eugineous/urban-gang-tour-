'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {newsArchiveHref,type NewsArchiveQuery} from '@/lib/shared/news-archive';
import {StoryTile,type NewsDeskCard} from './NewsDeskCard';
import styles from './UrbanNewsFrontPage.module.css';

type Batch={page:number;stories:NewsDeskCard[]};

export default function NewsContinuation({query,pages,initialLinks}:{query:NewsArchiveQuery;pages:number;initialLinks:string[]}){
  const [batches,setBatches]=useState<Batch[]>([]);
  const [lastPage,setLastPage]=useState(pages);
  const [message,setMessage]=useState('');
  const [usePageLink,setUsePageLink]=useState(false);
  const nav=useRef<HTMLElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const request=useRef<AbortController|null>(null);
  const autoLoaded=useRef(false);
  const focusPage=useRef(0);
  const current=batches.at(-1)?.page??query.page;
  const nextHref=newsArchiveHref(query,current+1);
  const hasNext=current<lastPage;
  const load=useCallback(async(focus:boolean)=>{
    if(request.current||!hasNext)return;
    const controller=new AbortController();
    request.current=controller;
    let timedOut=false;
    const deadline=window.setTimeout(()=>{timedOut=true;controller.abort();},10_000);
    setMessage('Loading more stories…');
    try{
      const url=new URL(nextHref,window.location.origin);
      url.pathname='/api/site-data/news-desk';
      url.searchParams.set('include','cards');
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok)throw new Error('unavailable');
      const result=await response.json();
      if(!Array.isArray(result.stories)||!Number.isInteger(result.pageCount))throw new Error('invalid');
      const seen=new Set([...initialLinks,...batches.flatMap(batch=>batch.stories.map(story=>story.href))]);
      const stories:NewsDeskCard[]=result.stories.filter((story:NewsDeskCard)=>{
        if(seen.has(story.href))return false;
        seen.add(story.href);
        return true;
      });
      if(controller.signal.aborted)return;
      if(focus&&stories.length)focusPage.current=current+1;
      setBatches(previous=>[...previous,{page:current+1,stories}]);
      setLastPage(result.pageCount);
      setMessage(stories.length?`${stories.length} more stories loaded.`:'You’ve reached the end of this page.');
    }catch{
      if(controller.signal.aborted&&!timedOut)return;
      setUsePageLink(true);
      setMessage('Use the next page link to continue reading.');
    }finally{
      window.clearTimeout(deadline);
      if(request.current===controller)request.current=null;
    }
  },[batches,current,hasNext,initialLinks,nextHref]);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if(!focusPage.current)return;
    list.current?.querySelector<HTMLAnchorElement>(`[data-batch="${focusPage.current}"] a`)?.focus();
    focusPage.current=0;
  },[batches]);
  useEffect(()=>{
    if(!nav.current||!hasNext||autoLoaded.current||usePageLink||!('IntersectionObserver' in window))return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches||
      (navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData)return;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting)||autoLoaded.current)return;
      autoLoaded.current=true;
      observer.disconnect();
      void load(false);
    },{rootMargin:'0px 0px 220px'});
    observer.observe(nav.current);
    return ()=>observer.disconnect();
  },[hasNext,load,usePageLink]);
  // A live edition refresh can move a previously appended story onto page one.
  const firstPage=new Set(initialLinks);
  return <>
    <div ref={list}>{batches.map(batch=><div key={batch.page} className={styles.moreCards} data-batch={batch.page}>
      {batch.stories.filter(story=>!firstPage.has(story.href)).map(story=><StoryTile key={story.href} story={story} excerpt/>)}
    </div>)}</div>
    <nav ref={nav} aria-label="News archive pages" className={styles.pagination}>
      {query.page>1&&<a href={newsArchiveHref(query,query.page-1)} rel="prev">← Previous</a>}
      <span>{query.page===current?current:`${query.page}–${current}`} of {Math.max(current,lastPage)}</span>
      {hasNext&&<a href={nextHref} rel="next" onClick={event=>{
        if(usePageLink||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        autoLoaded.current=true;
        void load(true);
      }}>{usePageLink?'Next page':'More stories'} →</a>}
    </nav>
    <p className={styles.pageStatus} role="status">{message}</p>
  </>;
}
