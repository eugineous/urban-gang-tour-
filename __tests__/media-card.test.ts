// Release 3 task 5: the shared 16:9 / 3:4 / 1:1 media frame. Server markup
// must be fully visible (no opacity-0 start), carry the ratio, and only add
// scrims and overlay type when there is text to put over the image.
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {MediaCard} from '@/ui/components/MediaCard';
import {StoryTile} from '@/app/_components/NewsDeskCard';
import {EventBannerImage} from '@/ui/components/EventPosterCard';
import {cfImage,cfSrcSetWidths} from '@/lib/img';

const css=readFileSync('ui/components/MediaCard.module.css','utf8');
// Class names are hashed by CSS modules; normalise them for a stable snapshot.
const normalise=(html:string)=>html.replace(/class="[^"]*"/g,match=>'class="'+match.slice(7,-1).split(' ').map(name=>name.replace(/^_?([A-Za-z]+)_[\w-]+$/,'$1')).join(' ')+'"');

describe('MediaCard',()=>{
  it('renders a plain 16:9 frame that is visible without JavaScript',()=>{
    const html=renderToStaticMarkup(createElement(MediaCard,{src:'/media/a.jpg',alt:'Crowd at the show',sizes:'380px',srcSet:'/media/a-480.jpg 480w'}));
    expect(normalise(html)).toMatchInlineSnapshot(`"<div class="root" data-ratio="16/9" data-fit="cover" data-media-card=""><img class="img" data-media-image="" alt="Crowd at the show" width="1600" height="900" loading="lazy" fetchPriority="auto" decoding="async" src="/media/a.jpg" srcSet="/media/a-480.jpg 480w" sizes="380px"/></div>"`);
    expect(html).not.toContain('data-fade');
    expect(html).not.toContain('opacity');
  });

  it('adds the scrims and white overlay type only when there is text',()=>{
    const html=renderToStaticMarkup(createElement(MediaCard,{src:'/media/a.jpg',alt:'',kicker:'Music · Kenya',title:'A real headline',meta:'Dec 3',priority:true,objectPosition:'50% 20%'}));
    expect(html).toContain('data-overlay="true"');
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(2);
    expect(html).toContain('<h3');
    expect(html).toContain('A real headline');
    expect(html).toContain('loading="eager"');
    expect(html).toContain('fetchPriority="high"');
    expect(html).toContain('object-position:50% 20%');
  });

  it('supports 3:4 and 1:1 and a contain fit with a decorative backdrop',()=>{
    expect(renderToStaticMarkup(createElement(MediaCard,{src:'/a.jpg',alt:'',ratio:'3/4'}))).toContain('data-ratio="3/4"');
    const square=renderToStaticMarkup(createElement(MediaCard,{src:'/a.jpg',alt:'',ratio:'1/1'}));
    expect(square).toContain('data-ratio="1/1"');expect(square).toContain('width="1200" height="1200"');
    const contain=renderToStaticMarkup(createElement(MediaCard,{src:'/a.jpg',alt:'Poster',fit:'contain'}));
    expect(contain).toContain('data-fit="contain"');
    expect(contain.match(/<img/g)).toHaveLength(2);
    expect(contain).toMatch(/<img[^>]*alt=""[^>]*aria-hidden="true"/);
  });

  it('keeps the design contract in CSS: radius, placeholder, scrim heights, hover gating',()=>{
    expect(css).toContain('border-radius:var(--radius-card,20px)');
    expect(css).toContain('background:#E5E5E5');
    expect(css).toContain('aspect-ratio:16/9');
    expect(css).toMatch(/\.scrimTop\{[^}]*height:30%/);
    expect(css).toMatch(/\.scrimBottom\{[^}]*height:45%/);
    expect(css).toContain('-webkit-line-clamp:2');
    // Zoom happens only for hover-capable pointers without reduced motion.
    const hover=css.indexOf('@media (hover:hover) and (prefers-reduced-motion:no-preference)');
    expect(hover).toBeGreaterThan(-1);
    expect(css.indexOf('scale(1.05)')).toBeGreaterThan(hover);
    // Fade is opt-in through a JS-set attribute, never the default state.
    expect(css).toMatch(/\.root\[data-fade=in\] \.img\{opacity:0\}/);
    expect(css).not.toMatch(/\.root\[data-ratio\] \.img\{[^}]*opacity:0/);
  });
});

describe('news cards use MediaCard',()=>{
  const story={href:'/news/owned',headline:'An exact headline',summary:'Context.',section:'music',image:'/photo.webp',imageAlt:'Stage',datePublished:'2026-11-27',newsCountry:'KE'};
  it('overlays kicker, headline and date on grid cards',()=>{
    const html=renderToStaticMarkup(createElement(StoryTile,{story}));
    expect(html).toContain('data-media-card');
    expect(html).toContain('data-overlay="true"');
    expect(html.match(/An exact headline/g)).toHaveLength(1);
    expect(html).toContain('dateTime="2026-11-27"');
    expect(html).toContain('href="/news/owned"');
  });
  it('keeps text below the image on reading lists with excerpts',()=>{
    const html=renderToStaticMarkup(createElement(StoryTile,{story,excerpt:true}));
    expect(html).toContain('data-media-card');
    expect(html).not.toContain('data-overlay');
    expect(html).toContain('Context.');
  });
});

describe('event detail banner',()=>{
  it('shows the whole poster in a 16:9 frame and falls back for unsafe artwork',()=>{
    const html=renderToStaticMarkup(createElement(EventBannerImage,{name:'Show',image:'https://urbangangtour.co.ke/media/p.jpg'}));
    expect(html).toContain('data-ratio="16/9"');expect(html).toContain('data-fit="contain"');
    expect(html).toContain('src="'+cfImage('/media/p.jpg',960)+'"');
    expect(html).toContain('alt="Event image: Show"');expect(html).toContain('fetchPriority="high"');
    const unsafe=renderToStaticMarkup(createElement(EventBannerImage,{name:'Show',image:'javascript:alert(1)',fallback:createElement('span',null,'placeholder')}));
    expect(unsafe).toBe('<span>placeholder</span>');
  });
});

describe('cfSrcSetWidths',()=>{
  it('builds resized candidates for uploads and leaves external images alone',()=>{
    expect(cfSrcSetWidths('/media/p.jpg',[320,480,720])).toBe([320,480,720].map(w=>cfImage('/media/p.jpg',w)+' '+w+'w').join(', '));
    expect(cfSrcSetWidths('https://example.org/p.jpg',[320])).toBe('');
  });
  it('describes bundled assets by the width that really exists, without duplicates',()=>{
    expect(cfSrcSetWidths('/assets/p.jpg',[320,480,720])).toBe('/assets/light-v1/p.jpg.480.webp 480w, /assets/light-v1/p.jpg.960.webp 960w');
  });
});
