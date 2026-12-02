import {Suspense} from 'react';
import {readNewsDesk} from '@/app/_lib/news-desk';
import {getBlogPostSummaries} from '@/app/_lib/blog';
import {readPublicEvents} from '@/lib/server/public-events';
import {readPublicProducts} from '@/lib/server/public-products';
import {requestTime} from '@/lib/server/request-time';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';
import {HomeMerch} from '@/ui/components/HomeDiscovery';
import type {OwnedEvent} from '@/ui/lib/owned-event-presentation';
import {homeEventRail,homeHeroEvent,homeHeroRecent,homeStories,type HomeStoryInput} from './HomeFrontData';
import HomeHero from './HomeHero';
import HomeLatestNews from './HomeLatestNews';
import HomeEventsRail from './HomeEventsRail';
import HomeSubscribe from './HomeSubscribe';
import styles from './HomeFront.module.css';

async function latestStories(newsMode:boolean):Promise<HomeStoryInput[]>{
  if(newsMode)return readNewsDesk({q:'',category:'all',page:1,edition:'ke'}).then(desk=>desk.visible as HomeStoryInput[],()=>[]);
  // Legacy mode: the owned blog, newest first, as plain card data.
  const posts=await getBlogPostSummaries().catch(()=>[]);
  return newestPublishedFirst(posts).slice(0,12).map(post=>({href:'/news/'+encodeURIComponent(post.slug),headline:post.headline,summary:post.description,
    section:post.section,image:post.image,imageAlt:post.imageAlt,datePublished:post.datePublished,newsCountry:post.newsCountry}));
}

/**
 * The news block, streamed on its own. A slow or unavailable newsroom snapshot
 * never holds back the hero, events or shop; readers see a loading block until
 * the stories arrive, and the empty-state card if the read fails.
 */
export async function HomeNewsSection({stories}:{stories:Promise<HomeStoryInput[]>}){
  const rows=await stories.catch(()=>[] as HomeStoryInput[]);
  return <HomeLatestNews stories={homeStories(rows,5)}/>;
}

/**
 * The Release 2 home page: hosts and headline event, Urban News, the events
 * rail, merchandise, then newsletter and app install. Each read fails
 * independently and every section has a non-empty fallback. Events and
 * products are awaited (they are the ticketing page); news streams behind
 * a Suspense boundary.
 */
export default async function HomeFront({newsMode}:{newsMode:boolean}){
  const now=requestTime();
  // Start the news read now so it runs alongside the event and product reads,
  // but do not wait for it here.
  const stories=latestStories(newsMode).catch(()=>[] as HomeStoryInput[]);
  const [events,products]=await Promise.all([
    readPublicEvents().then(rows=>({rows:rows as OwnedEvent[],current:true}),()=>({rows:[] as OwnedEvent[],current:false})),
    readPublicProducts().then(rows=>({rows,current:true}),()=>({rows:[],current:false})),
  ]);
  const featured=homeHeroEvent(events.rows,now);
  return <div className={styles.front} data-home-front>
    <HomeHero featured={featured} recent={homeHeroRecent(events.rows,now,featured?.event)} now={now} current={events.current}/>
    <Suspense fallback={<HomeLatestNews stories={[]} loading/>}>
      <HomeNewsSection stories={stories}/>
    </Suspense>
    <HomeEventsRail rail={homeEventRail(events.rows,now,8)} now={now} current={events.current}/>
    <div data-section="shop"><HomeMerch products={products.rows} current={products.current}/></div>
    <HomeSubscribe/>
  </div>;
}
