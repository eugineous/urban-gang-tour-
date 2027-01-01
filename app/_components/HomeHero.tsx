import s from './Studio.module.css';
import NextLink from 'next/link';
import DocumentLink from '@/ui/components/DocumentLink';
const Link=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE?DocumentLink:NextLink;
import {ownedEventPresentation,type OwnedEvent} from '@/ui/lib/owned-event-presentation';
import {HOME_ARCHIVE_FALLBACK,HOME_PRESENTERS,type HomeHeroEvent} from './HomeFrontData';
import {cfImage,cfSrcSet} from '@/lib/img';
import {FallbackImage} from '@/app/_components/FallbackImage';
import CampusMoment from './CampusMoment';
import {EventCountdown} from './EventProgress';
import styles from './HomeFront.module.css';

const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const place=(event:OwnedEvent)=>[text(event.venue),text(event.city)].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join(', ');

export type HomeHeroChip={href:string;label:string;count?:number};
export type HomeHeroProof={value:number;label:string};

/** Fallback search suggestions: site sections that always exist. */
export const HOME_SEARCH_FALLBACK=['school tour','campus shows','merch','gallery'] as const;

function BrandTile({label}:{label:string}){
  return <span className={styles.brandTile} aria-hidden="true"><img src="/assets/ugt-logo.png" alt="" width={72} height={54}/><span>{label}</span></span>;
}

function HeadlineEvent({featured,now,current}:{featured:HomeHeroEvent;now:number;current:boolean}){
  const {event,past,image}=featured,view=ownedEventPresentation(event,now),name=text(event.name),where=place(event);
  return <article className={styles.heroEvent} data-home-hero-event={text(event.slug)} data-past={past||undefined}>
    <Link href={view.recapHref||view.href} className={styles.heroEventLink} data-text-only={!image||undefined}>
      {image&&<span className={styles.heroPoster}><FallbackImage src={cfImage(image,480)} srcSet={cfSrcSet(image)} sizes="(min-width: 1024px) 340px, 120px" original={image} fallback={<BrandTile label="Urban Gang Tour"/>} alt={'Event image: '+name} width={600} height={800} loading="eager" fetchPriority="high" decoding="async"/></span>}
      <span className={styles.heroEventBody}>
        <span className={styles.heroEventTop}><span className={styles.kicker}>{past?'Most recent event':'Next event'}</span>{!past&&event.kind!=='partner'&&<EventCountdown dateTime={view.dateTime} now={now}/>}</span>
        <strong className={styles.heroEventName}>{name}</strong>
        <span className={styles.heroEventMeta}>{view.dateTime?<time dateTime={view.dateTime}>{view.dateLabel}</time>:view.dateLabel}{where&&<> · {where}</>}</span>
        <span className={styles.heroEventStatus}>{past?'From the archive':current?view.label:'Check latest availability'}</span>
        <span className={styles.heroEventAction}>{view.recapHref?'Watch recap':past?'View event':view.action} <span aria-hidden="true">→</span></span>
      </span>
    </Link>
  </article>;
}

function ArchiveCard(){
  return <article className={styles.heroEvent} data-home-hero-archive>
    <Link href={HOME_ARCHIVE_FALLBACK.href} className={styles.heroEventLink}>
      <span className={styles.heroPoster}><img src={HOME_ARCHIVE_FALLBACK.image} alt={HOME_ARCHIVE_FALLBACK.title} width={600} height={800} loading="eager" decoding="async"/></span>
      <span className={styles.heroEventBody}>
        <span className={styles.kicker}>From our events</span>
        <strong className={styles.heroEventName}>{HOME_ARCHIVE_FALLBACK.title}</strong>
        <span className={styles.heroEventMeta}>{HOME_ARCHIVE_FALLBACK.summary}</span>
        <span className={styles.heroEventAction}>See the photos <span aria-hidden="true">→</span></span>
      </span>
    </Link>
  </article>;
}

function SearchIcon(){
  return <svg className={styles.searchIcon} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2"/><path d="m20 20-3.5-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>;
}

/**
 * A real GET form to /search. The cycling suggestion is a CSS-only overlay
 * (four stacked lines, 3s each); under reduced motion it shows the first
 * suggestion only. The input keeps a real placeholder for assistive tech and
 * for browsers without the stylesheet.
 */
function HeroSearch({queries}:{queries:readonly string[]}){
  const lines=[...queries,...HOME_SEARCH_FALLBACK].filter((value,index,all)=>value&&all.indexOf(value)===index).slice(0,4);
  return <form className={styles.search} action="/search" method="get" role="search" aria-label="Search the site">
    <label className={styles.visuallyHidden} htmlFor="home-search">Search events, schools and merchandise</label>
    <SearchIcon/>
    <input id="home-search" className={styles.searchInput} type="search" name="q" placeholder="Search events, schools and merchandise" autoComplete="off" enterKeyHint="search" maxLength={200}/>
    <span className={styles.searchCycle} aria-hidden="true">{lines.map(line=><span key={line}>Try “{line}”</span>)}</span>
    <button className={styles.searchButton} type="submit">Search</button>
  </form>;
}

function EditorialArrow(){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 19 19 5M5 5h14v14"/></svg>}
function EditorialSpark(){return <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19"/></svg>}
export default function HomeHero({compact,hasUpcoming=false,featured,now,current,chips=[],proof=[],queries=[]}:{compact?:boolean;hasUpcoming?:boolean;featured:HomeHeroEvent|null;now:number;current:boolean;chips?:HomeHeroChip[];proof?:HomeHeroProof[];queries?:readonly string[]}){
  const shownProof=proof.filter(item=>Number.isSafeInteger(item.value)&&item.value>0);
  // The public entrance is a poster-led experience. Owned presenter photographs
  // are displayed as supplied: no filters, face edits, masking or aspect distortion.
  if(compact)return <section className={styles.editorialHero} data-section="hero" data-home-front-hero data-tour-stage aria-labelledby="home-front-title">
    <div className={styles.editorialTop}>
      <div className={styles.editorialCopy}>
        <p className={styles.editorialKicker}><span aria-hidden="true"><EditorialSpark/></span> URBAN GANG TOUR / KENYA</p>
        <h1 id="home-front-title" className={styles.editorialTitle}>Live shows <span>across Kenya</span></h1>
        <p className={styles.editorialSummary}>Student talent shows. Campus concerts. Brand launches. Real stages, real energy.</p>
        <nav className={styles.editorialActions} aria-label="Start here">
          <Link href="/events">Explore events <span aria-hidden="true"><EditorialArrow/></span></Link>
          <Link href="/book">Book the tour <span aria-hidden="true"><EditorialArrow/></span></Link>
        </nav>
        <nav className={styles.editorialQuick} aria-label="More to explore">
          <Link href="/gallery">Gallery <span aria-hidden="true"><EditorialArrow/></span></Link>
          <Link href="/shop">Shop <span aria-hidden="true"><EditorialArrow/></span></Link>
        </nav>
      </div>
      <div className={styles.editorialHosts} aria-label="Meet the hosts">
        <p className={styles.hostHeader}>ON STAGE <span aria-hidden="true">/ 01</span></p>
        <div className={styles.hostPortraits}>{HOME_PRESENTERS.map((host,index)=><figure key={host.name} data-host={index}>
          <img src={host.image} alt={host.name} width={host.width} height={host.height} decoding="async" />
          <figcaption><span>HOST / 0{index+1}</span><strong>{host.name}</strong></figcaption>
        </figure>)}</div>
        <span className={styles.hostStamp} aria-hidden="true">UGT <b><EditorialArrow/></b></span>
      </div>
    </div>
    <div className={styles.editorialFoot}>
      <div className={styles.editorialTape} aria-hidden="true"><span>HIGH SCHOOL</span><b><EditorialSpark/></b><span>CAMPUS</span><b><EditorialSpark/></b><span>LIVE CULTURE</span></div>
      <div className={styles.editorialShowreel}>
        <div className={`${s.stage} ${styles.editorialFilm}`}><CampusMoment/><div className={styles.filmLabel}><span>FROM THE TOUR</span><strong>See it in action.</strong></div></div>
        <div className={styles.filmAside}><p>01 / THE EXPERIENCE</p><strong>The stage is yours.</strong><Link href="/experiences">Discover our experiences <span aria-hidden="true"><EditorialArrow/></span></Link><Link href={hasUpcoming?'/events':'/gallery'}>{hasUpcoming?'See upcoming events':'Browse the gallery'} <span aria-hidden="true"><EditorialArrow/></span></Link></div>
      </div>
    </div>
  </section>;
  return <section data-section="hero" data-home-front-hero aria-labelledby="home-front-title">
    <div className={s.stage} data-tour-stage>
      <CampusMoment/>
      <div className={s.intro}>
        <div className={s.lockup}>
          <h1 id="home-front-title">Live shows across Kenya</h1>
        </div>
        <p>Urban Gang Tour brings student talent shows, campus concerts and brand launches to the stage.</p>
        <nav aria-label="Start here">
          <Link href={hasUpcoming?'/events':'/gallery'}>
            {hasUpcoming?'See upcoming events':'Browse the gallery'} <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14"/></svg>
          </Link>
          {compact&&<Link href="/book">Book the tour</Link>}
        </nav>
      </div>
    </div>
    {!compact&&<div className={`wrap ${styles.heroGrid} ${s.below}`}>
      <nav className={s.directory} aria-label="Explore Urban Gang Tour">
        {HOME_PRESENTERS.map(host=><Link href={host.href} key={host.href}>
          <FallbackImage src={cfImage(host.image,120)} original={host.image} alt="" width={88} height={88} loading="lazy" decoding="async" style={{objectPosition:host.objectPosition}}/>
          {host.name}
        </Link>)}
        <Link href="/apply">Book us</Link><Link href="/gallery?type=videos">Highlights</Link>
        <a href="/play">TV trivia</a><Link href="/my-tickets">My tickets</Link>
      </nav>
      <div className={styles.featuredRow}>
        {featured?<HeadlineEvent featured={featured} now={now} current={current}/>:<ArchiveCard/>}
        {shownProof.length>0&&<dl className={styles.proof} data-home-proof>
          {shownProof.map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.value.toLocaleString('en-KE')}</dd></div>)}
        </dl>}
      </div>
      <details className={styles.explore}>
        <summary>Search events, schools and merchandise</summary>
        <HeroSearch queries={queries}/>
        {chips.length>0&&<nav className={styles.chips} aria-label="Browse by type">
          <ul>{chips.map((chip,index)=><li key={chip.href}><Link href={chip.href} className={styles.chip} data-active={index===0||undefined}>
            {chip.label}{typeof chip.count==='number'&&chip.count>0&&<span className={styles.chipCount}><span className={styles.visuallyHidden}>, </span>{chip.count}</span>}
          </Link></li>)}</ul>
        </nav>}
      </details>
    </div>}
  </section>;
}
