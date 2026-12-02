import Link from 'next/link';
import {NEWS_EDITIONS} from '@/lib/shared/news-preferences';
import {homeSectionName,homeStoryDate,type HomeStory} from './HomeFrontData';
import styles from './HomeFront.module.css';

function StoryVisual({story,lead}:{story:HomeStory;lead:boolean}){
  return <span className={lead?styles.leadImage:styles.storyThumb}>
    {story.image?<img src={story.image} srcSet={story.imageSrcSet} sizes={lead?'(max-width:760px) 92vw, 720px':'(max-width:760px) 30vw, 200px'}
      alt={story.imageAlt} width={1200} height={675} loading={lead?'eager':'lazy'} decoding="async"/>
      :<span className={styles.newsTile} aria-hidden="true"><span>Urban</span><span>News</span></span>}
  </span>;
}

function StoryMeta({story}:{story:HomeStory}){
  const date=homeStoryDate(story.datePublished);
  return <span className={styles.storyMeta}>
    <span>{homeSectionName(story.section)}</span> · <span>{story.edition}</span>
    {date&&<> · <time dateTime={story.datePublished}>{date}</time></>}
  </span>;
}

/** Placeholder shapes shown while the stories stream in; same footprint as the loaded block. */
function NewsLoading(){
  return <div className={styles.newsGrid} data-home-news-loading role="status">
    <span className={styles.visuallyHidden}>Loading the latest stories</span>
    <div className={styles.leadStory} aria-hidden="true"><span className={`${styles.leadImage} ${styles.skeleton}`}/><span className={`${styles.skeletonLine} ${styles.skeleton}`}/><span className={`${styles.skeletonLine} ${styles.skeleton}`}/></div>
    <div className={styles.moreStories} aria-hidden="true">{[0,1,2,3].map(index=><span key={index} className={`${styles.skeletonRow} ${styles.skeleton}`}/>)}</div>
  </div>;
}

/** "Latest from Urban News": one large 16:9 lead story and up to four more. */
export default function HomeLatestNews({stories,loading=false}:{stories:HomeStory[];loading?:boolean}){
  const [lead,...rest]=stories;
  return <section className={`wrap ${styles.news}`} data-section="news" aria-labelledby="home-latest-news" aria-busy={loading||undefined}>
    <header className={styles.sectionHead}>
      <div><p className={styles.eyebrow}>Urban News</p><h2 id="home-latest-news">Latest from Urban News</h2></div>
      <nav className={styles.editions} aria-label="News editions">
        {NEWS_EDITIONS.map(edition=><Link key={edition.id} href={edition.path}>{edition.name}</Link>)}
      </nav>
    </header>
    {loading?<NewsLoading/>:lead?<div className={styles.newsGrid}>
      <article className={styles.leadStory} data-home-story={lead.href}>
        <Link href={lead.href} className={styles.leadLink}>
          <StoryVisual story={lead} lead/>
          <StoryMeta story={lead}/>
          <h3>{lead.headline}</h3>
          {lead.summary&&<p>{lead.summary}</p>}
        </Link>
        {lead.byline&&<p className={styles.byline}>By <Link href={lead.byline.href}>{lead.byline.name}</Link></p>}
      </article>
      {rest.length>0&&<ol className={styles.moreStories}>
        {rest.map(story=><li key={story.href} data-home-story={story.href}><Link href={story.href} className={styles.storyRow}>
          <StoryVisual story={story} lead={false}/>
          <span><StoryMeta story={story}/><strong>{story.headline}</strong></span>
        </Link></li>)}
      </ol>}
    </div>:<div className={styles.empty} data-home-news-empty>
      <p>New stories from the Kenya, East Africa and Global editions appear here as soon as they are published.</p>
      <Link className={styles.secondaryAction} href="/news">Open Urban News</Link>
    </div>}
    <p className={styles.sectionFoot}><Link href="/news">All news <span aria-hidden="true">→</span></Link></p>
  </section>;
}
