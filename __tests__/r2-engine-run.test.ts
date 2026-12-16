import {beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import type {NewsConfigState,UrbanNewsDraft,UrbanNewsItem} from '@/lib/shared/urban-news';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';

const s=vi.hoisted(()=>({headlines:vi.fn(),create:vi.fn(),get:vi.fn(),save:vi.fn(),settings:vi.fn(),allowance:vi.fn(),claimed:vi.fn(),claim:vi.fn(),publish:vi.fn(),flag:vi.fn(),recent:vi.fn(),find:vi.fn(),claimEvent:vi.fn()}));
vi.mock('@/lib/server/news-events',()=>({findEvent:s.find,claimEvent:s.claimEvent,touchEvent:async()=>true,postRef:(slug:string)=>'/news/'+slug,candidateRef:(id:string)=>'candidate:'+id,slugFromRef:(ref:string)=>/^\/news\/([a-z0-9][a-z0-9-]*)$/.exec(ref)?.[1]??null}));
vi.mock('@/lib/server/urban-news-market-sources',async original=>({...await original<typeof import('@/lib/server/urban-news-market-sources')>(),readEngineHeadlines:s.headlines}));
vi.mock('@/lib/server/urban-news-store',()=>({createUrbanNewsCandidate:s.create,getUrbanNewsItem:s.get,saveUrbanNewsDraft:s.save}));
vi.mock('@/lib/server/news-engine/store',()=>({getEngineSettings:s.settings,remainingEngineAllowance:s.allowance,claimedSourceUrls:s.claimed,claimClusterSources:s.claim,publishEngineStory:s.publish,raiseEngineBreakingFlag:s.flag,recentEngineSubjects:s.recent,engineStoryBySlug:async()=>null,updateEngineStory:async()=>null,relatedEngineSlugs:async()=>[]}));

const now=Math.floor(Date.now()/60_000)*60_000;
const row=(title:string,url:string,owner:string,publisher:string,minutesAgo:number,country='KE'):EngineHeadline=>{const at=new Date(now-minutesAgo*60_000).toISOString();return {title,url,owner,publisher,feedId:owner,country,language:'English',observedAt:at,publishedAt:at,provider:'publisher_feed'}};
const story=[
 row('Khaligraph Jones releases new album Invisible Currency ahead of Nairobi show','https://www.tuko.co.ke/entertainment/1-k','tuko','Tuko',50),
 row('Khaligraph Jones drops his Invisible Currency album','https://capitalfm.africa/k/','capital-group','Capital FM',35),
 row('Rapper Khaligraph Jones unveils Invisible Currency, a 14-track album','https://www.ghafla.co.ke/k/','ghafla','Ghafla Kenya',20),
];
const lonely=row('Sauti Sol announce reunion tour dates','https://www.standardmedia.co.ke/s','standard-group','The Standard',100);
const config:NewsConfigState={revision:7,config:{discoveryEnabled:true,draftingEnabled:false,provider:'qwen',model:'qwen-flash',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:true}};
const ID='b2222222-2222-4222-8222-222222222222';
function candidate(revision:number,draft:Partial<UrbanNewsDraft>={},stage:UrbanNewsItem['stage']='discovered'):UrbanNewsItem{
 return {id:ID,revision,draftHash:'h'+revision,liveRevision:null,stage,slug:null,publishedAt:null,correctionNote:null,createdAt:'2026-12-03T00:00:00Z',updatedAt:'2026-12-03T00:00:00Z',
  draft:{headline:'x',dek:'',body:[],category:'music',country:'KE',verification:'developing',subjectKind:'unknown',risk:'unknown',evidence:[],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Urban News',disclosure:'',...draft}};
}
const deps=(over:Partial<import('@/lib/server/news-engine/run').EngineDependencies>={})=>({generateDraft:vi.fn(async()=>({ok:false,state:'blocked' as const,code:'news_key_unavailable'})),hasProviderKey:vi.fn(async()=>false),heartbeat:vi.fn(async()=>true),proposeBreaking:vi.fn(async()=>'id'),...over});

// Load the engine module graph once, outside the per-test timeout (it is large).
beforeAll(async()=>{await import('@/lib/server/news-engine/run')},60_000);
beforeEach(()=>{
 for(const fn of Object.values(s))fn.mockReset();
 s.headlines.mockResolvedValue([...story,lonely]);
 s.settings.mockResolvedValue({settings:{enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:0});
 s.allowance.mockResolvedValue(5);
 s.claimed.mockResolvedValue(new Set());
 s.create.mockResolvedValue(candidate(1));
 s.save.mockImplementation(async(_id:string,revision:number,draft:UrbanNewsDraft)=>candidate(revision+1,draft,'draft'));
 s.publish.mockResolvedValue('khaligraph-jones-has-new-work-out-b2222222');
 s.flag.mockResolvedValue(true);
 s.recent.mockResolvedValue([]);
 s.find.mockResolvedValue(null);
 s.claimEvent.mockResolvedValue({claimed:true,keys:1});
});

describe('news engine run',()=>{
 it('publishes a corroborated fact brief with no AI key, bylined and proposed (not flagged) as breaking',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  const d=deps();
  const result=await runNewsEngine(config,'lease-1',100,d);
  expect(result).toMatchObject({ok:true,published:1,factBriefs:1,aiDrafted:0,breaking:1,corroborated:1});
  expect(d.generateDraft).not.toHaveBeenCalled();
  const saved=s.save.mock.calls[0][2] as UrbanNewsDraft;
  expect(saved.author).toBe('Urban News Desk');
  expect(saved.disclosure).toBe('Compiled by Urban News from the sources listed below.');
  expect(saved.evidence).toHaveLength(3);
  const publication=s.publish.mock.calls[0][0];
  // Release 5: the engine never raises the banner itself; a breaking cluster becomes a host proposal.
  expect(publication).toMatchObject({method:'fact_brief',lease:'lease-1',dailyLimit:30,provider:null,breaking:null});
  expect(publication.image).toMatchObject({path:expect.stringMatching(/^\/news\/photos\/khaligraph/)});
  expect(s.flag).not.toHaveBeenCalled();
  expect(d.proposeBreaking).toHaveBeenCalledWith(expect.objectContaining({candidateId:ID,edition:'kenya'}));
  expect(s.claim).toHaveBeenCalledWith(expect.any(String),story.map(item=>item.url),ID,'published');
  expect(s.create.mock.calls[0][0]).toMatchObject({url:story[0].url,provider:'publisher_feed'});
 });
 it('respects the owner switch and the daily story limit',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.settings.mockResolvedValue({settings:{enabled:false,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:1});
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({ok:true,code:'engine_disabled',published:0});
  s.settings.mockResolvedValue({settings:{enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:1});
  s.allowance.mockResolvedValue(0);
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({code:'daily_story_limit',published:0});
  expect(s.headlines).not.toHaveBeenCalled();
  expect(s.create).not.toHaveBeenCalled();
 });
 it('skips clusters whose sources were already used',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.claimed.mockResolvedValue(new Set([story[1].url]));
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({published:0,attempted:0});
  expect(s.create).not.toHaveBeenCalled();
 });
 it('drafts through the existing model path when a key and the drafting switch allow it',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  const aiDraft:Partial<UrbanNewsDraft>={headline:'Khaligraph Jones opens a new chapter',dek:'A new album.',body:['One fact.','Another fact.','Third fact.'],verification:'attributed',subjectKind:'public_figure',risk:'routine',claims:[{text:'Released.',evidenceIds:['src-1']}],author:'Eugine Micah',disclosure:'AI-assisted reporting.'};
  s.get.mockResolvedValue(candidate(3,aiDraft,'draft'));
  const d=deps({hasProviderKey:vi.fn(async()=>true),generateDraft:vi.fn(async()=>({ok:true,state:'complete' as const,drafted:1}))});
  const result=await runNewsEngine({...config,config:{...config.config,draftingEnabled:true}},'lease-1',100,d);
  expect(d.generateDraft).toHaveBeenCalledWith(ID,2,expect.stringMatching(/^engine-/),'scheduler',{configRevision:7,provider:'qwen',model:'qwen-flash',mode:'scheduled'});
  expect((s.save.mock.calls[0][2] as UrbanNewsDraft).claims).toEqual([]);
  // The single-report Sauti Sol story is also written by the model as attributed reporting (owner decision, 3 Dec 2026).
  expect(result).toMatchObject({published:2,aiDrafted:2,factBriefs:0});
  const final=s.save.mock.calls.at(-1)![2] as UrbanNewsDraft;
  expect(final.disclosure).toMatch(/^Compiled by Urban News from the sources listed below\./);
  expect(s.publish.mock.calls[0][0]).toMatchObject({method:'ai_draft',provider:'qwen'});
 });
 it('falls back to the fact brief when the model run is blocked by budget',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.get.mockResolvedValue(candidate(2,{},'draft'));
  const d=deps({hasProviderKey:vi.fn(async()=>true),generateDraft:vi.fn(async()=>({ok:false,state:'blocked' as const,code:'daily_budget_exhausted'}))});
  const result=await runNewsEngine({...config,config:{...config.config,draftingEnabled:true}},'lease-1',100,d);
  expect(result).toMatchObject({published:1,factBriefs:1,aiDrafted:0});
 });
 it('holds a story whose subject also appears in a sensitive report, and never files an event we already cover again',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.headlines.mockImplementation(async(_tick:number,_direct:number,_age:unknown,tainted:string[])=>{tainted.push('Khaligraph Jones arrested after concert');return [...story,lonely]});
  // Without AI the single-report story has no fact brief either, so it is held too.
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({published:0,held:2});
  expect(s.create).not.toHaveBeenCalled();
  s.headlines.mockResolvedValue([...story,lonely]);
  // A chart story or brief owns the event: skipped as covered, no new candidate.
  s.find.mockResolvedValue({eventKey:'url|x',storyRef:'/news/brief/2026-12-03/abc',lane:'brief',firstPublished:'2026-12-03T00:00:00.000Z',lastUpdated:'2026-12-03T00:00:00.000Z'});
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({published:0,held:0,covered:2});
  expect(s.create).not.toHaveBeenCalled();
 });
 it('a recent story about the same subject no longer blocks a different event (the 24-hour subject block is gone)',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.recent.mockResolvedValue(['Khaligraph Jones']);
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({published:1});
  expect(s.recent).not.toHaveBeenCalled();
  // The published story owns its event keys, so later coverage updates it instead of filing a new story.
  expect(s.claimEvent).toHaveBeenCalledWith(expect.arrayContaining([expect.stringMatching(/^ent\|khaligraph jones\|release\|\d+$/),'url|https://tuko.co.ke/entertainment/1-k']),'/news/khaligraph-jones-has-new-work-out-b2222222','engine');
 });
 it('records the subject with the publication',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  await runNewsEngine(config,'lease-1',100,deps());
  expect(s.publish.mock.calls[0][0].subject).toBe('Khaligraph Jones');
 });
 it('never lets held top-ranked clusters starve a publishable story ranked below them',async()=>{
  const {runNewsEngine,rankClusters}=await import('@/lib/server/news-engine/run');
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  // Six bereavement clusters, four outlets each inside an hour: ranked first, never publishable.
  const names=['Amani Wekesa','Baraka Odhiambo','Chiku Njeri','Dalia Mwangi','Elias Kiprono','Faith Atieno'];
  const held=names.flatMap((name,index)=>[
   row(name+' mourns mother','https://a.example/'+index,'outlet-a','Outlet A',40),
   row(name+' pays tribute to mother','https://b.example/'+index,'outlet-b','Outlet B',35),
   row(name+' at mother funeral service','https://c.example/'+index,'outlet-c','Outlet C',30),
   row(name+' mother funeral held','https://d.example/'+index,'outlet-d','Outlet D',25),
  ]);
  s.headlines.mockResolvedValue([...held,...story]);
  const ranked=rankClusters(clusterHeadlines([...held,...story]));
  expect(ranked.slice(0,6).every(cluster=>cluster.outlets.length===4)).toBe(true);
  expect(ranked[6].entities[0]).toBe('Khaligraph Jones');
  const result=await runNewsEngine(config,'lease-1',100,deps());
  expect(result).toMatchObject({published:1,attempted:1,held:6});
  expect(s.create).toHaveBeenCalledTimes(1);
  expect(s.publish.mock.calls[0][0].subject).toBe('Khaligraph Jones');
 });
 it('uses only the subject’s own library photo, never a secondary name’s',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.headlines.mockResolvedValue([
   row('Otieno Kamau releases new album with Khaligraph Jones','https://www.tuko.co.ke/o','tuko','Tuko',50),
   row('Otieno Kamau drops collabo album featuring Khaligraph Jones','https://capitalfm.africa/o/','capital-group','Capital FM',35),
   row('Otieno Kamau unveils joint album alongside Khaligraph Jones','https://www.ghafla.co.ke/o/','ghafla','Ghafla Kenya',20),
  ]);
  await runNewsEngine(config,'lease-1',100,deps());
  const publication=s.publish.mock.calls[0][0];
  expect(publication.subject).toBe('Otieno Kamau');
  expect(publication.image).toBeNull();
 });
 it('stops when the scheduler lease is lost',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  expect(await runNewsEngine(config,'lease-1',100,deps({heartbeat:vi.fn(async()=>false)}))).toMatchObject({ok:false,code:'news_lease_lost',published:0});
 });
});
