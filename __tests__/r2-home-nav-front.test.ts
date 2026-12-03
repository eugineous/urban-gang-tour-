// Release 2 home page: selection rules, server-rendered sections and their fallbacks.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {prerender} from 'react-dom/static';
import {existsSync,readFileSync} from 'node:fs';
import {beforeEach,describe,expect,it,vi} from 'vitest';

vi.mock('@/lib/server/public-events',()=>({readPublicEvents:vi.fn()}));
vi.mock('@/lib/server/public-products',()=>({readPublicProducts:vi.fn()}));
vi.mock('@/app/_lib/news-desk',()=>({readNewsDesk:vi.fn()}));
vi.mock('@/app/_lib/blog',()=>({getBlogPostSummaries:vi.fn(async()=>[])}));
vi.mock('@/lib/server/request-time',()=>({requestTime:()=>Date.parse('2026-12-03T12:00:00+03:00')}));

import {readPublicEvents} from '@/lib/server/public-events';
import {cfImage} from '@/lib/img';
import {readPublicProducts} from '@/lib/server/public-products';
import {readNewsDesk} from '@/app/_lib/news-desk';
import HomeFront,{HomeNewsSection} from '@/app/_components/HomeFront';
import HomeHero from '@/app/_components/HomeHero';
import HomeLatestNews from '@/app/_components/HomeLatestNews';
import HomeEventsRail from '@/app/_components/HomeEventsRail';
import {subscribeMessage} from '@/app/_components/HomeSubscribe';
import {HOME_ARCHIVE_FALLBACK,HOME_PRESENTERS,homeEventRail,homeHeroEvent,homeHeroRecent,homeRecentEvents,homeStories,presenterObjectPosition} from '@/app/_components/HomeFrontData';

/** Full server render, waiting for streamed (Suspense) sections to finish. */
async function renderAll(node:Parameters<typeof prerender>[0]){
  const {prelude}=await prerender(node);
  return new Response(prelude).text();
}

const now=Date.parse('2026-12-03T12:00:00+03:00');
const base={kind:'ticketed',status:'published',venue:'Fixture Hall',city:'Nairobi',sellable:true,onlineCheckoutAvailable:true,tiers:[{id:'r',price:500,sellable:true}]};
const upcoming=[
  {...base,id:'u2',slug:'later-show',name:'Later Show',eventDate:'2026-12-20',image:'/uploads/later.jpg'},
  {...base,id:'u1',slug:'next-show',name:'Next Show',eventDate:'2026-12-10',image:'/uploads/next.jpg'},
];
const past=[
  {...base,id:'p1',slug:'old-show',name:'Old Show',eventDate:'2026-10-01',status:'completed',image:'/uploads/old.jpg'},
  {...base,id:'p2',slug:'older-show',name:'Older Show',eventDate:'2026-08-01',status:'completed',image:'/uploads/older.jpg'},
  {...base,id:'p3',slug:'postponed-show',name:'Postponed Show',eventDate:'2026-09-01',status:'postponed',image:'/uploads/p.jpg'},
  {...base,id:'p4',slug:'draft-show',name:'Draft Show',eventDate:'2026-09-02',status:'draft',image:'/uploads/d.jpg'},
];
const story=(n:number,extra:Record<string,unknown>={})=>({href:'/news/story-'+n,headline:'Story '+n,summary:'Summary '+n,section:'music',image:'/news/photos/s'+n+'.jpg',newsCountry:'KE',datePublished:'2026-12-0'+(n%3+1)+'T08:00:00Z',...extra});

describe('home selection rules',()=>{
  it('puts the soonest upcoming event in the hero and recent events beside it',()=>{
    const hero=homeHeroEvent([...upcoming,...past],now)!;
    expect(hero.event.slug).toBe('next-show');expect(hero.past).toBe(false);expect(hero.image).toBe('/uploads/next.jpg');
    expect(homeHeroRecent([...upcoming,...past],now,hero.event).map(event=>event.slug)).toEqual(['old-show','older-show']);
  });
  it('falls back to the most recent public event, never postponed or private records',()=>{
    expect(homeRecentEvents(past,now).map(event=>event.slug)).toEqual(['old-show','older-show']);
    const hero=homeHeroEvent(past,now)!;
    expect(hero.past).toBe(true);expect(hero.event.slug).toBe('old-show');
    expect(homeHeroRecent(past,now,hero.event).map(event=>event.slug)).toEqual(['older-show']);
  });
  it('keeps a dated event without artwork as the headline, shown with the branded tile',()=>{
    const hero=homeHeroEvent([{...upcoming[1],image:''}],now)!;
    expect(hero.event.slug).toBe('next-show');expect(hero.image).toBe('');
  });
  it('never promotes a past show with artwork over the real next show without artwork',()=>{
    const hero=homeHeroEvent([{...upcoming[1],image:''},...past],now)!;
    expect(hero.past).toBe(false);expect(hero.event.slug).toBe('next-show');expect(hero.image).toBe('');
    // A later show with artwork does not jump the queue either.
    const withLater=homeHeroEvent([{...upcoming[1],image:''},upcoming[0],...past],now)!;
    expect(withLater.event.slug).toBe('next-show');
    expect(homeEventRail([{...upcoming[1],image:''},...past],now).events[0].slug).toBe('next-show');
  });
  it('prefers artwork only between events on the same first date',()=>{
    const sameDay={...base,id:'u3',slug:'same-day-show',name:'Same Day Show',eventDate:'2026-12-10',image:'/uploads/same.jpg'};
    const hero=homeHeroEvent([{...upcoming[1],image:''},sameDay],now)!;
    expect(hero.event.slug).toBe('same-day-show');expect(hero.image).toBe('/uploads/same.jpg');expect(hero.past).toBe(false);
  });
  it('falls back to the most recent past event even when only an older one has artwork',()=>{
    const hero=homeHeroEvent([{...past[0],image:''},past[1]],now)!;
    expect(hero.past).toBe(true);expect(hero.event.slug).toBe('old-show');expect(hero.image).toBe('');
  });
  it('fills the events rail with upcoming events, else recent ones, else nothing',()=>{
    expect(homeEventRail([...upcoming,...past],now)).toMatchObject({mode:'upcoming'});
    expect(homeEventRail([...upcoming,...past],now).events.map(event=>event.slug)).toEqual(['next-show','later-show']);
    expect(homeEventRail(past,now)).toMatchObject({mode:'recent'});
    expect(homeEventRail([],now)).toEqual({mode:'none',events:[]});
  });
  it('cleans story text, removes gambling material and unsafe links, and keeps five',()=>{
    const stories=homeStories([
      story(1,{headline:'**Big** night &amp; the city&#39;s __best__ <b>show</b>'}),
      story(2,{headline:'Tushinde Bingo jackpot winners'}),
      story(3,{href:'https://example.com/copied'}),
      story(4,{image:'https://other-publisher.example/photo.jpg'}),
      story(1),story(5),story(6),story(7),story(8),
    ]);
    expect(stories).toHaveLength(5);
    expect(stories[0].headline).toBe('Big night & the city\'s best show');
    expect(stories.map(item=>item.href)).not.toContain('/news/story-2');
    expect(stories.map(item=>item.href)).not.toContain('https://example.com/copied');
    expect(stories.find(item=>item.href==='/news/story-4')!.image).toBe('');
    expect(new Set(stories.map(item=>item.href)).size).toBe(5);
  });
  it('labels editions, never countries, and only the two hosts as bylines',()=>{
    const [ke,ea,global,unknown]=homeStories([story(1,{authorSlug:'eugine-micah'}),story(2,{newsCountry:'UG',authorSlug:'lucy-ogunde'}),story(3,{newsCountry:'US'}),story(4,{authorSlug:'Newsroom'})]);
    expect([ke.edition,ea.edition,global.edition]).toEqual(['Kenya','East Africa','Global']);
    expect(ke.byline).toEqual({name:'Eugine Micah',href:'/author/eugine-micah'});
    expect(ea.byline!.name).toBe('Lucy Ogunde');
    expect(unknown.byline).toBeUndefined();
  });
});

describe('home sections',()=>{
  it('renders both hosts and the headline event in the hero (Release 3 moves recent events to the rail)',()=>{
    const featured=homeHeroEvent([...upcoming,...past],now);
    const html=renderToStaticMarkup(createElement(HomeHero,{featured,now,current:true}));
    for(const host of HOME_PRESENTERS){expect(html).toContain('href="'+host.href+'"');expect(html).toContain(host.name);}
    expect(html).toContain('Next event');expect(html).toContain('data-home-hero-event="next-show"');expect(html).toContain('href="/events/next-show"');
    expect(html).not.toContain('data-home-recent-event');
    expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);
    // Small owned headshots, not the full-size library duo photos, and never eager.
    for(const host of HOME_PRESENTERS){
      expect(host.image).toMatch(/^\/assets\/team\/(?:eugine|lucy)\.jpg$/);
      expect(existsSync('public'+host.image)).toBe(true);
      // Served through the resizer (about 14KB instead of the ~60KB original).
      const tag=html.match(/<img[^>]*>/g)!.find(img=>img.includes('src="'+cfImage(host.image,120)+'"'))!;
      expect(tag).toContain('loading="lazy"');expect(tag).toContain('object-position:'+host.objectPosition);
    }
    for(const href of ['/events','/news','/apply'])expect(html).toContain('href="'+href+'"');
  });
  it('never renders an empty hero, even without any event records',()=>{
    const html=renderToStaticMarkup(createElement(HomeHero,{featured:null,now,current:false}));
    expect(html).toContain('data-home-hero-archive');expect(html).toContain('href="'+HOME_ARCHIVE_FALLBACK.href+'"');
    expect(html).toContain('src="'+HOME_ARCHIVE_FALLBACK.image+'"');
  });
  it('withholds sales claims when the event read is stale',()=>{
    const featured=homeHeroEvent(upcoming,now);
    const html=renderToStaticMarkup(createElement(HomeHero,{featured,now,current:false}));
    expect(html).toContain('Check latest availability');expect(html).not.toContain('Tickets on sale');
  });
  it('shows one large lead story and four more, with the branded tile for missing images',()=>{
    const stories=homeStories([story(1),story(2,{image:''}),story(3),story(4),story(5)]);
    const html=renderToStaticMarkup(createElement(HomeLatestNews,{stories}));
    expect(html).toContain('Latest from Urban News');
    expect(html.match(/data-home-story=/g)).toHaveLength(5);
    expect(html.indexOf('data-home-story="/news/story-1"')).toBeLessThan(html.indexOf('data-home-story="/news/story-2"'));
    expect(html).toContain('Urban</span><span>News');
    for(const href of ['/news','/news/east-africa','/news/global'])expect(html).toContain('href="'+href+'"');
    expect(html).not.toMatch(/\*\*|__|&amp;amp;|&#39;|Newsroom/);
  });
  it('keeps the news block useful when there are no stories yet',()=>{
    const html=renderToStaticMarkup(createElement(HomeLatestNews,{stories:[]}));
    expect(html).toContain('data-home-news-empty');expect(html).toContain('href="/news"');
  });
  it('titles the events rail by what it shows and offers next steps when empty',()=>{
    const upcomingHtml=renderToStaticMarkup(createElement(HomeEventsRail,{rail:homeEventRail(upcoming,now),now,current:true}));
    expect(upcomingHtml).toContain('Upcoming events');expect(upcomingHtml.match(/data-home-rail-event=/g)).toHaveLength(2);
    const recentHtml=renderToStaticMarkup(createElement(HomeEventsRail,{rail:homeEventRail(past,now),now,current:true}));
    expect(recentHtml).toContain('Recent events');expect(recentHtml).toContain('data-rail-mode="recent"');
    const empty=renderToStaticMarkup(createElement(HomeEventsRail,{rail:homeEventRail([],now),now,current:false}));
    expect(empty).toContain('Event updates are temporarily unavailable.');expect(empty).toContain('href="/events"');
  });
  it('maps subscription answers to reader copy without leaking codes',()=>{
    expect(subscribeMessage(true,{ok:true,pending:true}).kind).toBe('ok');
    expect(subscribeMessage(false,{error:'invalid_email'}).message).toContain('email address');
    expect(subscribeMessage(false,{error:'unavailable'}).message).not.toContain('unavailable');
  });
});

describe('presenter photos',()=>{
  it('keep a recorded face focus and fall back to the given point',()=>{
    const recorded=presenterObjectPosition('/design-assets/figma-hero.png',1000,500,{x:.5,y:.5});
    expect(recorded).toMatch(/^[\d.]+% [\d.]+%$/);
    expect(recorded).not.toBe(presenterObjectPosition('/unknown.jpg',1000,500,{x:.5,y:.5}));
    expect(presenterObjectPosition('/unknown.jpg',640,640,{x:.5,y:.3})).toBe('50.000% 50.000%');
  });
});

describe('home page composition',()=>{
  beforeEach(()=>{vi.mocked(readPublicEvents).mockReset();vi.mocked(readPublicProducts).mockReset();vi.mocked(readNewsDesk).mockReset();});
  it('server-renders hero, upcoming, news, shop and subscribe in that order',async()=>{
    vi.mocked(readPublicEvents).mockResolvedValue([...upcoming,...past] as never);
    vi.mocked(readPublicProducts).mockResolvedValue([{id:'tee',name:'Tour Tee',price:1000,image:'/uploads/tee.webp',category:'T-shirts',stock:null,variants:[],description:'',name_on_back_enabled:false,made_to_order:false}]);
    vi.mocked(readNewsDesk).mockResolvedValue({visible:[story(1),story(2)],current:true} as never);
    const html=await renderAll(await HomeFront({newsMode:true}));
    // React may outline the resolved news boundary after a large shell (same HTML
    // response, swapped in by its inline script), so the stories must be present
    // and the empty state absent; the loading placeholder can appear in the shell.
    expect(html).toContain('data-home-story="/news/story-1"');expect(html).not.toContain('data-home-news-empty');
    const order=['hero','upcoming','news','shop','subscribe'].map(name=>html.indexOf('data-section="'+name+'"'));
    expect(order.every(index=>index>=0)).toBe(true);
    expect([...order].sort((a,b)=>a-b)).toEqual(order);
    expect(html).toContain('data-home-product="tee"');
    expect(html).toContain('data-home-newsletter');expect(html).toContain('data-home-app');
    expect(vi.mocked(readNewsDesk).mock.calls[0][0]).toMatchObject({edition:'ke'});
  });
  it('still renders every section when all reads fail',async()=>{
    vi.mocked(readPublicEvents).mockRejectedValue(new Error('down'));
    vi.mocked(readPublicProducts).mockRejectedValue(new Error('down'));
    vi.mocked(readNewsDesk).mockRejectedValue(new Error('down'));
    const html=await renderAll(await HomeFront({newsMode:true}));
    expect(html).toContain('data-home-news-empty');
    for(const name of ['hero','upcoming','news','shop','subscribe'])expect(html).toContain('data-section="'+name+'"');
    expect(html).toContain('data-home-hero-archive');
  });
  it('does not hold the hero, events or shop for a slow newsroom',async()=>{
    vi.mocked(readPublicEvents).mockResolvedValue([...upcoming,...past] as never);
    vi.mocked(readPublicProducts).mockResolvedValue([]);
    vi.mocked(readNewsDesk).mockReturnValue(new Promise(()=>{}) as never);
    const front=await Promise.race([HomeFront({newsMode:true}),new Promise<null>(resolve=>setTimeout(()=>resolve(null),500))]);
    expect(front).not.toBeNull();
    const html=renderToStaticMarkup(front!);
    for(const name of ['hero','upcoming','news','shop','subscribe'])expect(html).toContain('data-section="'+name+'"');
    expect(html).toContain('data-home-hero-event="next-show"');expect(html).toContain('data-home-rail-event=');
    expect(html).toContain('data-home-news-loading');expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('data-home-news-empty');
  });
  it('streams the news block on its own and shows the empty state when the read fails',async()=>{
    const ok=renderToStaticMarkup(await HomeNewsSection({stories:Promise.resolve([story(1),story(2,{headline:'**Two** &amp; more'})])}));
    expect(ok).toContain('data-home-story="/news/story-1"');expect(ok).toContain('Two &amp; more');expect(ok).not.toContain('**');
    const failed=renderToStaticMarkup(await HomeNewsSection({stories:Promise.reject(new Error('down'))}));
    expect(failed).toContain('data-home-news-empty');expect(failed).toContain('data-section="news"');
  });
  it('mounts the new front from app/page.tsx and keeps the legacy homepage metadata',()=>{
    const source=readFileSync('app/page.tsx','utf8');
    expect(source).toContain('<HomeFront newsMode={urbanNewsEnabled()} />');
    expect(source).toContain('metadataForPathDynamic(PATH)');
    expect(existsSync('app/_components/HomeFront.module.css')).toBe(true);
    const css=readFileSync('app/_components/HomeFront.module.css','utf8');
    expect(css).toMatch(/\.leadImage\{[^}]*aspect-ratio:16\/9[^}]*border-radius:20px/);
    expect(css).not.toMatch(/gambl|bingo/i);
    // The desktop header clearance applies only when the header is fixed, not
    // for a phone in desktop layout, where the header is sticky.
    expect(css).not.toMatch(/^[ \t]*\.hero\{padding-top:128px/m);
    expect(css).toContain(':global(html:not([data-phone-viewport=wide])) .hero{padding-top:128px}');
    expect(css).toContain(':global(html:not([data-phone-viewport=wide])) .heroGrid{');
  });
});
