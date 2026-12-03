import Link from 'next/link';
import {ownedEventPresentation,type OwnedEvent} from '@/ui/lib/owned-event-presentation';
import {HOME_ARCHIVE_FALLBACK,HOME_PRESENTERS,safePoster,type HomeHeroEvent} from './HomeFrontData';
import {cfImage,cfSrcSet} from '@/lib/img';
import {FallbackImage} from '@/app/gallery/FallbackImage';
import styles from './HomeFront.module.css';

const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const place=(event:OwnedEvent)=>[text(event.venue),text(event.city)].filter(Boolean).filter((value,index,all)=>all.indexOf(value)===index).join(', ');

function BrandTile({label}:{label:string}){
  return <span className={styles.brandTile} aria-hidden="true"><img src="/assets/ugt-logo.png" alt="" width={72} height={54}/><span>{label}</span></span>;
}

function HeadlineEvent({featured,now,current}:{featured:HomeHeroEvent;now:number;current:boolean}){
  const {event,past,image}=featured,view=ownedEventPresentation(event,now),name=text(event.name),where=place(event);
  return <article className={styles.heroEvent} data-home-hero-event={text(event.slug)} data-past={past||undefined}>
    <Link href={view.href} className={styles.heroEventLink}>
      <span className={styles.heroPoster}>{image?<FallbackImage src={cfImage(image,480)} srcSet={cfSrcSet(image)} sizes="(min-width: 1024px) 480px, 160px" original={image} fallback={<BrandTile label="Urban Gang Tour"/>} alt={'Event image: '+name} width={600} height={800} loading="eager" fetchPriority="high" decoding="async"/>:<BrandTile label="Urban Gang Tour"/>}</span>
      <span className={styles.heroEventBody}>
        <span className={styles.kicker}>{past?'Most recent event':'Next event'}</span>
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

/**
 * News-station front: the two hosts, the headline event (next, else most
 * recent, else an archive night) and up to three recent events. It is never
 * empty, including when the event database cannot be read.
 */
export default function HomeHero({featured,recent,now,current}:{featured:HomeHeroEvent|null;recent:OwnedEvent[];now:number;current:boolean}){
  return <section className={styles.hero} data-section="hero" data-home-front-hero aria-labelledby="home-front-title">
    <div className={`wrap ${styles.heroGrid}`}>
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>Urban Gang Tour <span aria-hidden="true">×</span> Urban News</p>
        <h1 id="home-front-title">Live events, tickets and <span className={styles.highlight}>entertainment news</span>.</h1>
        <p className={styles.heroSummary}>School, campus and city shows across Kenya, and the stories behind the music, sport, screen and style — hosted by Eugine Micah and Lucy Ogunde.</p>
        <nav className={styles.heroActions} aria-label="Start here">
          <Link className={styles.primaryAction} href="/events">Get tickets <span aria-hidden="true">→</span></Link>
          <Link className={styles.secondaryAction} href="/news">Read the news</Link>
          <Link className={styles.secondaryAction} href="/apply">Book Us</Link>
        </nav>
        <ul className={styles.hosts} aria-label="Your hosts">
          {HOME_PRESENTERS.map(host=><li key={host.href}><Link href={host.href} className={styles.host}>
            <FallbackImage src={cfImage(host.image,120)} original={host.image} alt="" width={88} height={88} loading="lazy" decoding="async" style={{objectPosition:host.objectPosition}}/>
            <span><strong lang="en-KE">{host.name}</strong><small>{host.role}</small></span>
          </Link></li>)}
        </ul>
      </div>
      <div className={styles.heroAside}>
        {featured?<HeadlineEvent featured={featured} now={now} current={current}/>:<ArchiveCard/>}
        {recent.length>0&&<div className={styles.recent}>
          <h2 className={styles.recentTitle}>Recent events</h2>
          <ul>{recent.map(event=>{const view=ownedEventPresentation(event,now),image=safePoster(event.image);return <li key={text(event.slug)}>
            <Link href={view.href} className={styles.recentLink} data-home-recent-event={text(event.slug)}>
              <span className={styles.recentThumb}>{image?<FallbackImage src={cfImage(image,96)} original={image} fallback={<BrandTile label="UGT"/>} alt="" width={64} height={64} loading="lazy" decoding="async"/>:<BrandTile label="UGT"/>}</span>
              <span><strong>{text(event.name)}</strong>{view.dateTime?<time dateTime={view.dateTime}>{view.dateLabel}</time>:<span>{view.dateLabel}</span>}</span>
            </Link>
          </li>})}</ul>
        </div>}
      </div>
    </div>
  </section>;
}
