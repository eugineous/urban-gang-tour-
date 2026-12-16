import {MobileEventDate} from '@/app/_components/MobileEventDate';
import {MessageText} from '@/ui/i18n/MessageText';
import {discoveryMessages} from '@/ui/i18n/catalogues/discovery';
import {EventDay,DiscoveryRegion} from '@/ui/components/PublicationDate';
import {OriginalContent} from '@/ui/i18n/OriginalContent';
import {SITE} from '@/lib/site';
import {publicPartnerDetails,partnerTicketAction,externalTicketUrl} from '@/lib/partner-events';
import {partnerEventSchema} from '@/lib/partner-event-schema';
import {getBlogPost} from '@/app/_lib/blog';
import {effectiveEventStatus} from '@/lib/server/event-lifecycle';
import {requestTime} from '@/lib/server/request-time';
import {JsonLd} from './JsonLd';
import {EventCalendar} from './EventCalendar';
import styles from './PartnerEvents.module.css';
import {EventArtwork,OriginalEventPoster} from './EventArtwork';

export type PartnerEventRecord={name:string;slug:string;status:string;image:string;description:string;event_date:string|null;event_time:string;venue:string;city:string;previous_start_at?:string|null;partner_details:unknown};
export default async function PartnerEventDetails({event}:{event:PartnerEventRecord}) {
  const partner=publicPartnerDetails(event.partner_details);
  if(!partner)return null;
  const date=event.event_date?.slice(0,10)||null;
  // Server request time determines the official-ticket eligibility gate and
  // presents a published event whose day has passed as completed.
  const now=requestTime();
  const status=effectiveEventStatus(event.status,date,now);
  const completed=status==='completed';
  const schema=partnerEventSchema({...event,status});
  const news=partner.newsSlug?await getBlogPost(partner.newsSlug):null;
  // A dated announcement may identify the seller, but cannot promise sales.
  const reference=status==='announced'&&date&&partner.admission==='external'&&Date.parse(date+'T23:59:59+03:00')>=now
    ? externalTicketUrl(partner.ticketUrl) : null;
  const external=reference||partnerTicketAction(partner,status,date,now);
  const pending=partner.admission==='unconfirmed'&&date&&['announced','published'].includes(status);
  const venue=[event.venue,event.city].filter((part,i,all)=>part&&all.indexOf(part)===i).join(', ');
  const postponed=status==='postponed';
  const start=schema&&'startDate' in schema&&String(schema.startDate).includes('T')?String(schema.startDate):null;
  const labels={completed:'status.pastCollaboration',ongoing:'status.ongoing',postponed:'status.postponedDate',rescheduled:'status.rescheduled',sales_paused:'status.sales_paused',sold_out:'status.sold_out',announced:'status.announced'} as const;
  const admission={free:'admission.free',invitation:'admission.invitation',unconfirmed:'card.entry',external:'admission.external'} as const;
  return <div className="event-detail-page wrap"><MobileEventDate date={event.status==='postponed'?null:event.event_date}/>
    {schema&&<JsonLd data={schema}/>}
    <DiscoveryRegion as="nav" className="detail-breadcrumbs" message="breadcrumb"><a href="/events"><MessageText catalogue={discoveryMessages} message="events"/></a><span aria-hidden="true">/</span><span aria-current="page" lang="en-KE">{event.name}</span></DiscoveryRegion>
    <section className="event-detail-hero">
      <div>
        <p className="eyebrow"><MessageText catalogue={discoveryMessages} message={labels[status as keyof typeof labels]||'status.partner'}/></p>
        <h1 lang="en-KE">{event.name}</h1>
        <div className={styles.facts} style={{order:1}}>
          <p><strong><EventDay day={date} postponed={postponed} long/></strong>
            {!completed&&!postponed&&<> · {event.event_time?<span lang="en-KE">{event.event_time}</span>:<MessageText catalogue={discoveryMessages} message="details.timePending"/>}</>}
          </p>
          <p>{event.venue?<span lang="en-KE">{venue}</span>:<><MessageText catalogue={discoveryMessages} message="card.venue"/>{event.city&&<> · <span lang="en-KE">{event.city}</span></>}</>}</p>
          {partner.organizer&&<p><MessageText catalogue={discoveryMessages} message="details.organizer"/> · <span lang="en-KE">{partner.organizer}</span></p>}
          {!completed&&<>
            <p><strong><MessageText catalogue={discoveryMessages} message={pending?'status.entryPending':admission[partner.admission]}/></strong></p>
            <p><MessageText catalogue={discoveryMessages} message={partner.admission==='external'?'details.collaboratorExternal':'details.collaborator'}/></p>
            <p><MessageText catalogue={discoveryMessages} message="details.eligibility"/></p>
            {external?<a className="button" href={external} target="_blank" rel="noopener noreferrer"><MessageText catalogue={discoveryMessages} message="details.seller"/> · {new URL(external).hostname}</a>
              :partner.admission==='external'&&<p><MessageText catalogue={discoveryMessages} message={['sales_paused','sold_out','postponed'].includes(status)?'details.entryUpdates':'details.noTicketInfo'}/></p>}
          </>}
        </div>
      </div>
      {event.image?<OriginalEventPoster name={event.name} image={event.image} caption={partner.posterCaption}/>:<div style={{order:2}}><EventArtwork name={event.name}/></div>}
    </section>
    <section className="event-detail-grid">
      <div>
        <h2><MessageText catalogue={discoveryMessages} message={completed?'details.involvement':'details.title'}/></h2>
        {event.description&&<OriginalContent disclose><p>{event.description}</p></OriginalContent>}
        {partner.role&&<p lang="en-KE">{partner.role}</p>}
        {partner.institutions.length>0&&<p className={styles.institutions} lang="en-KE">{partner.institutions.join(' · ')}</p>}
        <div className="modern-actions">
          {news&&<a href={'/news/'+news.slug}><MessageText catalogue={discoveryMessages} message="details.readStory"/></a>}
          {!completed&&!postponed&&date&&<EventCalendar name={event.name} date={date} start={start} venue={venue} url={SITE.domain+'/events/'+event.slug}/>}
        </div>
      </div>
      <aside className="modern-card">
        <h2><MessageText catalogue={discoveryMessages} message={completed?'details.archive':'planEvent'}/></h2>
        {completed&&<p><MessageText catalogue={discoveryMessages} message="details.ended"/></p>}
        <div className="modern-actions"><a href="/portfolio"><MessageText catalogue={discoveryMessages} message="details.portfolio"/></a><a href="/book"><MessageText catalogue={discoveryMessages} message="details.bring"/></a></div>
      </aside>
    </section>
    {partner.posters.length>0&&<section className={styles.posters} aria-labelledby="original-posters-title"><h2 id="original-posters-title"><MessageText catalogue={discoveryMessages} message="details.posters"/></h2><div>{partner.posters.map(p=><figure key={p.url}><a href={p.url} target="_blank" rel="noopener noreferrer"><img lang="en-KE" src={p.url} alt={p.caption} loading="lazy"/></a><figcaption lang="en-KE">{p.caption}</figcaption></figure>)}</div></section>}
  </div>;
}
