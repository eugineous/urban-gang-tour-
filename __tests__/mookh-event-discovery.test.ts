import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {EventDiscovery,sortEventDirectory} from '@/ui/components/EventDiscovery';
import {EventPosterCard,eventCardPrice,eventDateBadge} from '@/ui/components/EventPosterCard';
import {EMPTY_PARTNER} from '@/lib/partner-events';

const now=Date.parse('2026-10-22T12:00:00+03:00');
const event={id:'event',kind:'ticketed',slug:'test-event',name:'A real campus event',status:'published',eventDate:'2026-11-06',image:'/uploads/event.jpg',venue:'Graduation Square',city:'Nairobi',priority:0,sellable:true,tiers:[{name:'Entry',price:750,sellable:true}]};

describe('Mookh-shaped directory preserves Urban Gang event truth',()=>{
  it('keeps native search available before hydration and disables script-only layout controls',()=>{
    const html=renderToStaticMarkup(createElement(EventDiscovery,{events:[event],initialNow:now}));
    expect(html).toContain('data-filters-ready="false"');
    expect(html).toContain('action="/events"');expect(html).toContain('method="get"');
    const input=html.match(/<input[^>]*id="event-search"[^>]*>/)?.[0];
    expect(input).toBeDefined();expect(input).not.toContain('disabled');
    const controls=[...html.matchAll(/<button\b[^>]*>/g)].map(match=>match[0]).filter(button=>/aria-label="(?:Grid|List) view"/.test(button));
    expect(controls).toHaveLength(2);for(const control of controls)expect(control).toContain('disabled');
    expect(html).toContain('href="/events/test-event"');
    expect(html).toContain('href="/tour-stops"');
    const page=readFileSync('app/events/page.tsx','utf8');
    expect(page).not.toContain('RenderedPage');expect(page).toContain('<EventDiscovery');
  });
  it('distinguishes an outage from an empty schedule in the first HTML response',()=>{
    const render=(initialCurrent:boolean)=>renderToStaticMarkup(createElement(EventDiscovery,{events:[],initialCurrent,initialNow:now}));
    const unavailable=render(false);
    expect(unavailable).toContain('Events are temporarily unavailable.');
    expect(unavailable).toContain('Try again');
    expect(unavailable).not.toMatch(/0 events|Showing saved events|No upcoming events/);
    expect(render(true)).toContain('0 events');
  });
  it('shows prices only for actually sellable tiers, not sold-out cheaper tiers',()=>{
    expect(eventCardPrice({...event,tiers:[{price:100,sellable:false},{price:750,sellable:true},{price:1000,sellable:true}]},now)).toBe('from KES 750.00');
    expect(eventCardPrice({...event,tiers:[{price:0,sellable:true}]},now)).toBe('Free tickets');
    expect(eventCardPrice({...event,tiers:[{price:500}]},now)).toBe('View ticket options');
    expect(eventCardPrice({...event,sellable:false},now)).toBe('Details published');
    expect(eventCardPrice(event,now,false)).toBe('Check latest availability');
  });
  it('does not advertise a price or active sales for past, paused or postponed events',()=>{
    expect(eventCardPrice({...event,status:'completed'},now)).toBe('Event completed');
    expect(eventCardPrice({...event,eventDate:'2026-09-01'},now)).toBe('Event archive');
    expect(eventCardPrice({...event,status:'sales_paused'},now)).toBe('Ticket sales paused');
    expect(eventCardPrice({...event,status:'postponed'},now)).toBe('Postponed');
  });
  it('keeps free, external and unknown partner admission distinct, without creating checkout links',()=>{
    for(const [admission,label] of [['free','Free admission'],['external','Tickets via organiser'],['invitation','By invitation'],['unconfirmed','Date announced · entry pending']] as const){
      const partner={...event,kind:'partner',sellable:false,partnerDetails:{...EMPTY_PARTNER,admission}};
      expect(eventCardPrice(partner,now)).toBe(label);
      const html=renderToStaticMarkup(createElement(EventPosterCard,{event:partner,now}));
      expect(html).toContain('href="/events/test-event"');
      expect(html).not.toContain('/checkout');
    }
    expect(eventCardPrice({...event,kind:'partner',partnerDetails:null},now)).toBe('Date announced · entry pending');
  });
  it('uses confirmed Nairobi dates and never puts the old date on postponed artwork',()=>{
    expect(eventDateBadge(event,now)).toEqual({dateTime:'2026-11-06',day:'6',month:'Nov',weekday:'Fri'});
    expect(eventDateBadge({...event,status:'postponed'},now)).toBeNull();
    expect(eventDateBadge({...event,eventDate:'2026-02-30'},now)).toBeNull();
    const html=renderToStaticMarkup(createElement(EventPosterCard,{event:{...event,status:'postponed'},now}));
    expect(html).not.toMatch(/datetime=/i);expect(html).toContain('Date to follow');
  });
  it('sorts upcoming chronologically, past newest first, and unconfirmed dates last',()=>{
    const rows=[{...event,id:'late',eventDate:'2026-12-01'},{...event,id:'early',eventDate:'2026-11-01'},{...event,id:'old',status:'completed',eventDate:'2026-07-01'},{...event,id:'recent',status:'completed',eventDate:'2026-09-01'},{...event,id:'unknown',status:'postponed'}];
    expect(sortEventDirectory(rows,now).map(row=>row.id)).toEqual(['early','late','unknown','recent','old']);
  });
  it('renders the original artwork with meaningful text, canonical links and a safe missing-artwork state',()=>{
    const html=renderToStaticMarkup(createElement(EventPosterCard,{event,now}));
    // Release 3: the poster is requested resized; FallbackImage retries the original on error.
    expect(html).toContain('src="/cdn-cgi/image/width=480,quality=76,format=auto,fit=scale-down/uploads/event.jpg"');expect(html).toContain('Event image: A real campus event');expect(html).toContain('href="/events/test-event"');
    const missing=renderToStaticMarkup(createElement(EventPosterCard,{event:{...event,image:'javascript:alert(1)'},now}));
    expect(missing).not.toContain('<img');expect(missing).toContain('Artwork unavailable');
  });
  it('renders one search-first owned catalogue, correct filters and no independent seller feed',()=>{
    const html=renderToStaticMarkup(createElement(EventDiscovery,{events:[event,{...event,id:'private',status:'draft',name:'Private event'}],initialNow:now}));
    expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);expect(html).toContain('Events &amp; tickets.');
    expect(html).toContain('Search events, schools or venues');expect(html).toContain('aria-label="Grid view"');expect(html).toContain('aria-label="List view"');
    expect(html).toContain('href="/tour-stops"');expect(html).toContain('aria-label="Open event calendar"');
    for(const text of ['Upcoming','All events','Ticketed events'])expect(html).toContain(text);
    expect(html).toContain('href="/events/test-event"');expect(html).not.toContain('Private event');
    // Chips only offer kinds the catalogue really has, as crawlable links.
    expect(html).not.toContain('href="/events?kind=partner"');
    const mixed=renderToStaticMarkup(createElement(EventDiscovery,{events:[event,{...event,id:'p',slug:'p',kind:'partner',name:'Partner gig'},{...event,id:'s',slug:'s',kind:'school',name:'School stop',status:'completed'}],initialNow:now}));
    for(const text of ['Partner events','School tour','Past events'])expect(mixed).toContain(text);
    for(const href of ['/events','/events?kind=ticketed','/events?kind=partner','/events?kind=school'])expect(mixed).toContain(`href="${href}"`);
    expect(html).not.toContain('Kenya picks');expect(html).not.toContain('Ticket sellers &amp; event guides');expect(html).not.toContain('workers.dev');
  });
  it('shows every event once: upcoming in the grid, past only in the collapsed Past events section',()=>{
    const html=renderToStaticMarkup(createElement(EventDiscovery,{events:[{...event,priority:10},{...event,id:'old',slug:'old',name:'Past featured',priority:200,status:'completed'},{...event,id:'postponed',slug:'postponed',name:'Postponed featured',priority:100,status:'postponed'}],initialNow:now}));
    expect(html).not.toContain('data-featured-events');
    expect(html.match(/href="\/events\/test-event"/g)).toHaveLength(1);
    expect(html.match(/href="\/events\/old"/g)).toHaveLength(1);
    const past=html.slice(html.indexOf('data-past-events'));
    expect(html.indexOf('data-past-events')).toBeGreaterThan(html.indexOf('A real campus event'));
    expect(past).toContain('Past featured');expect(past).not.toContain('A real campus event');
    expect(html).toMatch(/<details class="[^"]*" data-past-events=""/);
    const archive=renderToStaticMarkup(createElement(EventDiscovery,{events:[event,{...event,id:'old',slug:'old',name:'Past featured',status:'completed'}],initialNow:now,initialFilters:{period:'past'}}));
    expect(archive).not.toContain('data-past-events');expect(archive).toContain('Past featured');expect(archive).not.toContain('A real campus event');
  });
  it('keeps server seed on refresh errors and provides size-aware layouts rather than old global overrides',()=>{
    const source=readFileSync('ui/components/EventDiscovery.tsx','utf8');
    expect(source).not.toContain('setCatalogue([])');expect(source).toContain("setRefreshState('stale')");expect(source).toContain('controller?.abort()');expect(source).toContain("document.removeEventListener('visibilitychange', onVisible)");
    const css=readFileSync('ui/components/EventDiscovery.module.css','utf8');
    expect(css).toContain('container-type:inline-size');expect(css).toContain('@container(max-width:700px)');expect(css).toContain('--event-grid-columns:2');expect(css).toContain('html[data-phone-viewport=wide]');
    expect(css).not.toContain('.discovery-poster');expect(css).not.toContain('!important');
  });
});
