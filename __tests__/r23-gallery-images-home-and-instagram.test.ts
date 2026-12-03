// Release 2.3: /gallery/instagram-* must render per request, and the home hero
// must load resized images with a branded fallback. The events rail keeps the
// full-size poster until EventPosterCard can retry the original when the edge
// resizer fails. FallbackImage's retry is exercised in
// r23-gallery-images-fallback.test.ts.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';

vi.mock('@/lib/server/instagram-archive',()=>({readPublicInstagramArchive:vi.fn(async()=>({}))}));

import * as gallerySlugPage from '@/app/gallery/[slug]/page';
import HomeHero from '@/app/_components/HomeHero';
import HomeEventsRail from '@/app/_components/HomeEventsRail';
import {HomeUpcoming} from '@/app/_components/HomeFront';
import {HOME_PRESENTERS,homeEventRail,homeHeroEvent} from '@/app/_components/HomeFrontData';
import {cfImage} from '@/lib/img';

const now=Date.parse('2026-12-03T12:00:00+03:00');
const base={kind:'ticketed',status:'published',venue:'Fixture Hall',city:'Nairobi',sellable:true,onlineCheckoutAvailable:true,tiers:[{id:'r',price:500,sellable:true}]};
const upcoming=[{...base,id:'u1',slug:'next-show',name:'Next Show',eventDate:'2026-12-10',image:'/media/admin-events/abc/next.webp'}];
const past=[
  {...base,id:'p1',slug:'old-show',name:'Old Show',eventDate:'2026-10-01',status:'completed',image:'https://urbangangtour.co.ke/media/admin-events/abc/old.jpg'},
  {...base,id:'p2',slug:'cross-show',name:'Cross Show',eventDate:'2026-08-01',status:'completed',image:'https://example.org/poster.jpg'},
];
const imgs=(html:string)=>html.match(/<img[^>]*>/g)||[];

describe('gallery collection route',()=>{
  it('renders dynamically so the no-store Instagram fetch cannot 500 a static render',()=>{
    expect((gallerySlugPage as {dynamic?:string}).dynamic).toBe('force-dynamic');
    expect((gallerySlugPage as {dynamicParams?:boolean}).dynamicParams).toBeUndefined();
    expect((gallerySlugPage as {revalidate?:unknown}).revalidate).toBeUndefined();
    // Owned and legacy slugs are still listed; Instagram slugs are resolved on demand.
    expect(gallerySlugPage.generateStaticParams().length).toBeGreaterThan(0);
  });
});

describe('home hero images',()=>{
  const featured=homeHeroEvent([...upcoming,...past],now)!;
  const html=renderToStaticMarkup(createElement(HomeHero,{featured,now,current:true}));
  it('loads a 480px hero poster with a responsive srcset, still eager and high priority',()=>{
    const tag=imgs(html).find(img=>img.includes('Event image: Next Show'))!;
    expect(tag).toContain('src="'+cfImage('/media/admin-events/abc/next.webp',480)+'"');
    expect(tag).toMatch(/srcSet="[^"]*width=960[^"]* 960w/);
    expect(tag).toContain('sizes="');
    expect(tag).toContain('loading="eager"');expect(tag).toContain('fetchPriority="high"');
    expect(tag).not.toContain('src="/media/admin-events/abc/next.webp"');
  });
  it('loads resized, lazy posters in the Release 3 rail (recent mode), never the full poster',()=>{
    const rail=renderToStaticMarkup(createElement(HomeUpcoming,{rail:homeEventRail(past,now),now,current:true}));
    expect(rail).toContain('data-home-rail-event="old-show"');
    const tag=imgs(rail).find(img=>img.includes('Event image: Old Show'))!;
    expect(tag).toContain('src="'+cfImage('/media/admin-events/abc/old.jpg',480)+'"');
    expect(tag).toContain('loading="lazy"');
    // Cross-origin artwork cannot be resized and is left untouched.
    expect(rail).toContain('src="https://example.org/poster.jpg"');
  });
  it('loads small host avatars',()=>{
    for(const host of HOME_PRESENTERS){
      const tag=imgs(html).find(img=>img.includes('src="'+cfImage(host.image,120)+'"'));
      expect(tag,host.name).toBeDefined();
      expect(tag).toContain('loading="lazy"');expect(tag).toContain('object-position:'+host.objectPosition);
    }
  });
});

describe('home events rail images',()=>{
  const render=(events:typeof upcoming)=>renderToStaticMarkup(createElement(HomeEventsRail,{rail:homeEventRail(events,now),now,current:true}));
  // Release 3: EventPosterCard now retries the original through FallbackImage,
  // so the rail requests resized posters with a 320/480/720 srcset.
  it('requests resized posters with a srcset now that the card retries the original',()=>{
    const html=render(upcoming);
    const tag=imgs(html).find(img=>img.includes('Event image: Next Show'))!;
    expect(tag).toContain('src="'+cfImage('/media/admin-events/abc/next.webp',480)+'"');
    for(const w of [320,480,720])expect(tag).toContain(cfImage('/media/admin-events/abc/next.webp',w)+' '+w+'w');
    expect(tag).toContain('sizes="(max-width:639px) 46vw, 280px"');
  });
  it('never turns a protocol-relative poster into a same-origin resizer URL',()=>{
    const html=render([{...upcoming[0],image:'//evil.example/a.jpg'}]);
    expect(html).not.toContain('/cdn-cgi/image/');
    expect(html).not.toContain('evil.example');
  });
});
