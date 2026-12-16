import {beforeEach,expect,it,vi} from 'vitest';
import type {UrbanNewsItem} from '@/lib/shared/urban-news';
const s=vi.hoisted(()=>({q:vi.fn(),invalidate:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:s.q,qSchema:async()=>undefined,hasDb:()=>true}));
vi.mock('@/lib/server/microcache',()=>({invalidate:s.invalidate,cached:async(_k:string,_t:number,fn:()=>unknown)=>fn()}));
vi.mock('@/lib/server/urban-news-store',()=>({ensureUrbanNewsSchema:async()=>undefined}));

beforeEach(()=>{s.q.mockReset();s.invalidate.mockReset()});
const store=()=>import('@/lib/server/news-engine/store');
const item:UrbanNewsItem={id:'c3333333-3333-4333-8333-333333333333',revision:2,draftHash:'f'.repeat(64),liveRevision:null,stage:'draft',slug:null,publishedAt:null,correctionNote:null,createdAt:'2026-12-03T00:00:00Z',updatedAt:'2026-12-03T00:00:00Z',
 draft:{headline:'Khaligraph Jones has new work out: what we know',dek:'Compiled facts.',body:['a','b','c'],category:'music',country:'KE',verification:'attributed',subjectKind:'public_figure',risk:'routine',
  evidence:[{id:'src-1',url:'https://www.tuko.co.ke/a?utm_source=x',publisher:'Tuko',title:'T',observedAt:'2026-12-03T08:00:00.000Z',publishedAt:'2026-12-03T08:00:00.000Z',excerpt:'Tuko published a report.',rights:'public_facts',role:'report',independenceKey:'tuko',checked:true}],
  claims:[{text:'a',evidenceIds:['src-1']}],image:'',imageAlt:'',imageRights:'none',author:'Urban News Desk',disclosure:'Compiled by Urban News from the sources listed below.'}};

it('defaults to the fact-brief path on and validates owner settings strictly',async()=>{
 const {DEFAULT_ENGINE_SETTINGS,parseEngineSettings}=await store();
 expect(DEFAULT_ENGINE_SETTINGS).toMatchObject({enabled:true,factBriefs:true});
 expect(parseEngineSettings({dailyStoryLimit:12})).toMatchObject({dailyStoryLimit:12,factBriefs:true});
 expect(()=>parseEngineSettings({dailyStoryLimit:500})).toThrow('invalid_news_engine_settings');
 expect(()=>parseEngineSettings({unknown:true})).toThrow('invalid_news_engine_settings');
});
it('publishes with lease, revision, hash and daily-cap fences and a desk-bylined public snapshot',async()=>{
 const {publishEngineStory}=await store();
 s.q.mockResolvedValue([{candidate_id:item.id}]);
 const slug=await publishEngineStory({item,clusterKey:'k1',method:'fact_brief',provider:null,image:{key:'khaligraph-jones',path:'/news/photos/khaligraph-jones-960.webp',alt:'Kenyan rapper Khaligraph Jones',credit:'C',license:'https://creativecommons.org/licenses/by-sa/4.0',licenseLabel:'CC BY-SA 4.0',source:'https://commons.wikimedia.org/x'},breaking:{expiresAt:'2026-12-03T13:00:00.000Z',reason:'velocity'},lease:'lease-1',dailyLimit:30});
 expect(slug).toBe('khaligraph-jones-has-new-work-out-what-we-know-c3333333');
 const [sql,params]=s.q.mock.calls.at(-1)!;
 expect(sql).toContain('lease.token=$1');
 expect(sql).toContain('c.revision=$4 AND c.draft_hash=$5');
 expect(sql).toContain("c.stage='draft'");
 expect(params.slice(0,5)).toEqual(['lease-1',30,item.id,2,'f'.repeat(64)]);
 const snapshot=JSON.parse(params[14]);
 expect(snapshot).toMatchObject({live:true,revision:2,approvedRevision:2,author:'Urban News Desk',authorHref:'/editorial-policy',edition:'kenya',imageRights:'licensed',publicationMethod:'automatic_cluster',breaking:{active:true,expiresAt:'2026-12-03T13:00:00.000Z'}});
 expect(snapshot.sources[0].url).toBe('https://www.tuko.co.ke/a');
 expect(params[13]).toBe('/news/photos/khaligraph-jones-960.webp');
 expect(s.invalidate).toHaveBeenCalledWith('blog-published-posts:urban-news');
});
it('refuses to publish a story with a host byline',async()=>{
 const {publishEngineStory}=await store();
 expect(await publishEngineStory({item:{...item,draft:{...item.draft,author:'Lucy Ogunde'}},clusterKey:'k1',method:'fact_brief',image:null,breaking:null,lease:'l',dailyLimit:30})).toBeNull();
 expect(s.q).not.toHaveBeenCalledWith(expect.stringContaining('INSERT INTO posts'),expect.anything());
});
it('never overrides a live owner-set breaking flag',async()=>{
 const {raiseEngineBreakingFlag}=await store();
 s.q.mockResolvedValue([]);
 expect(await raiseEngineBreakingFlag({candidateId:item.id,headline:'H',slug:'h-1',expiresAt:'2026-12-03T13:00:00.000Z'})).toBe(false);
 const [sql,params]=s.q.mock.calls.at(-1)!;
 expect(sql).toContain("settings.value->>'source'='news-engine'");
 expect(params[0]).toBe('urban-news:breaking');
 expect(JSON.parse(params[1])).toMatchObject({url:'/news/h-1',active:true,source:'news-engine'});
 expect(s.invalidate).not.toHaveBeenCalled();
});
