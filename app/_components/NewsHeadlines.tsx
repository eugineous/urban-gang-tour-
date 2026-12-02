'use client';

import {useEffect, useId, useRef, useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {CaretLeft, CaretRight, PushPin} from '@phosphor-icons/react';
import {defineCatalogue} from '@/lib/i18n/messages';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';
import {publicationDate} from '@/lib/shared/publication-date';
import {cleanNewsText} from '@/lib/shared/urban-news-editing';
import DocumentLink from '@/ui/components/DocumentLink';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import type {NewsCard} from './NewsCards';
import {automaticPopupWasShown,markAutomaticPopupShown} from '@/lib/client/automatic-popup';
import styles from './UrbanNews.module.css';

const refreshInterval = 5 * 60_000;
const breakingWindow = 6 * 60 * 60_000;

const labels = defineCatalogue({
  en: {headlines: 'Headlines', breaking: 'Breaking news'},
  sw: {headlines: 'Vichwa vya habari', breaking: 'Habari zinazochipuka'},
  fr: {headlines: 'À la une', breaking: 'Dernière minute'},
  'zh-Hans': {headlines: '新闻头条', breaking: '突发新闻'},
  ru: {headlines: 'Главные новости', breaking: 'Срочные новости'},
  es: {headlines: 'Titulares', breaking: 'Última hora'},
});

/** A tab returning after a long absence needs one refresh, regardless of missed intervals. */
export function watchNewsRefresh(refresh: () => void) {
  let due = Date.now() + refreshInterval;
  let timer: number | undefined;
  function schedule() {
    window.clearTimeout(timer);
    if (document.visibilityState !== 'visible') return;
    const now = Date.now();
    if (now >= due) {
      due = now + refreshInterval;
      refresh();
    }
    timer = window.setTimeout(schedule, due - now);
  }
  document.addEventListener('visibilitychange', schedule);
  schedule();
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
  };
}

export default function NewsHeadlines({posts, now, alerts=false}: {posts: (NewsCard & {href?:string})[]; now?: number;alerts?:boolean}) {
  const router = useRouter();
  const strip = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const [, startRefresh] = useTransition();
  const refreshDue = useRef(false);
  const heading = useId(), dialogTitle=useId();
  const t = useMessages(labels);
  const sorted = newestPublishedFirst(posts).map(post => ({...post, headline: cleanNewsText(post.headline)}));
  const breaking = sorted.filter(post => {
    if (now === undefined || post.newsVerification!=='confirmed' || !/^breaking(?: news)?\s*:/i.test(post.headline)) return false;
    const timestamp = publicationDate(post.datePublished)?.dateTime;
    if (!timestamp || timestamp.length === 10) return false;
    const age = now - Date.parse(timestamp);
    return age >= 0 && age < breakingWindow;
  });
  const news = breaking[0];
  const breakingId=news?.slug;
  const href=(post:NewsCard&{href?:string})=>post.href||'/news/'+encodeURIComponent(post.slug);
  const headlines=(breaking.length?breaking:sorted).slice(0,5);
  const current = Math.min(active, headlines.length - 1);
  useEffect(() => {
    function refreshIfReadingTop() {
      if (!refreshDue.current || window.scrollY > 320 || document.querySelector('dialog[open]')) return;
      refreshDue.current = false;
      startRefresh(() => router.refresh());
    }
    const stop = watchNewsRefresh(() => {
      refreshDue.current = true;
      refreshIfReadingTop();
    });
    window.addEventListener('scroll', refreshIfReadingTop, {passive:true});
    return () => {
      stop();
      window.removeEventListener('scroll', refreshIfReadingTop);
    };
  }, [router, startRefresh]);

  const count=headlines.length;
  useEffect(() => {
    const rail=strip.current;
    if (!rail || count < 2 || held) return;
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView=true;
    const observer=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting});
    observer.observe(rail);
    const timer=window.setInterval(()=>{
      if (motion.matches || !inView || document.hidden || rail.matches(':focus-within') ||
          (window.matchMedia('(hover:hover)').matches && rail.matches(':hover')) || dialog.current?.open) return;
      setActive(index=>(index+1)%count);
    },1000);
    return ()=>{window.clearInterval(timer);observer.disconnect()};
  },[count,held]);
  function goTo(offset:number){
    setActive(index=>(Math.min(index,count-1)+offset+count)%count);
  }

  useEffect(()=>{
    if(!alerts||!breakingId)return;
    const timer=window.setTimeout(()=>{
      const popup=dialog.current;
      const consent=document.querySelector('[data-privacy-preferences]');
      if(!popup||popup.open||document.hidden||automaticPopupWasShown()||
        document.querySelector('dialog[open]')||consent?.getClientRects().length)return;
      popup.showModal();
      markAutomaticPopupShown();
    },7000);
    return ()=>window.clearTimeout(timer);
  },[alerts,breakingId]);
  if (!sorted.length) return null;

  return <nav ref={strip} className={styles.headlines} data-breaking={!!news||undefined} aria-labelledby={heading}>
    <div className={styles.headlineHeader}>
      <h2 id={heading}>{t(news?'breaking':'headlines')}</h2>
      {news&&alerts&&<button type="button" ref={trigger} onClick={()=>dialog.current?.showModal()}>Alert</button>}
      {count>1&&<div className={styles.headlinePosition} aria-hidden="true">
        {headlines.map((post,index)=><span data-current={index===current||undefined} key={post.slug}/>)}
      </div>}
    </div>
    <div className={styles.headlineBody}>
      <ul>{headlines.map((post,index)=><li key={post.slug} data-headline-current={index===current?'true':undefined} aria-hidden={index!==current||undefined}>
        <DocumentLink href={href(post)} lang="en-KE" tabIndex={index===current?undefined:-1}>{post.headline.replace(/^breaking(?: news)?\s*:\s*/i,'')}</DocumentLink>
      </li>)}</ul>
      {count>1&&<div className={styles.headlineControls}>
        <button type="button" aria-label="Previous headline" onClick={()=>goTo(-1)}><CaretLeft size={18}/></button>
        <button type="button" aria-label="Next headline" onClick={()=>goTo(1)}><CaretRight size={18}/></button>
        <button type="button" aria-label="Hold current headline" aria-pressed={held} className={styles.holdHeadline} onClick={()=>setHeld(value=>!value)}><PushPin size={17} weight={held?'fill':'regular'}/></button>
      </div>}
    </div>
    {news&&alerts&&<dialog ref={dialog} className={styles.newsAlert} aria-labelledby={dialogTitle} onClose={()=>trigger.current?.focus()}>
      <p>{t('breaking')}</p><h2 id={dialogTitle}>{news.headline.replace(/^breaking(?: news)?\s*:\s*/i,'')}</h2>
      <p>{news.description}</p>
      <div><DocumentLink href={href(news)}>Read the story</DocumentLink>
        <form method="dialog"><button type="submit" autoFocus>Close</button></form></div>
    </dialog>}
  </nav>;
}
