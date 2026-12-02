import {beforeEach,expect,it,vi} from 'vitest';
const BASE={discoveryEnabled:false,draftingEnabled:false,provider:'qwen',model:'qwen-flash',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:true,automaticChartBriefs:true};
const s=vi.hoisted(()=>({engine:vi.fn(),heartbeat:vi.fn(),key:vi.fn(),release:vi.fn(),chart:vi.fn(),unlease:vi.fn(),status:vi.fn(),paused:vi.fn(),readRun:vi.fn(),ready:vi.fn(),reserve:vi.fn(),db:true,config:{} as Record<string,unknown>}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>s.db}));
vi.mock('@/lib/server/news-engine/run',()=>({runNewsEngine:s.engine}));
vi.mock('@/lib/server/urban-news-store',()=>({releaseApprovedUrbanNews:s.release,publishScheduledChartBrief:s.chart}));
vi.mock('@/lib/server/urban-news-market-queue',()=>({listReadyMarketDrafts:s.ready,chooseDiscoveryCountry:vi.fn()}));
vi.mock('@/lib/server/urban-news-providers',async original=>({...await original<typeof import('@/lib/server/urban-news-providers')>(),hasDraftEvidence:()=>true}));
vi.mock('@/lib/server/urban-news-budget',async original=>{const actual=await original<typeof import('@/lib/server/urban-news-budget')>();return {...actual,reserveNewsDraftCents:(...args:Parameters<typeof actual.reserveNewsDraftCents>)=>{s.reserve(...args);return actual.reserveNewsDraftCents(...args)}}});
vi.mock('@/lib/server/urban-news-secrets',async original=>({...await original<typeof import('@/lib/server/urban-news-secrets')>(),
 claimUrbanNewsLease:async()=>'lease-9',releaseUrbanNewsLease:s.unlease,heartbeatUrbanNewsLease:s.heartbeat,getUrbanNewsProviderKey:s.key,
 getUrbanNewsProviderStatus:s.status,pausedUrbanNewsProviders:s.paused,readUrbanNewsRun:s.readRun,
 chartEditionConfig:async()=>({revision:4,config:s.config})}));

beforeEach(()=>{
 vi.stubEnv('URBAN_NEWS_ENABLED','true');
 for(const fn of [s.engine,s.heartbeat,s.key,s.release,s.chart,s.unlease,s.status,s.paused,s.readRun,s.ready,s.reserve])fn.mockReset();
 s.db=true;s.config={...BASE};
 s.heartbeat.mockResolvedValue(true);s.release.mockResolvedValue({released:0,slugs:[]});s.chart.mockResolvedValue(1);s.unlease.mockResolvedValue(undefined);
});

it('runs the news engine on every scheduled tick inside the lease and reports its counts',async()=>{
 s.engine.mockImplementation(async(_snapshot,lease,_window,deps)=>{expect(lease).toBe('lease-9');s.key.mockResolvedValue('k');expect(await deps.hasProviderKey('qwen')).toBe(true);expect(await deps.heartbeat()).toBe(true);return {ok:true,published:2,factBriefs:2,aiDrafted:0,breaking:1,headlines:40,clusters:30,corroborated:3,attempted:2,review:0}});
 const {runUrbanNewsAutomation}=await import('@/lib/server/urban-news-automation');
 const result=await runUrbanNewsAutomation() as unknown as Record<string,unknown>;
 expect(result).toMatchObject({ok:true,automaticPublished:1,engine:{published:2,breaking:1}});
 expect(s.engine).toHaveBeenCalledWith(expect.objectContaining({revision:4}),'lease-9',expect.any(Number),expect.any(Object));
 expect(s.unlease).toHaveBeenCalledWith('lease-9');
});
it('keeps chart briefs and releases working when the engine fails',async()=>{
 s.engine.mockRejectedValue(Error('news_storage_unavailable'));
 const {runUrbanNewsAutomation}=await import('@/lib/server/urban-news-automation');
 expect(await runUrbanNewsAutomation()).toMatchObject({ok:true,automaticPublished:1,engine:{ok:false,code:'news_storage_unavailable'}});
});
it('skips the engine without a database',async()=>{
 s.db=false;
 const {runUrbanNewsAutomation}=await import('@/lib/server/urban-news-automation');
 const result=await runUrbanNewsAutomation() as unknown as Record<string,unknown>;
 expect(s.engine).not.toHaveBeenCalled();
 expect(result.engine).toBeUndefined();
});
it('drafts in parallel with a Release 2 provider using its own default model',async()=>{
 s.db=false;
 s.config={...BASE,draftingEnabled:true,parallelProviders:['anthropic']};
 const configured={configured:true,keySource:'managed'};
 s.status.mockResolvedValue({storageAvailable:true,providers:{qwen:configured,anthropic:configured},budget:{monthlyLimitCents:500,reservedCents:0,revision:1,enabledProviders:{qwen:true,gemini:false,openai:false,anthropic:true}}});
 s.paused.mockResolvedValue([]);
 const item=(id:string)=>({id,revision:1,stage:'discovered',draft:{claims:[]}});
 s.ready.mockResolvedValue([item('a1111111-1111-4111-8111-111111111111'),item('b2222222-2222-4222-8222-222222222222')]);
 // A replayed run answers each dispatch without any provider call.
 s.readRun.mockResolvedValue({ok:true,state:'complete',drafted:1});
 const {runUrbanNewsAutomation}=await import('@/lib/server/urban-news-automation');
 const result=await runUrbanNewsAutomation();
 expect(result).toMatchObject({ok:true,drafted:2});
 expect(s.reserve).toHaveBeenCalledWith('anthropic','claude-opus-5-5');
 expect(s.readRun.mock.calls.map(call=>String(call[1]))).toEqual(expect.arrayContaining([expect.stringContaining('-anthropic'),expect.stringContaining('-qwen')]));
});
