import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {newsArchive,newsDeskCardsHref} from '@/lib/shared/news-archive';
import NewsContinuation from '@/app/_components/NewsContinuation';
import {StoryTile} from '@/app/_components/NewsDeskCard';

const mocks=vi.hoisted(()=>({desk:vi.fn(),budget:vi.fn(()=>true)}));
vi.mock('@/app/_lib/news-desk',()=>({readNewsDesk:mocks.desk}));
vi.mock('@/lib/server/urban-news-mode',()=>({urbanNewsEnabled:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({clientIp:()=>'',deviceId:()=>'',PUBLIC_READ_NETWORK_LIMIT:600,rateLimit:mocks.budget}));
import {GET} from '@/app/api/site-data/news-desk/route';

const base={page:1,category:'all',edition:'ke' as const,q:''};
const picture={href:'/news/owned',headline:'An exact headline',summary:'Additional context from the reporting.',section:'Music',image:'/photo.webp',datePublished:'2026-11-27'};
const rows=Array.from({length:27},(_,i)=>({...picture,slug:String(i),newsCountry:'KE'}));
afterEach(()=>{vi.clearAllMocks();mocks.budget.mockReturnValue(true)});
describe('edition and topic browsing',()=>{
  it('keeps 12 unique links per edition or search and ten per topic',()=>{
    const size=(category:string,q='')=>newsArchive(rows,{...base,category,q},{newsMode:true}).visible.length;
    expect(size('all')).toBe(12);
    expect(size('music')).toBe(10);
    expect(size('music','exact')).toBe(12);
    const combined=[1,2,3].flatMap(page=>newsArchive(rows,{...base,page,category:'music'},{newsMode:true}).visible.map(row=>row.slug));
    expect(new Set(combined).size).toBe(27);
    expect(combined.length).toBe(27);
  });
  it('renders real filtered page links before JavaScript loads',()=>{
    const html=renderToStaticMarkup(createElement(NewsContinuation,{pages:4,query:{...base,category:'music',page:2},initialLinks:[]}));
    expect(html).toContain('href="/news?category=music" rel="prev"');
    expect(html).toContain('href="/news?category=music&amp;page=3" rel="next"');
  });
  it('shows excerpts on reading cards without echoing a headline',()=>{
    const card=(summary:string)=>renderToStaticMarkup(createElement(StoryTile,{story:{...picture,summary},excerpt:true}));
    expect(card(picture.summary)).toContain(picture.summary);
    expect(card(picture.headline).match(/An exact headline/g)).toHaveLength(1);
  });
  it('preserves the original count API and exposes only public card properties on request',async()=>{
    const url='https://example.test/api/site-data/news-desk?page=2&category=music&country=KE';
    mocks.desk.mockResolvedValue({visible:[{...picture,manuscript:'private'}],pageCount:3,current:true});
    expect(await (await GET(new Request(url))).json()).toEqual({pageCount:3});
    expect(await (await GET(new Request(url+'&include=cards'))).json()).toEqual({pageCount:3,stories:[picture]});
    expect(mocks.desk).toHaveBeenLastCalledWith({...base,page:2,category:'music'});
  });
  it('serves the edition the continuation URL names, so East Africa scrolling never loads Kenya cards',async()=>{
    mocks.desk.mockResolvedValue({visible:[picture],pageCount:3,current:true});
    await GET(new Request('https://example.test'+newsDeskCardsHref({...base,edition:'ea'},2)));
    expect(mocks.desk).toHaveBeenLastCalledWith({...base,page:2,edition:'ea'});
    await GET(new Request('https://example.test'+newsDeskCardsHref({...base,edition:'global'},2)));
    expect(mocks.desk).toHaveBeenLastCalledWith({...base,page:2,edition:'global'});
  });
  it('distinguishes absent pages, outages and a limited request',async()=>{
    const req=new Request('https://example.test/api/site-data/news-desk?page=3&include=cards');
    mocks.desk.mockResolvedValue({pageCount:1,current:true});
    expect((await GET(req)).status).toBe(404);
    mocks.desk.mockResolvedValue({pageCount:1,current:false});
    expect((await GET(req)).status).toBe(503);
    mocks.budget.mockReturnValueOnce(false);
    expect((await GET(req)).status).toBe(429);
  });
});
