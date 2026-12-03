import Link from 'next/link';
import {briefPhoto,isFullNewsReport,getPublisherBriefs,publisherBriefHref} from '@/lib/server/urban-news-briefs';
import {blockedNewsMaterial,cleanNewsText} from '@/lib/shared/urban-news-editing';
import styles from './UrbanMusicChart.module.css';

export default async function PublisherHeadlines({country}:{country?:string}) {
  const stories=(await getPublisherBriefs(country)).filter(isFullNewsReport).filter(story=>!blockedNewsMaterial(story.headline,story.body,story.topic));
  if(!stories.length)return null;
  const date=new Intl.DateTimeFormat('en-KE',{month:'short',day:'numeric',timeZone:'Africa/Nairobi'});
  return <section className={styles.chart} aria-label="From the entertainment press">
    <h2>Entertainment briefing</h2>
    <ul className={styles.press}>{stories.slice(0,10).map(story=>{
      const href=publisherBriefHref(story),photo=briefPhoto(story)!;
      return <li key={story.id}>
        <Link href={href} className={styles.briefLink}>
          <div className={styles.briefArt}><img src={photo.path} alt={photo.alt} srcSet={photo.srcSet} sizes="(max-width:600px) 45vw, 360px" width="1200" height="630" loading="lazy"/></div>
          <span>{cleanNewsText(story.headline)}</span>
        </Link>
        <small>{cleanNewsText(story.topic)} · {cleanNewsText(story.publisher)} · <time dateTime={story.sourceDate}>{date.format(new Date(story.sourceDate))}</time></small>
      </li>;
    })}</ul>
  </section>;
}
