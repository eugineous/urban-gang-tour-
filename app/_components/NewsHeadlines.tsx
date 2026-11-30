'use client';

import {useEffect, useId, useRef, useState, useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {defineCatalogue} from '@/lib/i18n/messages';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';
import {publicationDate} from '@/lib/shared/publication-date';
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
  const strip = useRef<HTMLUListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(0);
  const [refreshing, startRefresh] = useTransition();
  const refreshDue = useRef(false);
  const heading = useId(), dialogTitle=useId();
  const t = useMessages(labels);
  const sorted = newestPublishedFirst(posts);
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

  function goTo(index: number) {
    const rail=strip.current;
    if (!rail || index < 0 || index >= headlines.length) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.scrollTo({left:index*rail.clientWidth,behavior:reduced?'instant':'smooth'});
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

  return <nav className={styles.headlines} data-breaking={!!news||undefined} aria-labelledby={heading}>
    <div className={styles.headlineHeader}>
      <h2 id={heading}>{t(news?'breaking':'headlines')}</h2>
      <div className={styles.headlineControls}>
        {news&&alerts&&<button type="button" ref={trigger} onClick={()=>dialog.current?.showModal()}>Alert</button>}
        <button type="button" aria-label="Refresh headlines" title="Refresh headlines" disabled={refreshing}
          onClick={() => {refreshDue.current = false; startRefresh(() => router.refresh());}}>↻</button>
      </div>
    </div>
    <div className={styles.headlineBody}>
      <ul ref={strip} onScroll={event=>{
        const rail=event.currentTarget;
        if(rail.clientWidth) setActive(Math.round(rail.scrollLeft/rail.clientWidth));
      }}>{headlines.map(post=><li key={post.slug}>
        <DocumentLink href={href(post)} lang="en-KE">{post.headline.replace(/^breaking(?: news)?\s*:\s*/i,'')}</DocumentLink>
      </li>)}</ul>
      {headlines.length>1&&<div className={styles.headlineControls}>
        <button type="button" aria-label="Previous headline" disabled={current<=0} onClick={()=>goTo(current-1)}>‹</button>
        <button type="button" aria-label="Next headline" disabled={current>=headlines.length-1} onClick={()=>goTo(current+1)}>›</button>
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
