import {readNewsDesk} from '@/app/_lib/news-desk';
import {newsArchiveHref} from '@/lib/shared/news-archive';
import {selectReadNext} from '@/lib/shared/news-read-next';
import styles from './StoryReading.module.css';

type Current = {href:string; headline:string; section:string; country?:string; categories?:string[]};

export default async function ReadNextStories({current}:{current:Current}) {
  const query = {country:current.country || 'Global', q:'', category:'all', page:1};
  const {matches} = await readNewsDesk(query);
  const next = selectReadNext(matches, current);
  return <nav aria-label="Read next" className={styles.readNext}>
    <div className={styles.heading}><h2>{next.length ? 'Read next' : 'More Urban News'}</h2>
      <a href={newsArchiveHref(query)}>Latest stories →</a></div>
    {next.map(story=><article key={story.href} className={styles.card}>
      <a href={story.href}>
        <img src={story.image} srcSet={story.imageSrcSet} sizes="(max-width: 600px) 96px, 156px" alt="" loading="lazy" decoding="async" width="156" height="110"/>
        <div><span className={styles.topic}>{story.section}</span><h3>{story.headline}</h3></div>
      </a>
      {story.summary && story.summary !== story.headline && <p>{story.summary}</p>}
    </article>)}
  </nav>;
}
