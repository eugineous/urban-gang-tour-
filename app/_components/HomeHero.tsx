import Link from 'next/link';
import {ownedEventPresentation,type OwnedEvent} from '@/ui/lib/owned-event-presentation';
import {HOME_ARCHIVE_FALLBACK,HOME_PRESENTERS,type HomeHeroEvent} from './HomeFrontData';
import {cfImage,cfSrcSet} from '@/lib/img';
import {FallbackImage} from '@/app/_components/FallbackImage';
import {EventCountdown} from './EventProgress';
import styles from './HomeFront.module.css';

const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const place=(event:OwnedEvent)=>[text(event.venue),text(event.city)].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join(', ');

export type HomeHeroChip={href:string;label:string;count?:number};
export type HomeHeroProof={value:number;label:string};

/** Fallback search suggestions: site sections that always exist. */
export const HOME_SEARCH_FALLBACK=['school tour','Urban News','merch','gallery'] as const;

function BrandTile({label}:{label:string}){
  return <span className={styles.brandTile} aria-hidden="true"><img src="/assets/ugt-logo.png" alt="" width={72} height={54}/><span>{label}</span></span>;
}

function HeadlineEvent({featured,now,current}:{featured:HomeHeroEvent;now:number;current:boolean}){
  const {event,past,image}=featured,view=ownedEventPresentation(event,now),name=text(event.name),where=place(event);
  return <article className={styles.heroEvent} data-home-hero-event={text(event.slug)} data-past={past||undefined}>
    <Link href={view.href} className={styles.heroEventLink}>
      <span className={styles.heroPoster}>{image?<FallbackImage src={cfImage(image,480)} srcSet={cfSrcSet(image)} sizes="(min-width: 1024px) 340px, 120px" original={image} fallback={<BrandTile label="Urban Gang Tour"/>} alt={'Event image: '+name} width={600} height={800} loading="eager" fetchPriority="high" decoding="async"/>:<BrandTile label="Urban Gang Tour"/>}</span>
      <span className={styles.heroEventBody}>
        <span className={styles.heroEventTop}><span className={styles.kicker}>{past?'Most recent event':'Next event'}</span>{!past&&<EventCountdown dateTime={view.dateTime} now={now}/>}</span>
        <strong className={styles.heroEventName}>{name}</strong>
        <span className={styles.heroEventMeta}>{view.dateTime?<time dateTime={view.dateTime}>{view.dateLabel}</time>:view.dateLabel}{where&&<> · {where}</>}</span>
        <span className={styles.heroEventStatus}>{past?'See the event record':current?view.label:'Check latest availability'}</span>
        <span className={styles.heroEventAction}>{past?'View event':view.action} <span aria-hidden="true">→</span></span>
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
    <label className={styles.visuallyHidden} htmlFor="home-search">Search events, artists and news</label>
    <SearchIcon/>
    <input id="home-search" className={styles.searchInput} type="search" name="q" placeholder="Search events, artists and news" autoComplete="off" enterKeyHint="search" maxLength={200}/>
    <span className={styles.searchCycle} aria-hidden="true">{lines.map(line=><span key={line}>Try “{line}”</span>)}</span>
    <button className={styles.searchButton} type="submit">Search</button>
  </form>;
}

/**
 * Release 3 desktop hero (MOOKH text-led, inside a Nixtio white card): the
 * Cabinet Grotesk headline with server-rendered pastel highlighter blobs, a
 * real search form, a scrolling chip row of real links (counts only from real
 * data), the hosts, and on the right the headline event poster with a proof
 * row of figures computed from repository data. Never empty.
 */
export default function HomeHero({featured,now,current,chips=[],proof=[],queries=[]}:{featured:HomeHeroEvent|null;now:number;current:boolean;chips?:HomeHeroChip[];proof?:HomeHeroProof[];queries?:readonly string[]}){
  const shownProof=proof.filter(item=>Number.isSafeInteger(item.value)&&item.value>0);
  return <section className={styles.hero} data-section="hero" data-home-front-hero aria-labelledby="home-front-title">
    <div className={`wrap ${styles.heroGrid}`}>
      <div className={styles.heroPanel}>
        <p className={styles.eyebrow}>Urban Gang Tour <span aria-hidden="true">×</span> Urban News</p>
        <h1 id="home-front-title" className={styles.heroTitle}>
          <span className={styles.highlight} data-highlight="yellow">Live</span> events, <span className={styles.highlight} data-highlight="purple">tickets</span> and entertainment <span className={styles.highlight} data-highlight="green">news</span>.
        </h1>
        <p className={styles.heroSummary}>School, campus and city shows across Kenya, and the stories behind the music, sport, screen and style.</p>
        <HeroSearch queries={queries}/>
        {chips.length>0&&<nav className={styles.chips} aria-label="Browse by type">
          <ul>{chips.map((chip,index)=><li key={chip.href}><Link href={chip.href} className={styles.chip} data-active={index===0||undefined}>
            {chip.label}{typeof chip.count==='number'&&chip.count>0&&<span className={styles.chipCount}><span className={styles.visuallyHidden}>, </span>{chip.count}</span>}
          </Link></li>)}</ul>
        </nav>}
        <div className={styles.heroFoot}>
          <nav className={styles.heroActions} aria-label="Start here">
            <Link className={styles.primaryAction} href="/events">Get tickets <span aria-hidden="true">→</span></Link>
            <Link className={styles.secondaryAction} href="/news">Read the news</Link>
            {/* Trivia is a standalone Worker document, outside the Next router. */}
            <a className={styles.secondaryAction} href="/play">Play TV trivia</a>
            <Link className={styles.secondaryAction} href="/apply">Book Us</Link>
          </nav>
          <ul className={styles.hosts} aria-label="Your hosts">
            {HOME_PRESENTERS.map(host=><li key={host.href}><Link href={host.href} className={styles.host}>
              <FallbackImage src={cfImage(host.image,120)} original={host.image} alt="" width={88} height={88} loading="lazy" decoding="async" style={{objectPosition:host.objectPosition}}/>
              <span><strong lang="en-KE">{host.name}</strong><small>{host.role}</small></span>
            </Link></li>)}
          </ul>
        </div>
      </div>
      <div className={styles.heroAside}>
        {featured?<HeadlineEvent featured={featured} now={now} current={current}/>:<ArchiveCard/>}
        {shownProof.length>0&&<dl className={styles.proof} data-home-proof>
          {shownProof.map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.value.toLocaleString('en-KE')}</dd></div>)}
        </dl>}
      </div>
    </div>
  </section>;
}
