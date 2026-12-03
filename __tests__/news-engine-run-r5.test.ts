import {beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import type {NewsConfigState,UrbanNewsDraft,UrbanNewsItem} from '@/lib/shared/urban-news';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';

const s=vi.hoisted(()=>({headlines:vi.fn(),create:vi.fn(),get:vi.fn(),save:vi.fn(),settings:vi.fn(),allowance:vi.fn(),claimed:vi.fn(),claim:vi.fn(),publish:vi.fn(),flag:vi.fn(),recent:vi.fn()}));
vi.mock('@/lib/server/urban-news-market-sources',async original=>({...await original<typeof import('@/lib/server/urban-news-market-sources')>(),readEngineHeadlines:s.headlines}));
vi.mock('@/lib/server/news-events',()=>({findEvent:async()=>null,claimEvent:async()=>({claimed:true,keys:1}),touchEvent:async()=>true,postRef:(slug:string)=>'/news/'+slug,candidateRef:(id:string)=>'candidate:'+id,slugFromRef:()=>null}));
vi.mock('@/lib/server/urban-news-store',()=>({createUrbanNewsCandidate:s.create,getUrbanNewsItem:s.get,saveUrbanNewsDraft:s.save}));
vi.mock('@/lib/server/news-engine/store',()=>({getEngineSettings:s.settings,remainingEngineAllowance:s.allowance,claimedSourceUrls:s.claimed,claimClusterSources:s.claim,publishEngineStory:s.publish,raiseEngineBreakingFlag:s.flag,recentEngineSubjects:s.recent,engineStoryBySlug:async()=>null,updateEngineStory:async()=>null,relatedEngineSlugs:async()=>[],BREAKING_SETTING_KEY:'urban-news:breaking',ensureEngineSchema:async()=>{}}));

const now=Math.floor(Date.now()/60_000)*60_000;
const row=(title:string,url:string,owner:string,minutesAgo:number,country='KE'):EngineHeadline=>{const at=new Date(now-minutesAgo*60_000).toISOString();return {title,url,owner,publisher:owner,feedId:owner,country,language:'English',observedAt:at,publishedAt:at,provider:'publisher_feed'}};
const burst=(name:string,country='KE')=>[
 row(name+' releases new album Invisible Currency ahead of Nairobi show','https://www.tuko.co.ke/'+name.length+'-a','tuko',20,country),
 row(name+' drops his Invisible Currency album','https://capitalfm.africa/'+name.length+'-b','capital-group',12,country),
 row('Rapper '+name+' unveils Invisible Currency, a 14-track album','https://www.ghafla.co.ke/'+name.length+'-c','ghafla',5,country),
];
const config:NewsConfigState={revision:7,config:{discoveryEnabled:true,draftingEnabled:false,provider:'qwen',model:'qwen-flash',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:true}};
const ID='b2222222-2222-4222-8222-222222222222';
function candidate(revision:number,draft:Partial<UrbanNewsDraft>={},stage:UrbanNewsItem['stage']='discovered'):UrbanNewsItem{
 return {id:ID,revision,draftHash:'h'+revision,liveRevision:null,stage,slug:null,publishedAt:null,correctionNote:null,createdAt:'2026-12-03T00:00:00Z',updatedAt:'2026-12-03T00:00:00Z',
  draft:{headline:'x',dek:'',body:[],category:'music',country:'KE',verification:'developing',subjectKind:'unknown',risk:'unknown',evidence:[],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Urban News',disclosure:'',...draft}};
}
const deps=(over:Partial<import('@/lib/server/news-engine/run').EngineDependencies>={})=>({generateDraft:vi.fn(async()=>({ok:false,state:'blocked' as const,code:'news_key_unavailable'})),hasProviderKey:vi.fn(async()=>false),heartbeat:vi.fn(async()=>true),proposeBreaking:vi.fn(async()=>'d4444444-4444-4444-8444-444444444444'),...over});

// Load the engine module graph once, outside the per-test timeout (it is large).
beforeAll(async()=>{await import('@/lib/server/news-engine/run')},60_000);
beforeEach(()=>{
 for(const fn of Object.values(s))fn.mockReset();
 s.headlines.mockResolvedValue(burst('Khaligraph Jones'));
 s.settings.mockResolvedValue({settings:{enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:0});
 s.allowance.mockResolvedValue(5);
 s.claimed.mockResolvedValue(new Set());
 s.create.mockResolvedValue(candidate(1));
 s.save.mockImplementation(async(_id:string,revision:number,draft:UrbanNewsDraft)=>candidate(revision+1,draft,'draft'));
 s.publish.mockResolvedValue('khaligraph-jones-has-new-work-out-b2222222');
 s.recent.mockResolvedValue([]);
});

describe('news engine breaking proposals (Release 5)',()=>{
 it('files a breaking proposal for a published story and never raises the public banner itself',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  const d=deps();
  const result=await runNewsEngine(config,'lease-1',100,d);
  expect(result).toMatchObject({published:1,breaking:1,proposals:1});
  expect(s.flag).not.toHaveBeenCalled();
  expect(s.publish.mock.calls[0][0].breaking).toBeNull();
  expect(d.proposeBreaking).toHaveBeenCalledWith(expect.objectContaining({candidateId:ID,edition:'kenya',score:expect.objectContaining({proposal:true})}));
 });
 it('files a proposal for a story held for review too (a priority draft for the hosts)',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.publish.mockResolvedValue(null);
  const d=deps();
  expect(await runNewsEngine(config,'lease-1',100,d)).toMatchObject({published:0,review:1,proposals:1});
  expect(s.flag).not.toHaveBeenCalled();
 });
 it('asks the cheap model only when its answer could change the outcome, and respects a "no"',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  // Not on the watch-list: a Kenyan burst sits just under the threshold, so the model decides.
  s.headlines.mockResolvedValue(burst('Otieno Kamau'));
  const no=vi.fn(async()=>({breaking:false,probability:0.9,provider:'groq'}));
  const d=deps({classifyBreaking:no});
  expect(await runNewsEngine(config,'lease-1',100,d)).toMatchObject({breaking:0,proposals:0});
  expect(no).toHaveBeenCalledTimes(1);
  expect((no.mock.calls[0] as unknown as [{title:string;publisher:string;publishedAt:string}[]])[0][0]).toEqual({title:expect.stringContaining('Otieno Kamau'),publisher:'tuko',publishedAt:expect.any(String)});
  const yes=vi.fn(async()=>({breaking:true,probability:0.95,provider:'groq'}));
  expect(await runNewsEngine(config,'lease-1',100,deps({classifyBreaking:yes}))).toMatchObject({breaking:1,proposals:1});
  // A global story without a watch-list name can never reach 0.8: no model call is spent.
  s.headlines.mockResolvedValue(burst('Otieno Kamau','US'));
  const unused=vi.fn(async()=>({breaking:true,probability:1}));
  await runNewsEngine(config,'lease-1',100,deps({classifyBreaking:unused}));
  expect(unused).not.toHaveBeenCalled();
 });
 it('publishes a death three independent outlets confirm and files the breaking proposal for the autopilot (autonomous newsroom, 3 Dec 2026)',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.headlines.mockResolvedValue([
   row('Khaligraph Jones dies aged 40, family confirms','https://www.tuko.co.ke/d1','tuko',18),
   row('Rapper Khaligraph Jones has died, family says','https://capitalfm.africa/d2','capital-group',10),
   row('Khaligraph Jones dead at 40 after short illness','https://www.ghafla.co.ke/d3','ghafla',4),
  ]);
  const d=deps();
  expect(await runNewsEngine(config,'lease-1',100,d)).toMatchObject({published:1,review:0,breaking:1,proposals:1});
  expect(s.publish).toHaveBeenCalledTimes(1);
  // The engine itself never raises the banner; the autopilot does, within its caps.
  expect(s.flag).not.toHaveBeenCalled();
  // The proposal headline is our own fact-brief wording, never a publisher's headline.
  const proposal=(d.proposeBreaking.mock.calls[0] as unknown as [{headline:string}])[0];
  expect(proposal.headline).toMatch(/^Khaligraph Jones/);
  expect(s.headlines.mock.results.length).toBeGreaterThan(0);
  for(const title of ['Khaligraph Jones dies aged 40, family confirms','Rapper Khaligraph Jones has died, family says','Khaligraph Jones dead at 40 after short illness'])expect(proposal.headline).not.toBe(title);
 });
 it('does not propose a single-outlet story',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.headlines.mockResolvedValue([burst('Khaligraph Jones')[0]]);
  const d=deps();
  expect(await runNewsEngine(config,'lease-1',100,d)).toMatchObject({breaking:0,proposals:0});
  expect(d.proposeBreaking).not.toHaveBeenCalled();
 });
 it('records the provider that actually drafted the story after a failover',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  const aiDraft:Partial<UrbanNewsDraft>={headline:'Khaligraph Jones opens a new chapter',dek:'A new album.',body:['One fact.','Another fact.','Third fact.'],verification:'attributed',subjectKind:'public_figure',risk:'routine',claims:[{text:'Released.',evidenceIds:['src-1']}],author:'Eugine Micah',disclosure:'AI-assisted reporting.'};
  s.get.mockResolvedValue(candidate(3,aiDraft,'draft'));
  const d=deps({hasProviderKey:vi.fn(async()=>true),generateDraft:vi.fn(async()=>({ok:true,state:'complete' as const,drafted:1,provider:'anthropic'}))});
  await runNewsEngine({...config,config:{...config.config,draftingEnabled:true}},'lease-1',100,d);
  expect(s.publish.mock.calls[0][0]).toMatchObject({method:'ai_draft',provider:'anthropic',breaking:null});
  // The proposal and alert use our own wording, never the model-drafted headline.
  const proposal=(d.proposeBreaking.mock.calls[0] as unknown as [{headline:string}])[0];
  expect(proposal.headline).not.toBe('Khaligraph Jones opens a new chapter');
 });
 it('reuses a remembered model opinion for the same cluster instead of paying again',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.headlines.mockResolvedValue(burst('Otieno Kamau'));
  const memory=new Map<string,{outlets:number;opinion:{breaking:boolean;probability:number}}>();
  const cache={get:vi.fn(async(key:string,outlets:number)=>{const hit=memory.get(key);return hit&&hit.outlets===outlets?hit.opinion:null}),set:vi.fn(async(key:string,outlets:number,opinion:{breaking:boolean;probability:number})=>{memory.set(key,{outlets,opinion})})};
  const no=vi.fn(async()=>({breaking:false,probability:0.9,provider:'groq'}));
  await runNewsEngine(config,'lease-1',100,deps({classifyBreaking:no,breakingOpinionCache:cache}));
  await runNewsEngine(config,'lease-1',101,deps({classifyBreaking:no,breakingOpinionCache:cache}));
  expect(no).toHaveBeenCalledTimes(1);
  expect(cache.set).toHaveBeenCalledTimes(1);
 });
});
