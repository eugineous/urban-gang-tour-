// Release 3 home: text-led hero, upcoming rail with honest countdown/progress, 16:9 news strip.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {prerender} from 'react-dom/static';
import {readFileSync} from 'node:fs';
import {beforeEach,describe,expect,it,vi} from 'vitest';

vi.mock('@/lib/server/public-events',()=>({readPublicEvents:vi.fn()}));
vi.mock('@/lib/server/public-products',()=>({readPublicProducts:vi.fn()}));
vi.mock('@/app/_lib/news-desk',()=>({readNewsDesk:vi.fn()}));
vi.mock('@/app/_lib/blog',()=>({getBlogPostSummaries:vi.fn(async()=>[])}));
vi.mock('@/lib/server/request-time',()=>({requestTime:()=>Date.parse('2026-12-03T12:00:00+03:00')}));

import {readPublicEvents} from '@/lib/server/public-events';
import {readPublicProducts} from '@/lib/server/public-products';
import {readNewsDesk} from '@/app/_lib/news-desk';
import HomeFront,{HomeUpcoming,completedTourStops,homeHeroFacts} from '@/app/_components/HomeFront';
import HomeHero from '@/app/_components/HomeHero';
import HomeNews from '@/app/_components/HomeNews';
import {EventProgress,countdownLabel,daysUntil,eventSalesProgress,salesPercent} from '@/app/_components/EventProgress';
import {homeEventRail,homeHeroEvent,homeStories} from '@/app/_components/HomeFrontData';
import tourTimeline from '@/ui/data/tour-timeline.json';

const now=Date.parse('2026-12-03T12:00:00+03:00');
const base={kind:'ticketed',status:'published',venue:'Fixture Hall',city:'Nairobi',sellable:true,onlineCheckoutAvailable:true,tiers:[{id:'r',price:500,sellable:true}]};
const events=[
  {...base,id:'u1',slug:'soon-show',name:'Soon Show',eventDate:'2026-12-06',image:'/uploads/soon.jpg',category:{id:'campus',name:'Campus'}},
  {...base,id:'u2',slug:'later-show',name:'Later Show',eventDate:'2026-12-20',image:'/uploads/later.jpg'},
  {...base,id:'s1',kind:'school',slug:'school-stop',name:'School Stop',eventDate:'2026-12-12',image:''},
  {...base,id:'p1',slug:'old-show',name:'Old Show',eventDate:'2026-10-01',status:'completed',image:'/uploads/old.jpg'},
];
const story=(n:number)=>({href:'/news/story-'+n,headline:'Story '+n,summary:'Summary '+n,section:'music',image:'/news/photos/s'+n+'.jpg',newsCountry:'KE',datePublished:'2026-12-0'+(n%3+1)+'T08:00:00Z'});

describe('countdown',()=>{
  it('counts Nairobi calendar days and shows only under 7 days',()=>{
    expect(daysUntil('2026-12-03',now)).toBe(0);
    expect(daysUntil('2026-12-06',now)).toBe(3);
    expect(countdownLabel('2026-12-03',now)).toBe('Today');
    expect(countdownLabel('2026-12-04',now)).toBe('Tomorrow');
    expect(countdownLabel('2026-12-06',now)).toBe('in 3 days');
    expect(countdownLabel('2026-12-10',now)).toBeNull();
    expect(countdownLabel('2026-12-01',now)).toBeNull();
    expect(countdownLabel(undefined,now)).toBeNull();
    // Late evening in Nairobi is already the next calendar day in UTC terms of the event.
    expect(daysUntil('2026-12-04',Date.parse('2026-12-03T23:30:00+03:00'))).toBe(1);
  });
});

describe('sales progress never fabricates',()=>{
  it('needs sold AND capacity for every tier; remaining stock alone is not sold',()=>{
    expect(eventSalesProgress({tiers:[{capacity:100,remaining:20}]})).toBeNull();
    expect(eventSalesProgress({tiers:[{capacity:null,sold:5}]})).toBeNull();
    expect(eventSalesProgress({tiers:[{capacity:100,sold:40},{capacity:null,sold:1}]})).toBeNull();
    expect(eventSalesProgress({tiers:[{capacity:100,sold:40},{capacity:100,sold:35}]})).toEqual({sold:75,capacity:200});
    expect(eventSalesProgress({ticketsSold:10,ticketCapacity:0})).toBeNull();
  });
  it('rounds down, hides under 30% and flags almost sold out above 90%',()=>{
    expect(salesPercent({sold:299,capacity:1000})).toBeNull();
    expect(salesPercent({sold:729,capacity:1000})).toBe(72);
    const none=renderToStaticMarkup(createElement(EventProgress,{event:{tiers:[{capacity:null}]}}));
    expect(none).toBe('');
    const low=renderToStaticMarkup(createElement(EventProgress,{event:{tiers:[{capacity:100,sold:10}]}}));
    expect(low).toBe('');
    const mid=renderToStaticMarkup(createElement(EventProgress,{event:{tiers:[{capacity:100,sold:72}]}}));
    expect(mid).toContain('72% sold');expect(mid).toContain('aria-valuenow="72"');expect(mid).toContain('width:72%');
    const high=renderToStaticMarkup(createElement(EventProgress,{event:{ticketsSold:95,ticketCapacity:100}}));
    expect(high).toContain('Almost sold out');expect(high).toContain('data-almost="true"');
  });
});

describe('hero',()=>{
  const facts=homeHeroFacts(events,now,true);
  const html=renderToStaticMarkup(createElement(HomeHero,{featured:homeHeroEvent(events,now),now,current:true,...facts}));
  it('server-renders a single offer with a muted inline reel',()=>{
    expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);
    const h1=html.slice(html.indexOf('<h1'),html.indexOf('</h1>'));
    expect(h1).toContain('Live shows across Kenya');
    expect(html).toContain('data-tour-stage');
    expect(html).toMatch(/<video[^>]*loop[^>]*muted[^>]*playsInline/i);
  });
  it('has a real search form to /search with four cycling suggestions',()=>{
    expect(html).toMatch(/<form[^>]*action="\/search"[^>]*method="get"/);
    expect(html).toContain('name="q"');
    const cycle=html.slice(html.indexOf('aria-hidden="true"><span>Try'));
    expect((cycle.match(/<span>Try /g)||[]).length).toBeGreaterThanOrEqual(4);
    expect(html).toContain('Try “Soon Show”');
  });
  it('builds chips as real links with counts only from the data',()=>{
    expect(facts.chips[0]).toEqual({href:'/events',label:'All events',count:3});
    expect(facts.chips).toContainEqual({href:'/events?kind=ticketed',label:'Ticketed shows',count:2});
    expect(facts.chips).toContainEqual({href:'/events?kind=school',label:'School tour',count:1});
    expect(facts.chips).toContainEqual({href:'/events?eventCategory=campus',label:'Campus',count:1});
    expect(html).toContain('href="/events?kind=school"');
    // A stale read shows no counts and no event-derived chips.
    const stale=homeHeroFacts(events,now,false);
    expect(stale.chips.every(chip=>chip.count===undefined)).toBe(true);
    expect(stale.chips.map(chip=>chip.href)).not.toContain('/events?kind=ticketed');
  });
  it('shows proof figures computed from repository data only',()=>{
    const played=(tourTimeline.entries as {status:string}[]).filter(entry=>entry.status==='completed').length;
    expect(completedTourStops()).toBe(played);
    expect(facts.proof).toEqual([{value:3,label:'Upcoming events'},{value:played,label:played===1?'School tour stop played':'School tour stops played'}]);
    expect(html).toContain('data-home-proof');
    expect(homeHeroFacts(events,now,false).proof.map(item=>item.label)).not.toContain('Upcoming events');
  });
  it('puts the countdown on the next event when it is under a week away',()=>{
    expect(html).toContain('data-home-hero-event="soon-show"');
    expect(html).toContain('in 3 days');
  });
  it('keeps the blobs CSS-only and the cycle static under reduced motion',()=>{
    const css=readFileSync('app/_components/HomeFront.module.css','utf8');
    expect(css).toMatch(/\.highlight::before\{[^}]*border-radius:40px[^}]*background:var\(--home-mark\)[^}]*opacity:\.8/);
    expect(css).toContain('#FAED89');expect(css).toContain('#E8C4FD');expect(css).toContain('#7BE0A3');
    expect(css).toMatch(/\.heroPanel\{[^}]*border-radius:var\(--home-panel-radius\)/);
    expect(css).toContain('--home-panel-radius:var(--radius-bento,25px)');
    expect(css).toContain('font-family:var(--home-display)');
    const reduced=css.slice(css.lastIndexOf('@media(prefers-reduced-motion:reduce)'));
    expect(reduced).toContain('.searchCycle>span{animation:none');
    expect(css).not.toMatch(/gambl|bingo|betting/i);
  });
});

describe('upcoming rail',()=>{
  it('lists next events by date with a countdown under 7 days and no invented progress',()=>{
    const html=renderToStaticMarkup(createElement(HomeUpcoming,{rail:homeEventRail(events,now,8),now,current:true}));
    expect(html).toContain('data-section="upcoming"');
    const order=['soon-show','school-stop','later-show'].map(slug=>html.indexOf('data-home-rail-event="'+slug+'"'));
    expect(order.every(index=>index>=0)).toBe(true);expect([...order].sort((a,b)=>a-b)).toEqual(order);
    expect((html.match(/data-event-countdown/g)||[]).length).toBe(1);
    expect(html).not.toContain('data-event-progress');
    expect(html).toMatch(/<img[^>]*loading="lazy"/);expect(html).not.toContain('loading="eager"');
  });
  it('shows the sales bar only when the server supplies sold and capacity',()=>{
    const withSales=[{...events[0],tiers:[{id:'r',price:500,sellable:true,capacity:200,sold:150}]}];
    const html=renderToStaticMarkup(createElement(HomeUpcoming,{rail:homeEventRail(withSales,now,8),now,current:true}));
    expect(html).toContain('75% sold');
    const stale=renderToStaticMarkup(createElement(HomeUpcoming,{rail:homeEventRail(withSales,now,8),now,current:false}));
    expect(stale).not.toContain('data-event-progress');expect(stale).toContain('Check latest availability');
  });
});

describe('news strip',()=>{
  it('renders three 16:9 cards with scrims and lazy images',()=>{
    const html=renderToStaticMarkup(createElement(HomeNews,{stories:homeStories([story(1),story(2),story(3),story(4)],3)}));
    expect(html.match(/data-home-story=/g)).toHaveLength(3);
    expect(html.match(/<img[^>]*loading="lazy"/g)).toHaveLength(3);
    const css=readFileSync('app/_components/HomeFront.module.css','utf8');
    expect(css).toMatch(/\.newsCard\{[^}]*aspect-ratio:16\/9[^}]*border-radius:var\(--home-radius\)/);
    expect(css).toMatch(/\.newsScrimTop\{[^}]*height:30%/);
    expect(css).toMatch(/\.newsScrimBottom\{[^}]*height:45%/);
  });
});

async function renderAll(node:Parameters<typeof prerender>[0]){
  const {prelude}=await prerender(node);
  return new Response(prelude).text();
}

describe('page order',()=>{
  beforeEach(()=>{vi.mocked(readPublicEvents).mockReset();vi.mocked(readPublicProducts).mockReset();vi.mocked(readNewsDesk).mockReset();});
  it('server-renders hero, upcoming, gallery and shop in that order',async()=>{
    vi.mocked(readPublicEvents).mockResolvedValue(events as never);
    vi.mocked(readPublicProducts).mockResolvedValue([]);
    vi.mocked(readNewsDesk).mockResolvedValue({visible:[story(1),story(2),story(3),story(4),story(5),story(6),story(7)],current:true} as never);
    const html=await renderAll(await HomeFront({newsMode:true}));
    const order=['hero','upcoming','gallery','shop'].map(name=>html.indexOf('data-section="'+name+'"'));
    expect(order.every(index=>index>=0)).toBe(true);
    expect([...order].sort((a,b)=>a-b)).toEqual(order);
    expect(html).not.toContain('data-home-story=');expect(readNewsDesk).not.toHaveBeenCalled();
    expect(html).not.toContain('name="tour-services"');
    expect(html.match(/name="tour-questions"/g)).toHaveLength(4);
    expect(html).not.toContain('Featured projects');
    expect(html).toContain('href="/my-tickets"');
    expect(html).not.toContain('href="/play"');
    expect(html).toMatch(/<video[^>]*muted[^>]*playsInline[^>]*preload="none"/i);
    expect(html).not.toMatch(/<video[^>]*autoPlay/i);
    expect(html).toContain('aria-label="Play highlights"');
    expect(html).toContain('href="/book">Book the tour');
    expect((html.match(/loading="eager"/g)||[]).length).toBe(0);
  });
});

describe('cinematic home + native event discovery',()=>{
  it('retains a real controlled showreel and simple public entry actions',()=>{
    const html=renderToStaticMarkup(createElement(HomeHero,{compact:true,hasUpcoming:true,featured:null,now,current:true}));
    expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);
    expect(html).toContain('Live shows across Kenya');
    expect(html).toContain('data-tour-stage');
    expect(html).toContain('aria-label="Play highlights"');
    expect(html).toContain('href="/events"');
    expect(html).toContain('href="/book">Book the tour');
    expect(html).not.toMatch(/<video[^>]*autoPlay/i);
  });
  it('offers a native search, real categories and current catalogue details without imaginary offers',()=>{
    const html=renderToStaticMarkup(createElement(HomeUpcoming,{rail:homeEventRail(events,now,8),now,current:true,facts:homeHeroFacts(events,now,true)}));
    expect(html).toContain('Find your next');
    expect(html).toMatch(/<form[^>]*action="\/search"[^>]*method="get"/);
    expect(html).toContain('href="/events?kind=ticketed"');
    expect(html).toContain('href="/events?eventCategory=campus"');
    expect(html).toContain('Soon Show');
    expect(html).toContain('Fixture Hall');
    expect(html).toContain('from KES 500');
    expect(html).not.toContain('data-event-progress');
  });
  it('shows the unavailable state explicitly without counts or a purchase claim',()=>{
    const html=renderToStaticMarkup(createElement(HomeUpcoming,{rail:homeEventRail([],now,8),now,current:false,facts:homeHeroFacts([],now,false)}));
    expect(html).toContain('Event updates are temporarily unavailable.');
    expect(html).not.toContain('Upcoming events');
    expect(html).not.toContain('Next on the calendar');
    expect(html).toContain('href="/experiences/schools"');
    expect(html).not.toContain('href="/tour-stops"');
    expect(html).toContain('href="/book"');
    expect(html).not.toContain('href="/events?kind=ticketed"');
    expect(html).not.toContain('from KES');
  });
});
