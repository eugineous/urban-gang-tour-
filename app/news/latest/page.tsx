import {CURRENT_NEWS_MS,newsAge} from '@/lib/shared/news-age';
import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {readLatestNews} from '@/app/_lib/news-desk';
import {metadataForPathDynamic} from '@/app/_lib/seo';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {requestTime} from '@/lib/server/request-time';
import {editionFor,newsEdition} from '@/lib/shared/news-preferences';
import {cleanNewsText} from '@/lib/shared/urban-news-editing';
import {SITE} from '@/lib/site';
import {countryName,topicName} from '@/app/_components/NewsDeskCard';
import LatestMarkers from './LatestMarkers';
import styles from './latest.module.css';

export const dynamic='force-dynamic';
const LATEST_PAGE_SIZE=20;
const LATEST_WINDOW_HOURS=CURRENT_NEWS_MS/3600000;
type Props={searchParams?:Promise<Record<string,string|string[]|undefined>>};

function pageOf(raw:string|string[]|undefined):number{
  return typeof raw==='string'&&/^[1-9]\d{0,3}$/.test(raw)?Number(raw):1;
}
const href=(page:number,archive=false)=>'/news/latest'+(archive?'?archive=1':'')+(page>1?(archive?'&':'?')+'page='+page:'');
const time=new Intl.DateTimeFormat('en-KE',{weekday:'short',hour:'numeric',minute:'2-digit',timeZone:'Africa/Nairobi'});

export async function generateMetadata({searchParams}:Props={}):Promise<Metadata>{
  if(!urbanNewsEnabled())return {title:'Urban News',robots:{index:false,follow:true}};
  const params=await searchParams;
  const page=pageOf(params?.page),archive=params?.archive==='1';
  const base=await metadataForPathDynamic('/news');
  const suffix=page>1?' | Page '+page:'';
  const title=(archive?'News archive':'Latest news, every edition')+' | Urban News'+suffix;
  const description='The latest reports and dated archive from Kenya, East Africa and the world.'+(suffix?' Page '+page+'.':'');
  const url=SITE.domain+href(page,archive);
  return {...base,title,description,alternates:{...base.alternates,canonical:url},
    openGraph:{...base.openGraph,title,description,url},twitter:{...base.twitter,title,description},
    ...(page>1?{robots:{index:false,follow:true}}:{})};
}

/**
 * /news/latest: every edition, newest first, the past 48 hours, one story per
 * event. Read/unread dots and "new since you last looked" come from this
 * device's own storage (LatestMarkers); nothing about the reader is sent.
 */
export default async function LatestNews({searchParams}:Props={}){
  if(!urbanNewsEnabled())notFound();
  const params=await searchParams;
  const page=pageOf(params?.page),archive=params?.archive==='1';
  const now=requestTime();
  const feed=await readLatestNews(now,archive?Infinity:CURRENT_NEWS_MS);
  const stories=feed.stories.filter(story=>newsAge(story.datePublished,now)===(archive?'archive':'current'));
  const pages=Math.max(1,Math.ceil(stories.length/LATEST_PAGE_SIZE));
  if(page>pages&&feed.current)notFound();
  const visible=stories.slice((page-1)*LATEST_PAGE_SIZE,page*LATEST_PAGE_SIZE);
  return <section className={`wrap ${styles.page}`} data-latest-news>
    <header className={styles.header}>
      <h1>{archive?'News archive':'Latest news'}</h1>
      <p>{archive?'Reports older than 48 hours from every edition.':`Every edition, newest first, from the past ${LATEST_WINDOW_HOURS} hours.`}</p>
      <nav aria-label="Urban News editions" className={styles.editions}><a href={href(1,!archive)}>{archive?'Latest news':'Archive'}</a><a href="/news">Kenya</a><a href="/news/east-africa">East Africa</a><a href="/news/global">Global</a></nav>
    </header>
    {!archive&&<LatestMarkers now={now}/>}
    {visible.length?<ol className={styles.list}>
      {visible.map(story=>{
        const headline=cleanNewsText(story.headline),summary=cleanNewsText(story.summary);
        const country=countryName(story.newsCountry);
        return <li key={story.href} className={styles.item} data-story-id={story.slug} data-published={Date.parse(story.datePublished)||0}>
          <span className={styles.dot} aria-hidden="true"/>
          <div>
            <p className={styles.meta}>
              {!archive&&<span className={styles.newLabel} data-new-label hidden>New · </span>}
              <time dateTime={story.datePublished}>{archive?new Date(story.datePublished).toLocaleDateString('en-KE',{timeZone:'Africa/Nairobi',dateStyle:'medium'}):time.format(new Date(story.datePublished))}</time>
              {' · '}{newsEdition(editionFor(story.newsCountry)).name}{' · '}{topicName(story.section)}{country&&<> · {country}</>}
              <span className={styles.readLabel} data-read-label hidden> · Read</span>
            </p>
            <h2><Link href={story.href}>{headline}</Link></h2>
            {summary&&summary!==headline&&<p className={styles.summary}>{summary}</p>}
          </div>
        </li>;
      })}
    </ol>:<p className={styles.status}>{archive?'No archived reports on this page.':'No full reports from the past 48 hours.'}</p>}
    {pages>1&&<nav aria-label="Latest news pages" className={styles.pager}>
      {page>1&&<a href={href(page-1,archive)} rel="prev">← Newer</a>}
      <span>Page {page} of {pages}</span>
      {page<pages&&<a href={href(page+1,archive)} rel="next">Older →</a>}
    </nav>}
  </section>;
}
