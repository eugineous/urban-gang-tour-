import {newsAge} from '@/lib/shared/news-age';
import Link from 'next/link';
import {NEWS_EDITIONS,newsEdition} from '@/lib/shared/news-preferences';
import {NEWS_CATEGORIES} from '@/lib/shared/urban-news';
import {newsArchiveHref,queryEdition,type NewsArchiveQuery} from '@/lib/shared/news-archive';
import {selectNewsFront} from '@/lib/shared/news-ranking';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';
import {cleanNewsText} from '@/lib/shared/urban-news-editing';
import * as Icons from '@phosphor-icons/react/dist/ssr';
import type {AdFill} from '@/lib/shared/ad-placement';
import {InFeedAd} from './Ads';
import {SponsorTile} from './CampaignDisplays';
import NewsDisclosure from './NewsDisclosure';
import NewsHeadlines from './NewsHeadlines';
import NewsContinuation from './NewsContinuation';
import {StoryCredit,StoryImage,StoryMedia,StoryTile,calendar,categoryName,topicName,type NewsDeskStory} from './NewsDeskCard';
import Reveal from './Reveal';
import styles from './UrbanNewsFrontPage.module.css';

export function storyCategoryLinks(query:NewsArchiveQuery){
  return <nav className={styles.categories} aria-label="News categories">
    {['all',...NEWS_CATEGORIES].map(category=><Link key={category} href={newsArchiveHref({...query,category},1)} aria-current={query.category===category?'page':undefined}>{category==='all'?'All stories':categoryName(category)}</Link>)}
  </nav>;
}

/** KENYA | EAST AFRICA | GLOBAL: real links (work without JavaScript), the current edition marked aria-current. */
export function EditionSwitcher({query}:{query:NewsArchiveQuery}){
  const active=queryEdition(query);
  return <nav aria-label="Urban News editions"><ul className={styles.editions}>
    {NEWS_EDITIONS.map(edition=><li key={edition.id}><a href={edition.path} aria-current={edition.id===active?'page':undefined} data-edition={edition.id}>
      <span><span className={styles.srOnly}>Switch edition to </span>{edition.name}</span>
    </a></li>)}
  </ul></nav>;
}

/**
 * What an edition front shows above the fold: Top Stories (page 1 of an
 * unfiltered edition), the rest as Latest, and the headline strip (the newest
 * five of Latest, never a repeat of Top). `shown` is every href already on
 * screen, which Trending must not repeat.
 */
export function editionFrontLayout<T extends NewsDeskStory>(stories:readonly T[],query:NewsArchiveQuery,now:number){
  const {top,latest}=selectNewsFront(stories,!query.q&&query.category==='all'&&query.page===1,now,queryEdition(query));
  const strip=newestPublishedFirst(latest.length?latest:stories).slice(0,5);
  return {top,latest,strip,shown:new Set([...top,...strip].map(story=>story.href))};
}

const X_SEARCH={ke:'Kenya entertainment music',ea:'East Africa entertainment music',global:'entertainment news'} as const;

/** 16:9 rounded image with a bottom scrim; the story credit sits on the scrim in white. */
function TileMedia({story,lead=false}:{story:NewsDeskStory;lead?:boolean}){
  // The lead uses the shared 16:9 MediaCard frame (resized-image retry, fade-in); 2:1 was dropped so
  // every news frame keeps one ratio. Edition tiles keep the plain image.
  return <div className={styles.media}>{lead?<StoryMedia story={story} lead className={styles.leadImage}/>:<StoryImage story={story}/>}<div className={styles.overlay}><StoryCredit story={story}/></div></div>;
}

/** One white bento tile. The lead is the wide first row; the rest are edition tiles. */
function BentoTile({story,lead=false}:{story:NewsDeskStory;lead?:boolean}){
  const media=Boolean(story.image);
  const summary=cleanNewsText(story.summary),headline=cleanNewsText(story.headline);
  return <article className={`${styles.tile}${lead?' '+styles.lead:''}`} data-news-story={story.href} data-media={media||undefined}>
    <Link href={story.href}>
      {media&&<TileMedia story={story} lead={lead}/>}
      <div className={styles.tileCopy}>
        {!media&&<StoryCredit story={story}/>}
        <h3>{headline}</h3>
        {summary&&summary!==headline&&<p className={styles.excerpt}>{summary}</p>}
        {lead&&<span className={styles.readMore}>Read story <Icons.ArrowUpRight size={17} aria-hidden="true"/></span>}
      </div>
    </Link>
  </article>;
}

/**
 * `sponsor` is the server-decided Sponsor tile (loadSponsorTile from
 * lib/server/ad-inventory): a real live campaign, or null/absent for no tile.
 */
export default function UrbanNewsFrontPage({stories,trending,query,now,pages,xLinks,sponsor}:{stories:NewsDeskStory[];trending:NewsDeskStory[];query:NewsArchiveQuery;now:number;pages:number;xLinks:{url:string;user:string;date:string}[];sponsor?:AdFill|null}){
  const editionId=queryEdition(query),edition=newsEdition(editionId),marketName=edition.name;
  const editionQuery={...query,edition:editionId,country:undefined};
  const {top,latest,strip,shown}=editionFrontLayout(stories,query,now);
  // Trending never repeats Top Stories or the headline strip.
  const trendingShown=trending.filter(story=>newsAge(story.datePublished,now)==='current'&&!shown.has(story.href)).slice(0,5);
  const [lead,...supporting]=top;
  const latestTitle=query.q?'Search results':query.category==='all'?'Latest News':categoryName(query.category);
  const searchTerms=X_SEARCH[editionId];
  return <section className={`wrap ${styles.page}`} data-edition={editionId} data-reveal-scope="urban-news">
    <Reveal key={newsArchiveHref(editionQuery)} scope="urban-news" selector="[data-reveal-item],article[data-news-story]"/>
    <header className={styles.masthead}>
      <div><h1>Urban News<span>.</span></h1><p>{marketName} edition · Entertainment, sport and culture</p></div>
      <div className={styles.tools}>
        <a href="/news/latest?archive=1">Archive</a>
        <NewsDisclosure className={styles.disclosure} label={<><Icons.MagnifyingGlass size={19} aria-hidden="true"/><span className={styles.searchLabel}>Search</span></>} open={!!query.q}>
          <form action={edition.path} className={`${styles.dropdown} ${styles.search}`} role="search">
            <input type="hidden" name="category" value={query.category}/>
            <label htmlFor="desk-search">Search {marketName} news</label>
            <input id="desk-search" type="search" name="q" defaultValue={query.q} placeholder="Artist, story or event" maxLength={200}/>
            <button type="submit">Search</button>
          </form>
        </NewsDisclosure>
      </div>
    </header>
    <EditionSwitcher query={editionQuery}/>
    {!query.q&&<NewsHeadlines posts={strip} now={now} alerts/>}
    {storyCategoryLinks(editionQuery)}
    {lead&&<section className={styles.topStories} aria-labelledby="top-stories-heading">
      <header className={styles.sectionBar}><h2 id="top-stories-heading">Top Stories</h2>
        <div className={styles.topLinks}>{latest.length>0&&<a href="#latest-news">Latest News</a>}{trendingShown.length>0&&<a href="#trending">Trending <Icons.ArrowDown size={14} aria-hidden="true"/></a>}</div>
      </header>
      <div className={styles.bento} data-count={top.length}>
        <BentoTile story={lead} lead/>
        {supporting.map(story=><BentoTile key={story.href} story={story}/>)}
      </div>
      {!query.q&&<SponsorTile sponsor={sponsor} id="news-sponsor-label"/>}
    </section>}
    <div className={styles.layout}>
      <section id="latest-news" className={styles.latest} aria-labelledby="latest-heading">
        <div className={styles.sectionBar}><h2 id="latest-heading">{latestTitle}</h2>{query.category==='music'&&editionId==='ke'?<Link href="/music/kenya-chart">Kenya music chart ↗</Link>:<Link href="/editorial-policy">Editorial policy</Link>}</div>
        {latest.length?<div className={styles.cards}>{latest.slice(0,4).map(story=><StoryTile key={story.href} story={story} excerpt/>)}</div>:<p className={styles.empty}>{query.q?'No stories match this search.':lead?'You’re caught up in this edition.':`No ${query.category==='all'?'stories':topicName(query.category).toLowerCase()+' stories'} have been published in the ${marketName} edition in the past 48 hours.`}</p>}
        {!query.q&&latest.length>4&&<InFeedAd slotIndex={0}/>}
        {latest.length>4&&<div className={styles.cards}>{latest.slice(4).map(story=><StoryTile key={story.href} story={story} excerpt/>)}</div>}
        {pages>1&&<NewsContinuation key={newsArchiveHref(editionQuery)} query={editionQuery} pages={pages} initialLinks={stories.map(story=>story.href)}/>}
      </section>
      <aside className={styles.rail} aria-label="News side panels">
        <section id="trending" className={styles.latest} aria-labelledby="trending-heading" data-reveal-item>
          <h2 id="trending-heading"><Icons.TrendUp size={21} aria-hidden="true"/> Trending</h2>
          {trendingShown.length?<ol>{trendingShown.map(story=><li key={story.href}><Link href={story.href}>{cleanNewsText(story.headline)}</Link><StoryCredit story={story}/></li>)}</ol>:<p>No recent stories meet the trending threshold in this edition.</p>}
          <details className={styles.method}><summary>How stories are ranked</summary><p>Stories published in the past 48 hours qualify, except those already shown above. Where enough people have read a story in the past 24 hours, recent reading counts for most of its place, weighted toward the last few hours; otherwise, and for the rest of its place, recent reports and those backed by independent sources rank higher. Reads are anonymous hourly totals per story: no cookie, IP address or account is recorded.</p></details>
        </section>
        <section className={styles.advertise} aria-labelledby="advertise-heading" data-reveal-item>
          <h2 id="advertise-heading"><Icons.Megaphone size={21} aria-hidden="true"/> Advertise with Urban News</h2>
          <p>Display placements and Sponsored tiles for your event, release or brand, clearly labelled and kept out of checkout.</p>
          <Link href="/advertise">See formats and ask for our rate card <Icons.ArrowUpRight size={16} aria-hidden="true"/></Link>
        </section>
        <section aria-labelledby="x-heading" data-reveal-item><h2 id="x-heading">On X</h2>
          {xLinks.length>0&&<ul>{xLinks.map(post=><li key={post.url}>
            <a href={post.url} rel="external noopener noreferrer">@{post.user} · <time dateTime={post.date}>{calendar.format(new Date(post.date))}</time> ↗</a>
          </li>)}</ul>}
          <a href={'https://x.com/search?'+new URLSearchParams({q:searchTerms,f:'live'})} rel="external noopener noreferrer">{marketName} entertainment on X <Icons.ArrowUpRight size={16} aria-hidden="true"/></a>
        </section>
      </aside>
    </div>
  </section>;
}
