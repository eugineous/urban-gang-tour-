import {beforeEach,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
const state=vi.hoisted(()=>({q:vi.fn(),truth:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:state.q,hasDb:()=>true}));
vi.mock('@/lib/server/catalog',()=>({formatEventDate:(d:string)=>d}));
vi.mock('@/lib/server/event-truth',()=>({resolveEventTruth:state.truth}));
vi.mock('@/app/_lib/blog',()=>({getBlogPost:async()=>null}));
vi.mock('next/navigation',()=>({notFound:()=>{throw new Error('404')},permanentRedirect:(url:string)=>{throw new Error('redirect '+url)},usePathname:()=>'/events',useRouter:()=>({push(){},replace(){},prefetch(){}}),useSearchParams:()=>new URLSearchParams()}));
import EventPage,{generateMetadata} from '@/app/events/[slug]/page';
import PartnerEventDetails from '@/app/_components/PartnerEventDetails';
import {EMPTY_PARTNER} from '@/lib/partner-events';
import {effectiveEventStatus,eventDatePassed} from '@/lib/server/event-lifecycle';
import {ownedEventPresentation} from '@/ui/lib/owned-event-presentation';
import {createElement} from 'react';
import {EventDiscovery} from '@/ui/components/EventDiscovery';

const now=Date.parse('2026-12-02T09:00:00+03:00');
const ticketed={id:'tabasamu',slug:'tabasamu-kids-festival-2026',kind:'ticketed',partner_details:null,name:'Tabasamu Kids Festival',event_date:'2026-11-28',event_time:'10:00 AM',venue:'Uhuru Gardens',city:'Nairobi',accent:'',image:'',description:'',tiers:[{name:'Child',price:500}],status:'published',previous_start_at:null};
const params={params:Promise.resolve({slug:ticketed.slug})};
beforeEach(()=>{vi.clearAllMocks();vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);state.truth.mockResolvedValue({isSellable:true,onlineCheckoutAvailable:true,isSoldOut:false,minPrice:500,tiers:[{name:'Child',price:500,sellable:true}]})});

it('derives a completed status from a passed Nairobi date, matching the directory rule',()=>{
 expect(eventDatePassed('2026-12-01',now)).toBe(true);
 expect(eventDatePassed('2026-12-02',now)).toBe(false);
 expect(eventDatePassed('',now)).toBe(false);expect(eventDatePassed(null,now)).toBe(false);
 expect(effectiveEventStatus('published','2026-11-28',now)).toBe('completed');
 expect(effectiveEventStatus('sold_out','2026-11-28',now)).toBe('completed');
 for(const status of ['postponed','ongoing','cancelled'])expect(effectiveEventStatus(status,'2026-11-28',now)).toBe(status);
 expect(effectiveEventStatus('published','2026-12-05',now)).toBe('published');
 expect(ownedEventPresentation({kind:'ticketed',status:'published',eventDate:'2026-11-28',name:'x'},now).past).toBe(true);
});

it('presents a passed published ticketed event as ended: no visit plan, calendar, tickets or scheduled Event schema',async()=>{
 state.q.mockResolvedValue([ticketed]);
 const html=renderToStaticMarkup(await EventPage(params));
 expect(html).toContain('This event has already happened');
 expect(html).toContain('This event has ended. Ticket sales are closed.');
 expect(html).not.toContain('Plan your visit');
 expect(html).not.toContain('Ticket options have not been published yet');
 expect(html).not.toContain('Tickets not on sale');
 expect(html).not.toContain('Get tickets');
 expect(html).not.toContain('/events?event=');
 expect(html).not.toContain('EventScheduled');
 expect(html).not.toContain('.ics');
});

it('keeps an upcoming event on sale with its Event schema',async()=>{
 state.q.mockResolvedValue([{...ticketed,event_date:'2026-12-20'}]);
 const html=renderToStaticMarkup(await EventPage(params));
 expect(html).toContain('Get tickets');expect(html).toContain('EventScheduled');expect(html).toContain('Plan your visit');
});

it('gives a missing event the not-found metadata instead of the home-page title',async()=>{
 state.q.mockResolvedValue([]);
 await expect(generateMetadata({params:Promise.resolve({slug:'no-such-event'})})).rejects.toThrow('404');
});

it('archives a passed published partner event: archive schema, no calendar or seller link',async()=>{
 const partner={...EMPTY_PARTNER,organizer:'University of Nairobi',admission:'external' as const,ticketUrl:'https://official.example/event',institutions:['University of Nairobi']};
 const row={name:'UoN Cultural Day',slug:'uon-cultural-day',status:'published',image:'',description:'Culture',event_date:'2026-11-20',event_time:'9:00 AM',venue:'Main campus',city:'Nairobi',partner_details:partner};
 const html=renderToStaticMarkup(await PartnerEventDetails({event:row}));
 expect(html).toContain('CreativeWork');expect(html).not.toContain('EventScheduled');
 expect(html).not.toContain('https://official.example/event');
 expect(html).toContain('Past collaboration');
});

it('server-renders the requested archive period instead of an empty upcoming list (#39)',{timeout:60000},async()=>{
 const past={id:'past-1',slug:'past-show',kind:'ticketed',status:'completed',eventDate:'2026-10-01',name:'Archived Campus Show',venue:'Hall',city:'Nairobi'};
 const all=renderToStaticMarkup(createElement(EventDiscovery,{events:[past],initialNow:now,initialFilters:{period:'all'}}));
 expect(all).toContain('Archived Campus Show');expect(all).not.toContain('No upcoming events');
 const invalid=renderToStaticMarkup(createElement(EventDiscovery,{events:[past],initialNow:now,initialFilters:{period:'bogus'}}));
 // An invalid period is rejected and the default view applies; with nothing
 // upcoming, the default view now shows recent events under a clear note.
 expect(invalid).toContain('No upcoming events yet. Here are our recent events.');
});
