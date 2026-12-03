import {readNewsDesk} from '@/app/_lib/news-desk';
import {newsArchiveHref} from '@/lib/shared/news-archive';
import {editionFor} from '@/lib/shared/news-preferences';
import {selectReadNext} from '@/lib/shared/news-read-next';
import {cleanNewsText} from '@/lib/shared/urban-news-editing';
import styles from './StoryReading.module.css';

type Current = {href:string; headline:string; section:string; country?:string; categories?:string[]};

/** Read next stays inside the story's own edition (Kenya, East Africa or Global). */
export default async function ReadNextStories({current}:{current:Current}) {
  const query = {edition:editionFor(current.country), q:'', category:'all', page:1};
  const {matches} = await readNewsDesk(query);
  const next = selectReadNext(matches, current);
  return <nav aria-label="Read next" className={styles.readNext}>
    <div className={styles.heading}><h2>{next.length ? 'Read next' : 'More Urban News'}</h2>
      <a href={newsArchiveHref(query)}>Latest stories →</a></div>
    {next.map(story=>{
      const headline=cleanNewsText(story.headline),summary=cleanNewsText(story.summary);
      return <article key={story.href} className={styles.card}>
        <a href={story.href}>
          <img src={story.image} srcSet={story.imageSrcSet} sizes="(max-width: 600px) 96px, 156px" alt={story.imageAlt?cleanNewsText(story.imageAlt):''} loading="lazy" decoding="async" width="156" height="110"/>
          <div><span className={styles.topic}>{cleanNewsText(story.section)}</span><h3>{headline}</h3></div>
        </a>
        {summary && summary !== headline && <p>{summary}</p>}
      </article>;
    })}
  </nav>;
}
