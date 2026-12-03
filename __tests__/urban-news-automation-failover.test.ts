import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {NewsDraftAuthorization,UrbanNewsConfig,UrbanNewsItem} from '@/lib/shared/urban-news';

const state=vi.hoisted(()=>({configState:vi.fn(),key:vi.fn(),reserve:vi.fn(),read:vi.fn(),dispatchDraft:vi.fn(),finish:vi.fn(),readiness:vi.fn(),stats:vi.fn(),start:vi.fn(),end:vi.fn(),skip:vi.fn(),draft:vi.fn(),classify:vi.fn(),get:vi.fn(),save:vi.fn(),hold:vi.fn()}));
vi.mock('@/lib/server/urban-news-market-sources',()=>({discoverMarketSources:vi.fn(),fetchKenyaChartBackup:vi.fn(),eligibleGlobalNewsLead:()=>true}));
vi.mock('@/lib/server/urban-news-market-queue',()=>({chooseDiscoveryCountry:vi.fn(),listReadyMarketDrafts:vi.fn()}));
vi.mock('@/lib/server/news-engine/run',()=>({runNewsEngine:vi.fn()}));
vi.mock('@/lib/server/urban-news-store',()=>({getUrbanNewsItem:state.get,saveUrbanNewsDraft:state.save,holdUrbanNews:state.hold,ingestUrbanNewsCandidates:vi.fn(),releaseApprovedUrbanNews:vi.fn(),publishScheduledChartBrief:vi.fn()}));
vi.mock('@/lib/server/urban-news-providers',async original=>({...await original<typeof import('@/lib/server/urban-news-providers')>(),draftFromEvidence:state.draft,classifyBreakingHeadlines:state.classify}));
vi.mock('@/lib/server/urban-news-secrets',async original=>({...await original<typeof import('@/lib/server/urban-news-secrets')>(),
 getUrbanNewsConfigState:state.configState,getUrbanNewsProviderKey:state.key,reserveUrbanNewsRun:state.reserve,readUrbanNewsRun:state.read,
 dispatchUrbanNewsDraftRun:state.dispatchDraft,finishUrbanNewsRun:state.finish,getUrbanNewsProviderStatus:state.readiness,
 providerAttemptStats:state.stats,startProviderAttempt:state.start,finishProviderAttempt:state.end,skipProviderAttempt:state.skip}));

const config:UrbanNewsConfig={discoveryEnabled:false,draftingEnabled:true,provider:'openai',model:'gpt-4.1-mini',dailyDraftLimit:5,dailyDiscoveryLimit:96,termsConfirmed:true};
const scheduled:NewsDraftAuthorization={configRevision:1,provider:'openai',model:'gpt-4.1-mini',mode:'scheduled'};
const item:UrbanNewsItem={id:'a1111111-1111-4111-8111-111111111111',revision:2,liveRevision:null,draftHash:'h',stage:'discovered',createdAt:'2026-12-03T08:00:00Z',updatedAt:'2026-12-03T08:00:00Z',slug:null,publishedAt:null,correctionNote:null,
 draft:{headline:'Album news',dek:'',body:[],category:'music',country:'KE',verification:'attributed',subjectKind:'public_figure',risk:'routine',evidence:[{id:'primary',url:'https://artist.example/announcement',publisher:'Artist',title:'Album',observedAt:'2026-12-03T08:00:00Z',publishedAt:null,excerpt:'The artist has announced a new album in this fixture evidence.',rights:'public_facts',role:'primary',independenceKey:'artist',checked:true}],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Eugine Micah',disclosure:''}};
const written={...item.draft,body:['Written.'],claims:[{text:'Announced.',evidenceIds:['primary']}]};
// Since 3 Dec 2026 a provider is switched on by its saved key's own switch, not a budget flag:
// the fixture mirrors the old "enabled" set onto which keys are on.
let keysOn:Record<string,boolean>={};
const budget=(enabled:Record<string,boolean>)=>(keysOn={qwen:false,gemini:false,openai:true,...enabled},{storageAvailable:true,budget:{monthlyLimitCents:500,reservedCents:0,revision:1,enabledProviders:{qwen:false,gemini:false,openai:true,...enabled}}});

const automation=()=>import('@/lib/server/urban-news-automation');

beforeEach(()=>{
 for(const fn of Object.values(state))fn.mockReset();
 state.configState.mockResolvedValue({config,revision:1});
 state.key.mockImplementation(async(provider:string)=>keysOn[provider]?'fixture-'+provider+'-key':null);
 state.read.mockResolvedValue(null);
 state.reserve.mockResolvedValue({ok:true,state:'prepared',id:'run-1'});
 state.dispatchDraft.mockResolvedValue({ok:true});
 state.finish.mockImplementation(async(_id:string,result:unknown)=>result);
 state.readiness.mockResolvedValue(budget({anthropic:true,gemini:true}));
 state.stats.mockResolvedValue({used:{},backoff:[]});
 let n=0;state.start.mockImplementation(async()=>++n);
 state.end.mockResolvedValue(undefined);state.skip.mockResolvedValue(undefined);
 state.get.mockResolvedValue(structuredClone(item));
 state.save.mockImplementation(async(_id:string,revision:number,draft:unknown)=>({...item,revision:revision+1,stage:'draft',draft}));
 state.hold.mockResolvedValue(item);
});

describe('scheduled drafting failover',()=>{
 it('when the first provider returns 429, the second drafts it and the audit log has both attempts',async()=>{
  const api=await automation();
  state.draft.mockImplementation(async(provider:string)=>{if(provider==='openai')throw Error('provider_rate_limited');return {draft:written,usage:{inputTokens:40,outputTokens:20}}});
  const result=await api.generateUrbanNewsDraft(item.id,2,'scheduled-1','scheduler',scheduled);
  // A fallback provider drafts with its cost-conscious model (FALLBACK_DRAFT_MODELS), never the most expensive one.
  expect(result).toMatchObject({ok:true,state:'complete',drafted:1,provider:'anthropic',model:'claude-sonnet-5-5'});
  expect(result.attempts).toEqual([{provider:'openai',model:'gpt-4.1-mini',outcome:'failed',code:'provider_rate_limited'},{provider:'anthropic',model:'claude-sonnet-5-5',outcome:'succeeded',code:null}]);
  expect(state.start.mock.calls.map(call=>call[0])).toEqual([
   expect.objectContaining({job:'draft',runId:'run-1',candidateId:item.id,provider:'openai',model:'gpt-4.1-mini',reservedCents:50}),
   expect.objectContaining({job:'draft',runId:'run-1',candidateId:item.id,provider:'anthropic',model:'claude-sonnet-5-5',reservedCents:12}),
  ]);
  expect(state.end).toHaveBeenCalledWith(1,'failed','provider_rate_limited',undefined);
  expect(state.end).toHaveBeenCalledWith(2,'succeeded',null,{inputTokens:40,outputTokens:20});
  expect(state.save).toHaveBeenCalledWith(item.id,2,written,'scheduler');
  // The run carries the provider that drafted it and what the whole chain reserved.
  expect(state.finish.mock.calls[0][2]).toEqual({inputTokens:40,outputTokens:20});
  expect(state.finish.mock.calls[0][3]).toEqual({provider:'anthropic',model:'claude-sonnet-5-5',reservedCents:62});
  expect(state.key).toHaveBeenCalledWith('anthropic');
 });
 it('skips a provider at its daily cap without any network call',async()=>{
  const api=await automation();
  state.stats.mockResolvedValue({used:{anthropic:20},backoff:[]});
  state.draft.mockImplementation(async(provider:string)=>{if(provider==='openai')throw Error('provider_unavailable');return {draft:written,usage:{inputTokens:1,outputTokens:1}}});
  const result=await api.generateUrbanNewsDraft(item.id,2,'scheduled-2','scheduler',scheduled);
  expect(result).toMatchObject({ok:true,provider:'gemini'});
  expect(state.draft.mock.calls.map(call=>call[0])).toEqual(['openai','gemini']);
  expect(state.skip).toHaveBeenCalledWith(expect.objectContaining({provider:'anthropic'}),'provider_daily_cap');
  expect(result.attempts?.map(row=>row.outcome)).toEqual(['failed','skipped','succeeded']);
 });
 it('honours the owner’s per-provider cap override, including for the saved provider',async()=>{
  const api=await automation();
  state.readiness.mockResolvedValue({storageAvailable:true,budget:{...budget({anthropic:true}).budget,dailyCaps:{openai:3}}});
  state.stats.mockResolvedValue({used:{openai:3},backoff:[]});
  state.draft.mockResolvedValue({draft:written,usage:{inputTokens:1,outputTokens:1}});
  expect(await api.generateUrbanNewsDraft(item.id,2,'scheduled-3','scheduler',scheduled)).toMatchObject({ok:true,provider:'anthropic'});
  expect(state.draft.mock.calls.map(call=>call[0])).toEqual(['anthropic']);
 });
 it('when every provider fails, ends needs_human with no draft and holds the story for a host',async()=>{
  const api=await automation();
  state.draft.mockRejectedValue(Error('provider_finish_unsafe'));
  const result=await api.generateUrbanNewsDraft(item.id,2,'scheduled-4','scheduler',scheduled);
  expect(result).toMatchObject({ok:false,state:'needs_human',code:'needs_human'});
  expect(state.draft.mock.calls.map(call=>call[0])).toEqual(['openai','anthropic','gemini']);
  expect(state.save).not.toHaveBeenCalled();
  expect(state.hold).toHaveBeenCalledWith(item.id,2,expect.stringContaining('Needs a host'),'scheduler');
 });
 it('stops at a content failure, holds it, and never shops the evidence to another provider',async()=>{
  const api=await automation();
  state.draft.mockRejectedValue(Error('provider_copying_detected'));
  const result=await api.generateUrbanNewsDraft(item.id,2,'scheduled-5','scheduler',scheduled);
  expect(result.ok).toBe(false);
  expect(state.draft).toHaveBeenCalledTimes(1);
  expect(state.save).not.toHaveBeenCalled();
 });
 it('keeps the Release 2 single-provider outcome when no other provider is switched on',async()=>{
  const api=await automation();
  state.readiness.mockResolvedValue(budget({}));
  state.draft.mockRejectedValue(Error('provider_rate_limited'));
  const result=await api.generateUrbanNewsDraft(item.id,2,'scheduled-6','scheduler',scheduled);
  expect(result).toMatchObject({ok:false,state:'failed'});
  expect(result.state).not.toBe('needs_human');
  expect(state.hold).not.toHaveBeenCalled();
  // Capped with nobody to fall back to: blocked, nothing sent.
  state.stats.mockResolvedValue({used:{openai:20},backoff:[]});
  state.draft.mockClear();
  expect(await api.generateUrbanNewsDraft(item.id,2,'scheduled-7','scheduler',scheduled)).toMatchObject({ok:false,state:'blocked',code:'provider_daily_cap'});
  expect(state.draft).not.toHaveBeenCalled();
 });
 it('never fails over a manual request: the owner chose that provider',async()=>{
  const api=await automation();
  state.draft.mockRejectedValue(Error('provider_rate_limited'));
  await api.generateUrbanNewsDraft(item.id,2,'manual-1','owner',{...scheduled,mode:'manual'});
  expect(state.draft).toHaveBeenCalledTimes(1);
  // One attempt, on the owner's provider only, recorded in the ledger so the daily caps count it.
  expect(state.start).toHaveBeenCalledTimes(1);
  expect(state.start).toHaveBeenCalledWith(expect.objectContaining({job:'draft',provider:'openai',model:'gpt-4.1-mini',candidateId:item.id}));
  expect(state.end).toHaveBeenCalledWith(1,'failed','provider_rate_limited');
 });
});

describe('breaking check classification chain',()=>{
 const headlines=[{title:'Khaligraph Jones drops album',publisher:'tuko',publishedAt:'2026-12-03T08:50:00.000Z'}];
 it('walks Groq, Mistral, OpenRouter with their cheap models and returns the first answer',async()=>{
  const api=await automation();
  state.readiness.mockResolvedValue(budget({groq:true,mistral:true,openrouter:true}));
  state.classify.mockImplementation(async(provider:string)=>{if(provider==='groq')throw Error('provider_rate_limited');return {breaking:true,probability:0.9,usage:{inputTokens:30,outputTokens:4}}});
  expect(await api.classifyBreakingWithChain(headlines,{termsConfirmed:true})).toEqual({breaking:true,probability:0.9,provider:'mistral'});
  expect(state.classify.mock.calls.map(call=>[call[0],call[1]])).toEqual([['groq','llama-3.3-70b-versatile'],['mistral','mistral-small-latest']]);
  expect(state.start.mock.calls.map(call=>call[0])).toEqual([expect.objectContaining({job:'classification',provider:'groq',reservedCents:1}),expect.objectContaining({job:'classification',provider:'mistral'})]);
 });
 it('gives no opinion (heuristic only) without a switched-on key, or when all fail',async()=>{
  const api=await automation();
  state.readiness.mockResolvedValue(budget({}));
  expect(await api.classifyBreakingWithChain(headlines,{termsConfirmed:true})).toBeNull();
  expect(state.classify).not.toHaveBeenCalled();
  state.readiness.mockResolvedValue(budget({groq:true}));
  state.classify.mockRejectedValue(Error('provider_unavailable'));
  expect(await api.classifyBreakingWithChain(headlines,{termsConfirmed:true})).toBeNull();
 });
});
