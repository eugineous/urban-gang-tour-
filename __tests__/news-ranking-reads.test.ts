import {describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
vi.mock('next/navigation',()=>({usePathname:()=>'/news',useRouter:()=>({push(){},replace(){},refresh(){}}),useSearchParams:()=>new URLSearchParams()}));
import {rankTrending,selectNewsFront,TRENDING_MIN_READS} from '@/lib/shared/news-ranking';
import UrbanNewsFrontPage,{editionFrontLayout} from '@/app/_components/UrbanNewsFrontPage';

const NOW=Date.parse('2026-12-03T12:00:00Z');
const HOUR=3600_000;
const story=(id:string,hoursAgo:number,extra:Record<string,unknown>={})=>({
  href:'/news/'+id,slug:id,headline:'Headline '+id,summary:'Summary '+id,description:'Summary '+id,section:'Music',image:'/news/photos/'+id+'.jpg',
  datePublished:new Date(NOW-hoursAgo*HOUR).toISOString(),sourceCount:1,newsCountry:'KE',...extra,
});

describe('Top Stories',()=>{
  it('ranks by publication freshness, and an old source cannot lead',()=>{
    const rows=[story('stale',1,{sourceDate:new Date(NOW-10*24*HOUR).toISOString(),section:'Sport'}),story('fresh',3,{section:'Screen'}),story('b',4,{section:'Culture'}),story('c',5)];
    expect(selectNewsFront(rows,true,NOW).top[0].slug).toBe('fresh');
  });
  it('carries at most one chart story and never leads with one when anything else qualifies',()=>{
    const rows=[story('c1',1,{chart:true}),story('c2',2,{chart:true,section:'Charts'}),story('n1',3,{section:'Screen'}),story('n2',4,{section:'Sport'}),story('n3',5,{section:'Culture'}),story('n4',6,{section:'Style'}),story('n5',7),story('n6',8)];
    const {top}=selectNewsFront(rows,true,NOW);
    expect(top[0].slug).toBe('n1');
    expect(top.filter(row=>row.chart)).toHaveLength(1);
  });
});

describe('Trending',()=>{
  it('excludes what the page already shows',()=>{
    const rows=[story('a',1),story('b',2),story('c',3)];
    expect(rankTrending(rows,NOW,{exclude:['/news/a']}).map(row=>row.slug)).toEqual(['b','c']);
  });
  it('lets anonymous reads lead once a story has enough of them, else uses the editorial order',()=>{
    const rows=[story('new',1),story('read',20)];
    expect(rankTrending(rows,NOW).map(row=>row.slug)).toEqual(['new','read']);
    const thin=new Map([['read',{score:500,last24h:TRENDING_MIN_READS-1}]]);
    expect(rankTrending(rows,NOW,{reads:thin}).map(row=>row.slug)).toEqual(['new','read']);
    const busy=new Map([['read',{score:500,last24h:400}]]);
    expect(rankTrending(rows,NOW,{reads:busy}).map(row=>row.slug)).toEqual(['read','new']);
  });
  it('keeps the old numeric limit argument',()=>{
    expect(rankTrending([story('a',1),story('b',2)],NOW,1)).toHaveLength(1);
  });
});

describe('edition front: no story twice',()=>{
  const query={q:'',category:'all',page:1,edition:'ke' as const};
  const rows=['Music','Screen','Sport','Culture','Style','Music','Sport','Screen','Music','Culture'].map((section,i)=>story('s'+i,i+1,{section}));
  it('feeds the headline strip from Latest, not Top',()=>{
    const {top,strip,shown}=editionFrontLayout(rows as never,query,NOW);
    expect(strip.some(row=>top.includes(row))).toBe(false);
    expect(shown.size).toBe(top.length+strip.length);
  });
  it('renders Top Stories once and never repeats them in Trending',()=>{
    const html=renderToStaticMarkup(createElement(UrbanNewsFrontPage,{stories:rows as never,trending:rows as never,query,now:NOW,pages:1,xLinks:[]}));
    const {top}=editionFrontLayout(rows as never,query,NOW);
    const trending=/<section id="trending"[\s\S]*?<\/section>/.exec(html)?.[0]??'';
    for(const row of top)expect(trending).not.toContain(`href="${row.href}"`);
    expect(html).toContain('no cookie, IP address or account is recorded');
  });
});
