'use client';
import {MessageText} from '@/ui/i18n/MessageText';
import {discoveryMessages} from '@/ui/i18n/catalogues/discovery';
import {useMessages} from '@/ui/i18n/LanguageProvider';

import {useEffect, useRef, useState, type MouseEvent,type FormEvent} from 'react';
import {CalendarBlank, CaretDown, MagnifyingGlass, Rows, SquaresFour, X} from '@phosphor-icons/react';
import Link from './DocumentLink';
import {useUrlFilters} from './useUrlFilters';
import {EventPosterCard} from './EventPosterCard';
import {filterOwnedEvents, ownedEventPresentation, ownedEventSignature, publicEventCategories, publicOwnedEvents, type OwnedEvent} from '../lib/owned-event-presentation';
import styles from './EventDiscovery.module.css';
import {SponsorTile} from '@/app/_components/CampaignDisplays';
import type {AdFill} from '@/lib/shared/ad-placement';

// sponsor: the server-decided Sponsor tile for /events (loadSponsorTile in lib/server/ad-inventory), or none.
type Props = {events:OwnedEvent[]; initialNow?:number; initialCurrent?:boolean; initialFilters?:Record<string,string>; sponsor?:AdFill|null};
export const EVENT_FILTER_DEFAULTS:Record<string,string> = {q:'', period:'upcoming', kind:'all', eventCategory:'all', layout:'grid'};
const EVENT_FILTER_ALLOWED = {period:['upcoming','past','all'], kind:['all','ticketed','partner','school','past'], layout:['grid','list']} as const;
const KIND_LABEL = {ticketed:'events.ticketed', partner:'events.partner', school:'events.school', past:'events.previousClients'} as const;
type Chip = {id:string; label:string; href:string; patch:Record<string,string>; active:boolean};

export function sortEventDirectory(events:OwnedEvent[], now:number) {
  return events.slice().sort((a,b) => {
    const av=ownedEventPresentation(a,now), bv=ownedEventPresentation(b,now);
    if(av.past!==bv.past) return Number(av.past)-Number(bv.past);
    const ad=av.dateTime ? Date.parse(av.dateTime+'T12:00:00+03:00') : null;
    const bd=bv.dateTime ? Date.parse(bv.dateTime+'T12:00:00+03:00') : null;
    if(ad===null || bd===null) return Number(ad===null)-Number(bd===null) || String(a.name).localeCompare(String(b.name));
    return (av.past ? bd-ad : ad-bd) || String(a.name).localeCompare(String(b.name));
  });
}

/**
 * Category chips from the real catalogue: the event kinds that have public
 * events, then the administrator-assigned categories in use. Each chip is a
 * crawlable /events link (?kind= or ?eventCategory=); 'All' is the default.
 */
export function eventCategoryChips(events:OwnedEvent[], now:number, filters:Record<string,string>, label:(key:'events.all'|typeof KIND_LABEL[keyof typeof KIND_LABEL]|'events.selectedCategory')=>string):Chip[] {
  const publicEvents=publicOwnedEvents(events, now), categories=publicEventCategories(events, now);
  const kinds=(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).filter(kind => kind===filters.kind || publicEvents.some(event => event.kind===kind));
  const unknownCategory=filters.eventCategory!=='all' && !categories.some(category => category.id===filters.eventCategory);
  return [
    {id:'all', label:label('events.all'), href:'/events', patch:{kind:'all', eventCategory:'all'}, active:filters.kind==='all' && filters.eventCategory==='all'},
    ...kinds.map(kind => ({id:'kind-'+kind, label:label(KIND_LABEL[kind]), href:'/events?kind='+kind, patch:{kind, eventCategory:'all'}, active:filters.kind===kind && filters.eventCategory==='all'})),
    ...categories.map(category => ({id:'category-'+category.id, label:category.name, href:'/events?eventCategory='+encodeURIComponent(category.id), patch:{kind:'all', eventCategory:category.id}, active:filters.eventCategory===category.id})),
    ...(unknownCategory ? [{id:'category-selected', label:label('events.selectedCategory'), href:'/events?eventCategory='+encodeURIComponent(filters.eventCategory), patch:{kind:'all', eventCategory:filters.eventCategory}, active:true}] : []),
  ];
}

/** Only the public, administrator-published catalogue belongs in this directory. */
export function EventDiscovery({events, initialNow=0, initialCurrent=true, initialFilters, sponsor}:Props) {const t=useMessages(discoveryMessages);
  const [catalogue, setCatalogue] = useState(events);
  const [now, setNow] = useState(initialNow);
  const [refreshState, setRefreshState] = useState<'current'|'stale'>(initialCurrent ? 'current' : 'stale');
  const [notice, setNotice] = useState<''|'events.updated'>('');
  const [pagination, setPagination] = useState({key:'',limit:12});
  const [pastPagination, setPastPagination] = useState({key:'',limit:12});
  const signature = useRef(ownedEventSignature(events));
  const loaded = useRef(false);
  // The server passes the request's filters so its first render matches the URL.
  const [filters, updateFilters, filtersReady] = useUrlFilters(EVENT_FILTER_DEFAULTS, EVENT_FILTER_ALLOWED, {...EVENT_FILTER_DEFAULTS, ...initialFilters});

  useEffect(() => {
    let stopped=false, controller:AbortController|undefined;
    async function refresh() {
      if (document.hidden) return;
      controller?.abort();
      const request=new AbortController();
      controller=request;
      const timeout=setTimeout(() => request.abort(), 10000);
      try {
        const response=await fetch('/api/site-data/events', {signal:request.signal, cache:'no-store'});
        if (!response.ok) throw new Error('events_unavailable');
        const data=await response.json();
        if (data.ok===false || !Array.isArray(data.events)) throw new Error('invalid_events');
        if (stopped || request.signal.aborted) return;
        const next:OwnedEvent[]=data.events.filter((event:unknown):event is OwnedEvent => !!event && typeof event==='object' && !Array.isArray(event));
        const nextSignature=ownedEventSignature(next);
        if (loaded.current && nextSignature!==signature.current) setNotice('events.updated');
        loaded.current=true;
        signature.current=nextSignature;
        setCatalogue(next);
        setRefreshState('current');
        setNow(Date.now());
      } catch {
        if (!stopped && controller===request) setRefreshState('stale');
      } finally {
        clearTimeout(timeout);
      }
    }
    const frame=requestAnimationFrame(() => setNow(Date.now()));
    void refresh();
    const poll=setInterval(() => void refresh(), 30000);
    const clock=setInterval(() => setNow(Date.now()), 60000);
    const onVisible=() => {if (!document.hidden) {setNow(Date.now());void refresh();}};
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped=true;
      controller?.abort();
      cancelAnimationFrame(frame);
      clearInterval(poll);
      clearInterval(clock);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const unavailable=refreshState==='stale' && catalogue.length===0;
  const match=(period:'upcoming'|'past') => sortEventDirectory(filterOwnedEvents(catalogue, {kind:filters.kind, period, q:filters.q, category:filters.eventCategory}, now), now);
  // Upcoming first; past events live in their own collapsed section below and
  // are never mixed into the upcoming grid. Each event is shown exactly once.
  // ?period=past is the archive on its own: past events become the main grid
  // and the collapsed section is not repeated underneath.
  const archiveOnly=filters.period==='past';
  const upcoming=match('upcoming');
  const allPast=match('past');
  const primary=archiveOnly ? allPast : upcoming;
  const past=archiveOnly ? [] : allPast;
  const modified=Boolean(filters.q || filters.kind!=='all' || filters.eventCategory!=='all');
  // Nothing upcoming but past events match (the default view, a chip such as
  // "Previous clients", or a search): open the past section and say so in one
  // line, never "No events match" above events that do match.
  const pastOnly=!unavailable && !archiveOnly && primary.length===0 && past.length>0;
  const showingRecent=pastOnly && filters.period==='upcoming' && !filters.q.trim();
  const pastOpen=filters.period==='all' || primary.length===0;
  const summaryCount=filters.period==='all' || pastOnly ? primary.length+past.length : primary.length;
  const filterKey=[filters.q, filters.period, filters.kind, filters.eventCategory].join('|');
  const limit=pagination.key===filterKey ? pagination.limit : 12;
  const pastLimit=pastPagination.key===filterKey ? pastPagination.limit : 12;
  const shown=primary.slice(0, limit);
  const showEmpty=shown.length===0 && !pastOnly;
  const chips=eventCategoryChips(catalogue, now, filters, key => t(key));
  function reset() {updateFilters({q:'',period:'upcoming',kind:'all',eventCategory:'all'});}
  // Real links for crawlers and no-JS; with handlers attached they filter in place.
  function choose(event:MouseEvent<HTMLAnchorElement>, patch:Record<string,string>) {
    if (!filtersReady || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    updateFilters({...patch, period:'upcoming'});
  }
  const card=(event:OwnedEvent) => <EventPosterCard key={String(event.id)} event={event} now={now} availabilityCurrent={refreshState==='current'} directory={filters.layout==='grid'}/>;
  function archiveGrid(rows:OwnedEvent[]){
    // Groups use only confirmed public dates; undated records stay explicitly undated.
    const groups=new Map<string,OwnedEvent[]>();
    for(const row of rows){
      const year=ownedEventPresentation(row,now).dateTime?.slice(0,4)||'';
      groups.set(year,[...(groups.get(year)||[]),row]);
    }
    return Array.from(groups,([year,group])=><section key={year||'undated'} className={styles.yearGroup} data-event-year={year||'undated'}>
      <header className={styles.yearHeading}><h3>{year||t('events.undated')}</h3><span>{t('events.count',{count:group.length})}</span></header>
      <div className={styles.eventGrid} data-layout={filters.layout}>{group.map(card)}</div>
    </section>);
  }
  const periodHref=(period:string)=> {
    const query=new URLSearchParams(Object.entries({...filters,period}).filter(([key,value])=>value&&value!==EVENT_FILTER_DEFAULTS[key]));
    return '/events'+(query.size?'?'+query.toString():'');
  };
  function choosePeriod(event:MouseEvent<HTMLAnchorElement>, period:string) {
    if(!filtersReady || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); updateFilters({period});
  }
  function submitSearch(event:FormEvent<HTMLFormElement>){
    if(!filtersReady)return; // keep the native GET form available before hydration
    event.preventDefault();
    const q=String(new FormData(event.currentTarget).get('q')||'').slice(0,200);
    updateFilters({q});
  }

  return <div className={styles.experience} data-event-directory="owned" data-filters-ready={filtersReady}>
    <div className={styles.page}>
      <section className={styles.intro} aria-labelledby="events-title">
        <p className={styles.eyebrow}>Urban Gang Tour</p>
        <h1 id="events-title"><MessageText catalogue={discoveryMessages} message="events.title"/></h1>
        <form className={styles.search} action="/events" method="get" role="search" aria-label={t("events.search")} onSubmit={submitSearch}>
          <MagnifyingGlass size={24} weight="regular" aria-hidden="true"/>
          <label className={styles.srOnly} htmlFor="event-search"><MessageText catalogue={discoveryMessages} message="events.search"/></label>
          <input id="event-search" name="q" type="search" value={filters.q} onChange={event => updateFilters({q:event.target.value.slice(0,200)}, true)} placeholder={t("events.search")} autoComplete="off"/>
          {filters.q && <button type="button" disabled={!filtersReady} onClick={() => updateFilters({q:''}, true)} aria-label={t("events.clearSearch")}><X size={20} aria-hidden="true"/></button>}
          {Object.entries(filters).filter(([key,value])=>key!=='q' && value!==EVENT_FILTER_DEFAULTS[key]).map(([key,value])=><input key={key} type="hidden" name={key} value={value}/>)}
          <button className={styles.searchSubmit} type="submit" aria-label={t("events.search")}><MagnifyingGlass size={20} weight="bold" aria-hidden="true"/></button>
        </form>
        <nav className={styles.chips} aria-label={t('events.category')} data-event-categories="">
          <ul>{chips.map(chip => <li key={chip.id}><a href={chip.href} aria-current={chip.active ? 'page' : undefined} data-chip={chip.id} onClick={event => choose(event, chip.patch)}>{chip.label}</a></li>)}</ul>
        </nav>
        <nav className={styles.periods} aria-label={t('events.dates')}>
          <ul>{(['upcoming','past','all'] as const).map(period=><li key={period}><a href={periodHref(period)} aria-current={filters.period===period?'page':undefined} onClick={event=>choosePeriod(event,period)}>{t('events.'+period as 'events.upcoming'|'events.past'|'events.all')}</a></li>)}</ul>
        </nav>
      </section>

      {notice && <div className={styles.notice} role="status"><p>{t(notice)}</p><button type="button" onClick={() => setNotice('')} aria-label={t("events.dismissUpdate")}><X size={18} aria-hidden="true"/></button></div>}
      {refreshState==='stale' && catalogue.length>0 && <p className={styles.updateNote} role="status"><MessageText catalogue={discoveryMessages} message="events.stale"/></p>}

      <section className={styles.directory} aria-labelledby="explore-events-title">
        <div className={styles.sectionHeading}>
          <h2 id="explore-events-title"><MessageText catalogue={discoveryMessages} message={archiveOnly ? 'events.past' : pastOnly || unavailable ? 'events.explore' : 'events.upcoming'}/></h2>
          <div className={styles.layoutControls} role="group" aria-label={t("events.layout")}>
            <Link className={styles.calendarLink} href="/tour-stops" aria-label={t("events.openCalendar")} title={t("events.calendar")}><CalendarBlank size={22} aria-hidden="true"/></Link>
            <button type="button" disabled={!filtersReady} aria-label={t("events.grid")} aria-pressed={filters.layout==='grid'} onClick={() => updateFilters({layout:'grid'})}><SquaresFour size={22} weight="regular" aria-hidden="true"/></button>
            <button type="button" disabled={!filtersReady} aria-label={t("events.list")} aria-pressed={filters.layout==='list'} onClick={() => updateFilters({layout:'list'})}><Rows size={22} weight="regular" aria-hidden="true"/></button>
          </div>
        </div>
        {!unavailable && <div className={styles.resultSummary}><p role="status" aria-live="polite">{showingRecent?t('events.recentInstead'):t(filters.q.trim()?'events.matching':'events.count',{count:summaryCount,query:filters.q.trim()})}</p>{(modified || filters.period!=='upcoming') && <button type="button" disabled={!filtersReady} onClick={reset}><MessageText catalogue={discoveryMessages} message="events.reset"/></button>}</div>}
        {shown.length>0 && (archiveOnly?archiveGrid(shown):<div className={styles.eventGrid} data-layout={filters.layout}>{shown.map(card)}</div>)}
        {showEmpty && <div className={styles.empty}>
          <h3>{t(unavailable?'events.unavailable':modified?'events.noMatch':'events.noUpcoming')}</h3>
          <p>{t(unavailable?'events.retryContact':'events.archiveFilters')}</p>
          <div>{unavailable ? <button type="button" onClick={() => location.reload()}><MessageText catalogue={discoveryMessages} message="news.retry"/></button> : <a href="/events" onClick={event => choose(event, {q:'', kind:'all', eventCategory:'all'})}><MessageText catalogue={discoveryMessages} message="events.seeAll"/></a>}<Link href="/contact-us"><MessageText catalogue={discoveryMessages} message="events.contact"/></Link></div>
        </div>}
        {primary.length>limit && <div className={styles.more}><button type="button" onClick={() => setPagination({key:filterKey,limit:limit+12})}><MessageText catalogue={discoveryMessages} message="events.more"/> <span>{t('events.moreCount',{count:primary.length-limit})}</span></button></div>}
      </section>

      {!filters.q && <SponsorTile sponsor={sponsor} id="events-sponsor-label"/>}

      {past.length>0 && <details className={styles.past} open={pastOpen} data-past-events="" data-recent-fallback={pastOnly||undefined}>
        <summary><span className={styles.pastTitle}><MessageText catalogue={discoveryMessages} message="events.past"/></span><span className={styles.pastCount}>{t('events.count',{count:past.length})}</span><CaretDown className={styles.caret} size={20} aria-hidden="true"/></summary>
        {archiveGrid(past.slice(0, pastLimit))}
        {past.length>pastLimit && <div className={styles.more}><button type="button" onClick={() => setPastPagination({key:filterKey,limit:pastLimit+12})}><MessageText catalogue={discoveryMessages} message="events.more"/> <span>{t('events.moreCount',{count:past.length-pastLimit})}</span></button></div>}
      </details>}

      <aside className={styles.organizer} aria-label={t("events.bring")}><div><h2><MessageText catalogue={discoveryMessages} message="events.listYours"/></h2><p><MessageText catalogue={discoveryMessages} message="events.advertiseSummary"/></p></div><div><Link href="/organizer/signup"><MessageText catalogue={discoveryMessages} message="events.sell"/></Link><Link href="/contact-us?topic=event-listing"><MessageText catalogue={discoveryMessages} message="events.advertise"/></Link></div></aside>
    </div>
  </div>;
}
