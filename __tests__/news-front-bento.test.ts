import {describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';

vi.mock('next/navigation',()=>({usePathname:()=>'/news',useRouter:()=>({push(){},replace(){},refresh(){}}),useSearchParams:()=>new URLSearchParams()}));
import UrbanNewsFrontPage from '@/app/_components/UrbanNewsFrontPage';
import type {NewsDeskStory} from '@/app/_components/NewsDeskCard';

const story=(n:number,section:string,image=true):NewsDeskStory=>({
  href:`/news/story-${n}`,slug:`story-${n}`,headline:`Headline ${n}`,summary:`Summary for story ${n}.`,description:'',section,
  image:image?`/media/story-${n}.jpg`:'',newsCountry:'KE',datePublished:new Date(Date.UTC(2026,11,3-n)).toISOString(),sourceCount:2,
});
const sections=['music','film','sport','culture','fashion','music','film','sport','culture','fashion'];
const stories=sections.map((section,i)=>story(i+1,section,i!==3));
const render=()=>renderToStaticMarkup(createElement(UrbanNewsFrontPage,{stories,trending:[],query:{q:'',category:'all',country:'',edition:'ke',page:1} as never,now:Date.UTC(2026,11,3),pages:1,xLinks:[]}));

describe('news front bento',()=>{
  it('server-renders a bento of real links with a wide lead and edition tiles',()=>{
    const html=render();
    expect(html).toContain('data-reveal-scope="urban-news"');
    expect(html).toMatch(/data-count="4"/);
    for(let n=1;n<=10;n++)expect(html).toContain(`href="/news/story-${n}"`);
    expect(html).toContain('Read story');
  });
  it('never ships content hidden before JavaScript runs',()=>{
    const html=render();
    expect(html).not.toMatch(/opacity:\s*0/);
    expect(html).not.toContain('data-reveal="pending"');
    const css=readFileSync('app/_components/UrbanNewsFrontPage.module.css','utf8');
    expect(css).not.toMatch(/data-reveal[^{]*\{[^}]*opacity:0/);
  });
  it('keeps imagery 16:9 at a 20px radius with a bottom scrim no taller than 45%',()=>{
    const css=readFileSync('app/_components/UrbanNewsFrontPage.module.css','utf8');
    expect(css).toMatch(/\.media,\.page \.cardImage\{[^}]*aspect-ratio:16\/9;border-radius:var\(--radius-card,20px\)/);
    expect(css).toMatch(/\.media::after,\.page \.cardImage::after\{[^}]*height:45%/);
    expect(css).toContain('grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,2fr)');
    expect(css).toMatch(/\.bento,\.page \.cards,\.page \.moreCards,\.rail\{[^}]*gap:4px/);
  });
  it('gates hover motion behind hover:hover and reduced-motion no-preference',()=>{
    const css=readFileSync('app/_components/UrbanNewsFrontPage.module.css','utf8');
    const transforms=[...css.matchAll(/transform:(scale|translate)[^;}]*/g)];
    expect(transforms.length).toBeGreaterThan(0);
    const hoverBlock=css.slice(css.indexOf('@media(hover:hover) and (prefers-reduced-motion:no-preference)'));
    expect(hoverBlock).toContain('transform:scale(1.05)');
    expect(css.slice(0,css.indexOf('@media(prefers-reduced-motion:no-preference)'))).not.toMatch(/transform:(scale|translate)/);
  });
});
