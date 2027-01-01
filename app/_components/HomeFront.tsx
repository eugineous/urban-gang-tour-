import {homeProjection,frontCatalogue} from '@/lib/server/front-catalogue';
import NextLink from 'next/link';
import DocumentLink from '@/ui/components/DocumentLink';
const Link=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE?DocumentLink:NextLink;
import {Suspense} from 'react';
import {readPublicEvents} from '@/lib/server/public-events';
import {readPublicProducts} from '@/lib/server/public-products';
import {requestTime} from '@/lib/server/request-time';
import {cfImage,cfSrcSet} from '@/lib/img';
import {FallbackImage} from '@/app/_components/FallbackImage';
import {HomeMerch} from '@/ui/components/HomeDiscovery';
import {homepageUpcomingEvents} from '@/ui/lib/home-discovery';
import {ownedEventPresentation,type OwnedEvent} from '@/ui/lib/owned-event-presentation';
import tourTimeline from '@/ui/data/tour-timeline.json';
import {galleryCollection} from '@/data/gallery-collections';
import {homeEventRail,safePoster,type HomeEventRail} from './HomeFrontData';
import {TourQuestions,OpportunityRoutes} from './Programmes';
import HomeHero,{HomeDiscoveryFilters,type HomeHeroChip,type HomeHeroProof} from './HomeHero';

import {EventCountdown,EventProgress} from './EventProgress';
import styles from './HomeFront.module.css';

const text=(value:unknown)=>typeof value==='string'?value.trim():'';
/** homepageUpcomingEvents never returns more than this; a full list means the true count is unknown. */
const UPCOMING_CAP=12;

/** Use existing album credits. A venue or launch is not a sponsor endorsement. */
function TourAlbums(){
  const albums=['school-loreto','tibs-campus','tecno-uon'].flatMap(slug=>{
    const album=galleryCollection(slug);
    return album?[album]:[];
  });
  if(!albums.length)return null;
  return <section className={'wrap '+styles.albums} data-section="gallery" aria-labelledby="tour-albums">
    <header className={styles.sectionHead}>
      <h2 id="tour-albums">From the tour</h2>
      <Link className={styles.headLink} href="/gallery">All photos &amp; films <span aria-hidden="true">→</span></Link>
    </header>
    <div className={styles.albumGrid}>{albums.map(({slug,title,category,cover})=>
      <Link key={slug} href={'/gallery/'+slug}>
        <span className={styles.albumPhoto}>
          <FallbackImage src={cover.display} original={cover.src} srcSet={cover.srcSet||undefined}
            sizes="(max-width: 700px) 84vw, (max-width: 1400px) 31vw, 440px"
            alt="" width={cover.width} height={cover.height} loading="lazy" decoding="async"
            style={{objectPosition:cover.objectPosition}}/>
        </span>
        <span className={styles.albumType}>{category}</span>
        <h3>{title} <span aria-hidden="true">↗</span></h3>
      </Link>
    )}</div>
  </section>;
}

/** School tour stops recorded as played in the repository timeline (ui/data/tour-timeline.json). */
export function completedTourStops(){
  return (tourTimeline.entries as {status?:string}[]).filter(entry=>entry.status==='completed').length;
}

type HeroFacts={chips:HomeHeroChip[];proof:HomeHeroProof[];queries:string[]};
/**
 * Chips, proof figures and search suggestions, all derived from records the
 * page has already read. A count appears only when it is known to be complete
 * (a current read and a list below the helper's cap); otherwise it is omitted.
 */
export function homeHeroFacts(events:OwnedEvent[],now:number,current:boolean):HeroFacts{
  const upcoming=current?homepageUpcomingEvents(events,now,UPCOMING_CAP):[];
  const known=current&&upcoming.length<UPCOMING_CAP;
  const count=(rows:OwnedEvent[])=>known&&rows.length>0?rows.length:undefined;
  const chips:HomeHeroChip[]=[{href:'/events',label:'All events',count:count(upcoming)}];
  if(current){
    const ticketed=upcoming.filter(event=>event.kind==='ticketed'),school=upcoming.filter(event=>event.kind==='school');
    if(ticketed.length)chips.push({href:'/events?kind=ticketed',label:'Ticketed shows',count:count(ticketed)});
    if(school.length)chips.push({href:'/events?kind=school',label:'School tour',count:count(school)});
    const categories=new Map<string,{name:string;rows:OwnedEvent[]}>();
    for(const event of upcoming){
      const category=event.category as {id?:unknown;name?:unknown}|null|undefined;
      const id=text(category?.id),name=text(category?.name);
      if(!/^[a-z0-9][a-z0-9-]{0,59}$/.test(id)||!name)continue;
      const entry=categories.get(id)||{name,rows:[]};entry.rows.push(event);categories.set(id,entry);
    }
    for(const [id,entry] of categories)chips.push({href:'/events?eventCategory='+encodeURIComponent(id),label:entry.name,count:count(entry.rows)});
  }
  chips.push({href:'/events?period=past',label:'Past events'},{href:'/gallery',label:'Gallery'},{href:'/experiences/schools',label:'School programmes'});
  const proof:HomeHeroProof[]=[];
  if(known&&upcoming.length)proof.push({value:upcoming.length,label:upcoming.length===1?'Upcoming event':'Upcoming events'});
  const stops=completedTourStops();
  if(stops)proof.push({value:stops,label:stops===1?'School tour stop played':'School tour stops played'});
  const queries=upcoming.map(event=>text(event.name)).filter(name=>name&&name.length<=32).slice(0,2);
  return {chips,proof,queries};
}

const place=(event:OwnedEvent)=>[text(event.venue),text(event.city)].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join(', ');

function minPrice(event:OwnedEvent){
  const prices=(Array.isArray(event.tiers)?event.tiers:[]).filter((tier:unknown):tier is Record<string,unknown>=>!!tier&&typeof tier==='object')
    .filter(tier=>tier.sellable===true&&typeof tier.price==='number'&&Number.isFinite(tier.price)&&tier.price>=0).map(tier=>tier.price as number);
  return prices.length?Math.min(...prices):null;
}

function RailCard({event,now,current,upcoming}:{event:OwnedEvent;now:number;current:boolean;upcoming:boolean}){
  const view=ownedEventPresentation(event,now),image=safePoster(event.image),name=text(event.name),where=place(event);
  const price=current&&view.sellable?minPrice(event):null;
  const status=!current?'Check latest availability':price!==null?(price===0?'Free tickets':'from KES '+price.toLocaleString('en-KE')):view.label;
  return <article className={styles.railCard}>
    <Link href={view.recapHref||view.href} className={styles.railLink}>
      <span className={styles.railPoster}>
        {image?<FallbackImage src={cfImage(image,480)} srcSet={cfSrcSet(image)} sizes="(max-width:639px) 70vw, (max-width:1023px) 40vw, 280px" original={image}
          fallback={<span className={styles.brandTile} aria-hidden="true"><span>Urban Gang Tour</span></span>} alt={'Event image: '+name} width={600} height={800} loading="lazy" decoding="async"/>
          :<span className={styles.brandTile} aria-hidden="true"><img src="/assets/ugt-logo.png" alt="" width={72} height={54}/><span>Urban Gang Tour</span></span>}
      </span>
      <span className={styles.railBody}>
        <span className={styles.railDate}>{view.dateTime?<time dateTime={view.dateTime}>{view.dateLabel}</time>:view.dateLabel}</span>
        {upcoming&&event.kind!=='partner'&&<EventCountdown dateTime={view.dateTime} now={now}/>}
        <strong className={styles.railName} lang="en-KE">{name}</strong>
        {where&&<span className={styles.railMeta} lang="en-KE">{where}</span>}
        <span className={styles.railStatus}>{status}</span>
      </span>
    </Link>
    {upcoming&&current&&<EventProgress event={event}/>}
  </article>;
}

/** Next events by date, each with a countdown under 7 days and an honest sales bar; recent events when nothing is scheduled. */
export function HomeUpcoming({rail,now,current,facts}:{rail:HomeEventRail;now:number;current:boolean;facts?:HeroFacts}){
  const upcoming=rail.mode!=='recent',title=upcoming?'Upcoming events':'Recent events';
  return <section className={`wrap ${styles.rail} ${facts?styles.premiumRail:""}`} data-section={rail.events.length?"upcoming":"discovery"} data-rail-mode={rail.mode} aria-labelledby={rail.events.length?"home-upcoming":facts?"home-discovery":undefined}>
    {facts&&<div className={styles.premiumDiscoveryIntro}>
      <p className={styles.eyebrow}>Discover</p>
      <h2 id="home-discovery">Find your next <span>live experience</span></h2>
      <HomeDiscoveryFilters chips={facts.chips} queries={facts.queries}/>
    </div>}
    {rail.events.length>0&&<header className={styles.sectionHead}>
      <div><p className={styles.eyebrow}>{upcoming?'Next on the calendar':'From the tour'}</p><h2 id="home-upcoming">{title}</h2></div>
      <Link className={styles.headLink} href="/events">All events <span aria-hidden="true">→</span></Link>
    </header>}
    {rail.events.length?<ul className={styles.railTrack} data-count={rail.events.length} aria-label={title}>
      {rail.events.map(event=><li key={text(event.id)||text(event.slug)} className={styles.railItem} data-home-rail-event={text(event.slug)}>
        <RailCard event={event} now={now} current={current} upcoming={upcoming}/>
      </li>)}
    </ul>:<div className={styles.empty} data-home-events-empty>
      <p>{current?'No public events are listed right now.':'Event updates are temporarily unavailable.'}</p>
      <Link className={styles.secondaryAction} href="/events">Explore events</Link>
      <Link className={styles.secondaryAction} href="/book">Book the tour</Link>
    </div>}
  </section>;
}

async function HomeMerchSection({products}:{products:Promise<{rows:Awaited<ReturnType<typeof readPublicProducts>>;current:boolean}>}) {
  const {rows,current}=await products;
  return <HomeMerch products={rows} current={current}/>;
}

export default async function HomeFront(_props:{newsMode?:boolean}={}){
  const now=requestTime();
  // The event card needs current dates. Stock can stream independently.
  const isolated=process.env.UGT_FRONT_RENDERER==='true';
  const verified=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE?homeProjection():null;
  const products=(verified?Promise.resolve(verified.products):isolated?frontCatalogue<Awaited<ReturnType<typeof readPublicProducts>>[number]>('products'):readPublicProducts()).then(rows=>({rows,current:true}),()=>({rows:[],current:false}));
  const events=await (verified?Promise.resolve(verified.events):isolated?frontCatalogue<OwnedEvent>('events'):readPublicEvents()).then(rows=>({rows:rows as OwnedEvent[],current:true}),()=>({rows:[] as OwnedEvent[],current:false}));
  const rail=homeEventRail(events.rows,now,6);
  const facts=homeHeroFacts(events.rows,now,events.current);
  return <div className={styles.front} data-home-front data-home-release={verified?process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE:undefined}>
    <HomeHero compact hasUpcoming={rail.mode==='upcoming'} featured={null} now={now} current={events.current}/>
    <div id="home-privacy-slot"/>
    <HomeUpcoming rail={rail} now={now} current={events.current} facts={facts}/>
    <TourAlbums/>
    <OpportunityRoutes/>
    <div data-section="shop">
      <Suspense fallback={<section className={`wrap ${styles.empty}`}><Link className={styles.headLink} href="/shop">Browse the shop</Link></section>}>
        <HomeMerchSection products={products}/>
      </Suspense>
    </div>
    <TourQuestions/>
  </div>;
}
