import Link from 'next/link';
import {EventPosterCard} from '@/ui/components/EventPosterCard';
import type {HomeEventRail} from './HomeFrontData';
import styles from './HomeFront.module.css';

const text=(value:unknown)=>typeof value==='string'?value.trim():'';

/** Upcoming events, or the most recent ones when nothing is scheduled. */
export default function HomeEventsRail({rail,now,current}:{rail:HomeEventRail;now:number;current:boolean}){
  const title=rail.mode==='recent'?'Recent events':'Upcoming events';
  return <section className={`wrap ${styles.rail}`} data-section="events" data-rail-mode={rail.mode} aria-labelledby="home-events-rail">
    <header className={styles.sectionHead}>
      <div><p className={styles.eyebrow}>{rail.mode==='recent'?'New dates are announced here first':'Tickets and event details'}</p><h2 id="home-events-rail">{title}</h2></div>
      <Link className={styles.headLink} href="/events">All events <span aria-hidden="true">→</span></Link>
    </header>
    {rail.events.length?<ul className={styles.railTrack} aria-label={title}>
      {rail.events.map(event=><li key={text(event.id)||text(event.slug)} className={styles.railItem} data-home-rail-event={text(event.slug)}>
        <EventPosterCard event={event} now={now} availabilityCurrent={current}/>
      </li>)}
    </ul>:<div className={styles.empty} data-home-events-empty>
      <p>{current?'No public events are listed right now. New dates are announced here first.':'Event updates are temporarily unavailable.'}</p>
      <Link className={styles.secondaryAction} href="/events">Explore events</Link>
      <Link className={styles.secondaryAction} href="/apply">Book Us</Link>
    </div>}
  </section>;
}
