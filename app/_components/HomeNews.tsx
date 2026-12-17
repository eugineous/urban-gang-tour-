import Link from 'next/link';
import {NEWS_EDITIONS} from '@/lib/shared/news-preferences';
import {cfImage,cfSrcSet} from '@/lib/img';
import {homeSectionName,homeStoryDate,type HomeStory} from './HomeFrontData';
import styles from './HomeFront.module.css';

const SIZES='(max-width:639px) 92vw, (max-width:1023px) 46vw, 380px';

function StoryCard({story}:{story:HomeStory}){
  const date=homeStoryDate(story.datePublished);
  const srcSet=story.imageSrcSet||cfSrcSet(story.image);
  return <article className={styles.newsCard} data-home-story={story.href}>
    <Link href={story.href} className={styles.newsCardLink}>
      <span className={styles.newsMedia}>
        {story.image?<img src={cfImage(story.image,480)} srcSet={srcSet||undefined} sizes={srcSet?SIZES:undefined} alt={story.imageAlt}
          width={640} height={360} loading="lazy" decoding="async"/>
          :<span className={styles.newsTile} aria-hidden="true"><span>Urban</span><span>News</span></span>}
      </span>
      <span className={styles.newsScrimTop} aria-hidden="true"/>
      <span className={styles.newsScrimBottom} aria-hidden="true"/>
      <span className={styles.newsKicker}>{homeSectionName(story.section)} · {story.edition}</span>
      <span className={styles.newsText}>
        <strong className={styles.newsTitle}>{story.headline}</strong>
        {story.byline&&<span className={styles.newsDate}>{story.byline.name}</span>}
        {date&&<time className={styles.newsDate} dateTime={story.datePublished}>{date}</time>}
      </span>
    </Link>
  </article>;
}

/** Placeholder cards with the same 16:9 footprint while the stories stream in. */
function NewsLoading(){
  return <div className={styles.newsStrip} data-home-news-loading role="status">
    <span className={styles.visuallyHidden}>Loading the latest stories</span>
    {[0,1,2].map(index=><span key={index} className={`${styles.newsSkeleton} ${styles.skeleton}`} aria-hidden="true"/>)}
  </div>;
}

/**
 * Release 3 home news strip: the six latest full-length stories as 16:9
 * rounded cards with top and bottom scrims and white type over the image.
 * Server-rendered; images are below the fold, so all of them load lazily.
 */
export default function HomeNews({stories,loading=false}:{stories:HomeStory[];loading?:boolean}){
  const cards=stories.slice(0,6);
  return <section className={`wrap ${styles.news}`} data-section="news" aria-labelledby="home-latest-news" aria-busy={loading||undefined}>
    <header className={styles.sectionHead}>
      <div><p className={styles.eyebrow}>Urban News</p><h2 id="home-latest-news">Latest stories</h2></div>
      <nav className={styles.editions} aria-label="News editions">
        {NEWS_EDITIONS.map(edition=><Link key={edition.id} href={edition.path}>{edition.name}</Link>)}
      </nav>
    </header>
    {loading?<NewsLoading/>:cards.length?<div className={styles.newsStrip}>
      {cards.map(story=><StoryCard key={story.href} story={story}/>)}
    </div>:<div className={styles.empty} data-home-news-empty>
      <p>New stories from the Kenya, East Africa and Global editions appear here as soon as they are published.</p>
      <Link className={styles.secondaryAction} href="/news">Open Urban News</Link>
    </div>}
    <p className={styles.sectionFoot}><Link href="/news">All news <span aria-hidden="true">→</span></Link></p>
  </section>;
}
