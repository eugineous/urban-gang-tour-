import {enrichEvidence,findSourceImage} from './news-engine/source-image';
import {budgetAllows,chainModel,CLASSIFICATION_RESERVE_CENTS,PROVIDER_CHAINS,providerDailyCap,reserveNewsDraftCents,type ProviderJob} from './urban-news-budget';
import {type NewsConfigState,type NewsDraftAuthorization,type NewsJobResult,type UrbanNewsBudget,type UrbanNewsConfig,type UrbanNewsDraft,type UrbanNewsItem} from '@/lib/shared/urban-news';
import {getUrbanNewsItem,saveUrbanNewsDraft,holdUrbanNews,ingestUrbanNewsCandidates,releaseApprovedUrbanNews,publishScheduledChartBrief} from './urban-news-store';
import {chartEditionConfig,matchesNewsSelection,pausedUrbanNewsProviders,getUrbanNewsProviderStatus,getUrbanNewsConfigState,getUrbanNewsConfig,getUrbanNewsProviderKey,reserveUrbanNewsRun,readUrbanNewsRun,dispatchUrbanNewsDraftRun,dispatchUrbanNewsRun,finishUrbanNewsRun,newsRunFingerprint,safeNewsError,claimUrbanNewsLease,heartbeatUrbanNewsLease,releaseUrbanNewsLease,providerAttemptStats,startProviderAttempt,finishProviderAttempt,skipProviderAttempt,type ProviderAttemptStats} from './urban-news-secrets';
import {classifyBreakingHeadlines,draftFromEvidence,fetchDiscoveredNews,fetchKenyaMusicLead,hasDraftEvidence,type BreakingClassification,type BreakingHeadline} from './urban-news-providers';
import {runProviderChain,type ChainCandidate,type ChainFailure,type ChainSuccess} from './news-engine/failover';
import {cachedBreakingOpinion,rememberBreakingOpinion,type BreakingModelOpinion} from './news-engine/breaking';
import {chooseDiscoveryCountry,listReadyMarketDrafts} from '@/lib/server/urban-news-market-queue';
import {discoverMarketSources,fetchKenyaChartBackup,eligibleGlobalNewsLead} from '@/lib/server/urban-news-market-sources';
import {hasDb} from './db';
import {pingNewsStories} from './indexnow';
import {runNewsEngine,type EngineRunResult} from './news-engine/run';
import {finishEngineRun,startEngineRun} from './news-events';
import {ENGINE_DRAFT_MODELS,type EngineProvider} from './news-engine/provider-catalog';
export {getUrbanNewsConfigState,getUrbanNewsConfig,saveUrbanNewsConfig,getUrbanNewsProviderStatus,saveUrbanNewsBudget} from './urban-news-secrets';

function identity(requestId:string,actor:string){if(typeof requestId!=='string'||!requestId.trim()||requestId.length>120||typeof actor!=='string'||!actor.trim()||actor.length>100)throw Error('invalid_news_request');return actor+'\0'+requestId}
const blocked=(code:string):NewsJobResult=>({ok:false,state:'blocked',code});
function failure(error:unknown):NewsJobResult{const code=safeNewsError(error);return {ok:false,state:['provider_timeout','provider_unavailable','news_storage_unavailable'].includes(code)?'unknown':'failed',code}}
function terminal(run:NewsJobResult|null){return run&&run.state!=='prepared'?run:null}

/** A single bounded discovery request; provider metadata is never checked evidence. */
export async function discoverUrbanNews(requestId:string,actor:string):Promise<NewsJobResult>{
 const request=identity(requestId,actor),config=await getUrbanNewsConfig();
 const fingerprint=newsRunFingerprint({kind:'discovery',version:1});
 const replay=terminal(await readUrbanNewsRun('discovery',request,fingerprint));
 if(replay)return replay;
 const run=await reserveUrbanNewsRun('discovery',request,fingerprint,config.dailyDiscoveryLimit);
 if(run.state!=='prepared')return run;
 const id=run.id!;
 if(!await dispatchUrbanNewsRun(id))return {ok:false,state:'unknown',code:'provider_outcome_unknown',id};
 const target=config.dailyMarketTarget??5;
 const marketRequest=chooseDiscoveryCountry(Math.floor(Date.now()/900_000),target)
  .catch(()=>{throw Error('news_storage_unavailable')}).then(country=>discoverMarketSources(country,target));
 const [chart,headlines,market]=await Promise.allSettled([
  fetchKenyaMusicLead().catch(()=>fetchKenyaChartBackup()),fetchDiscoveredNews(),marketRequest
 ]);
 const marketItems=market.status==='fulfilled'?market.value.slice(0,Math.min(5,target)):[];
 if(chart.status==='rejected'&&headlines.status==='rejected'&&!marketItems.length){
  const storageFailure=market.status==='rejected'&&safeNewsError(market.reason)==='news_storage_unavailable';
  return finishUrbanNewsRun(id,failure(storageFailure?market.reason:headlines.reason));
 }
 const found=chart.status==='fulfilled'?[chart.value]:[];
 found.push(...marketItems);
 if(headlines.status==='fulfilled')found.push(...headlines.value.filter(eligibleGlobalNewsLead).slice(0,2));
 let imported;
 try{imported=await ingestUrbanNewsCandidates(found,id)}
 catch(error){
  const code=error instanceof Error&&error.message==='news_capacity_reached'?'news_capacity_reached':'news_storage_unavailable';
  return finishUrbanNewsRun(id,failure(Error(code)));
 }
 return finishUrbanNewsRun(id,{ok:true,state:'complete',...imported});
}

/** Model text can only produce a new private revision; it has no approval authority. */
export async function generateUrbanNewsDraft(id:string,expectedRevision:number,requestId:string,actor:string,authorization:NewsDraftAuthorization):Promise<NewsJobResult>{
 const request=identity(requestId,actor);if(!/^[a-f0-9-]{36}$/i.test(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)throw Error('invalid_news_revision');
 const fingerprint=newsRunFingerprint({kind:'draft',id,revision:expectedRevision,version:1}),replay=terminal(await readUrbanNewsRun('draft',request,fingerprint,authorization?.mode==='scheduled'));if(replay)return replay;
 const current=await getUrbanNewsConfigState(),config=current.config;
 if(!matchesNewsSelection(current,authorization))return blocked('news_config_changed');
 // Scheduled (autonomous) drafting no longer waits for the terms tick (owner decision, 3 Dec 2026); manual drafts still do.
 if(!config.termsConfirmed&&authorization?.mode!=='scheduled')return blocked('news_terms_required');
 const key=await getUrbanNewsProviderKey(authorization.provider);if(!key)return blocked('news_key_unavailable');const item=await getUrbanNewsItem(id);if(!item)return blocked('news_item_unavailable');if(item.revision!==expectedRevision)throw Error('news_conflict');if(!hasDraftEvidence(item.draft))return blocked('insufficient_evidence');
 const run=await reserveUrbanNewsRun('draft',request,fingerprint,config.dailyDraftLimit,authorization.provider);if(run.state!=='prepared')return run;
 const dispatch=await dispatchUrbanNewsDraftRun(run.id!,authorization);if(!dispatch.ok)return dispatch.code==='provider_outcome_unknown'?{ok:false,state:'unknown',code:dispatch.code,id:run.id}:{...blocked(dispatch.code),id:run.id};
 // Scheduled drafts walk the provider chain (Release 5). A manual request keeps exactly the provider the owner chose.
 if(authorization.mode==='scheduled')return draftWithFailover(run.id!,item,actor,authorization,key,config.voice);
 // Manual drafts are real provider requests too: they go in the attempts ledger so the per-provider daily caps count them.
 let attempt:number|null=null;
 // The ledger is bookkeeping: its failure never blocks or fails the owner's draft.
 const ledger=<T>(write:()=>Promise<T>)=>Promise.resolve().then(write).catch(()=>null);
 try{attempt=await ledger(()=>startProviderAttempt({job:'draft',runId:run.id,candidateId:id,provider:authorization.provider,model:authorization.model,reservedCents:Math.min(500,reserveNewsDraftCents(authorization.provider,authorization.model))}));
  const generated=await draftFromEvidence(authorization.provider,authorization.model,key,item.draft,config.voice).catch(async error=>{await ledger(()=>finishProviderAttempt(attempt,'failed',safeNewsError(error)));throw error});
  await ledger(()=>finishProviderAttempt(attempt,'succeeded',null,generated.usage));const saved=await saveUrbanNewsDraft(id,expectedRevision,generated.draft,actor);if(saved.liveRevision===null&&(saved.draft.risk!=='routine'||saved.draft.verification==='developing'||saved.draft.subjectKind==='unknown'))await holdUrbanNews(id,saved.revision,'Generated draft requires additional editorial verification.',actor);return await finishUrbanNewsRun(run.id!,{ok:true,state:'complete',drafted:1},generated.usage)}catch(error){const result=failure(error);if(item.liveRevision===null&&['provider_output_invalid','provider_evidence_invalid','provider_copying_detected','provider_finish_unsafe'].includes(result.code||''))await holdUrbanNews(id,expectedRevision,result.code!,actor).catch(()=>{});return await finishUrbanNewsRun(run.id!,result)}
}

const CONTENT_HOLD_CODES=['provider_output_invalid','provider_evidence_invalid','provider_copying_detected','provider_finish_unsafe'];
type ChainContext={budget:UrbanNewsBudget|null;stats:ProviderAttemptStats};
async function chainContext():Promise<ChainContext>{
 const [readiness,stats]=await Promise.all([Promise.resolve().then(()=>getUrbanNewsProviderStatus()).catch(()=>null),providerAttemptStats()]);
 return {budget:readiness?.budget??null,stats};
}
/** Why a provider must be passed over without a request, or null when it may be tried. */
function skipReason(provider:EngineProvider,context:ChainContext,reservedCents:number,plannedCents:number):string|null{
 if((context.stats.used[provider]??0)>=providerDailyCap(context.budget,provider))return 'provider_daily_cap';
 if(context.stats.backoff.includes(provider))return 'provider_backoff';
 if(context.budget&&!budgetAllows(context.budget.reservedCents+plannedCents,reservedCents,context.budget.monthlyLimitCents))return 'monthly_budget_exhausted';
 return null;
}
/** Enabled providers with a key for a job, in chain order, each marked with any skip reason. */
async function chainCandidates(job:ProviderJob,exclude:EngineProvider|null,context:ChainContext,keys:Map<EngineProvider,string>):Promise<ChainCandidate[]>{
 const budget=context.budget;
 if(!budget)return [];
 const out:ChainCandidate[]=[];let planned=0;
 for(const provider of PROVIDER_CHAINS[job] as readonly EngineProvider[]){
  // The key's own on/off switch decides (getUrbanNewsProviderKey returns null when it is off).
  if(provider===exclude)continue;
  const key=await getUrbanNewsProviderKey(provider).catch(()=>null);
  if(!key)continue;
  keys.set(provider,key);
  const model=chainModel(provider,job),reservedCents=job==='classification'?CLASSIFICATION_RESERVE_CENTS:reserveNewsDraftCents(provider,model);
  const skip=skipReason(provider,context,reservedCents,planned);
  if(!skip)planned+=reservedCents;
  out.push({provider,model,reservedCents,skip});
 }
 return out;
}
const reasonLog=(line:string)=>console.warn(line);

/**
 * Scheduled drafting with provider failover inside one durable run. The saved
 * provider goes first (skipped without a request when it hit its daily cap);
 * on provider_finish_unsafe, 429 or 5xx the next enabled provider in
 * PROVIDER_CHAINS.drafting with a key, under its cap and inside the monthly
 * budget is tried. Every try is in the attempts ledger. When two or more
 * providers were in play and all failed, the story is held for a host and the
 * job ends 'needs_human' with no draft saved.
 */
async function draftWithFailover(runId:string,item:UrbanNewsItem,actor:string,authorization:NewsDraftAuthorization,primaryKey:string,voice?:string):Promise<NewsJobResult>{
 const keys=new Map<EngineProvider,string>([[authorization.provider,primaryKey]]);
 let context:ChainContext|null=null;
 const getContext=async()=>context??=await chainContext();
 let chain:ChainSuccess<UrbanNewsDraft>|ChainFailure;
 try{
  const {stats,budget}=await getContext();
  const primaryCap=(stats.used[authorization.provider]??0)>=providerDailyCap(budget,authorization.provider);
  chain=await runProviderChain<UrbanNewsDraft>(
   {provider:authorization.provider,model:authorization.model,reservedCents:reserveNewsDraftCents(authorization.provider,authorization.model),skip:primaryCap?'provider_daily_cap':null},
   async()=>chainCandidates('drafting',authorization.provider,await getContext(),keys),
   {
    start:candidate=>startProviderAttempt({job:'draft',runId,candidateId:item.id,provider:candidate.provider,model:candidate.model,reservedCents:candidate.reservedCents}),
    finish:(id,outcome,code,usage)=>finishProviderAttempt(id,outcome,code,usage),
    skip:(candidate,reason)=>skipProviderAttempt({job:'draft',runId,candidateId:item.id,provider:candidate.provider,model:candidate.model},reason),
    call:async candidate=>{const generated=await draftFromEvidence(candidate.provider,candidate.model,keys.get(candidate.provider)??'',item.draft,voice);return {value:generated.draft,usage:generated.usage}},
    log:reasonLog,
   });
 }catch(error){return finishUrbanNewsRun(runId,failure(error))}
 const charge=(provider:EngineProvider,model:string)=>chain.reservedCents>0?{provider,model,reservedCents:Math.min(500,chain.reservedCents)}:undefined;
 if(chain.ok){
  const saved=await saveUrbanNewsDraft(item.id,item.revision,chain.value,actor);
  if(saved.liveRevision===null&&(saved.draft.risk!=='routine'||saved.draft.verification==='developing'||saved.draft.subjectKind==='unknown'))await holdUrbanNews(item.id,saved.revision,'Generated draft requires additional editorial verification.',actor);
  return await finishUrbanNewsRun(runId,{ok:true,state:'complete',drafted:1,provider:chain.provider,model:chain.model,attempts:chain.attempts},chain.usage,charge(chain.provider,chain.model));
 }
 const last=[...chain.attempts].reverse().find(row=>row.outcome!=='skipped');
 const lastCharge=last?charge(last.provider as EngineProvider,last.model):undefined;
 const tried=chain.attempts.filter(row=>row.outcome!=='skipped').length;
 if(chain.exhausted&&chain.attempts.length>=2){
  reasonLog(`[urban-news] every provider failed for ${item.id}: `+chain.attempts.map(row=>row.provider+'='+row.code).join(', '));
  if(item.liveRevision===null)await holdUrbanNews(item.id,item.revision,'Needs a host: every AI writing provider failed or was skipped ('+chain.attempts.map(row=>row.provider+' '+row.code).join(', ')+').',actor).catch(()=>{});
  return await finishUrbanNewsRun(runId,{ok:false,state:'needs_human',code:'needs_human',attempts:chain.attempts},undefined,lastCharge);
 }
 if(!tried){
  // The only provider was capped: nothing was sent.
  const code=chain.attempts[0]?.code==='provider_daily_cap'?'provider_daily_cap':'provider_backoff';
  const finished=await finishUrbanNewsRun(runId,{ok:false,state:'failed',code,attempts:chain.attempts});
  return {...finished,ok:false,state:'blocked',code};
 }
 // One provider and it failed, or a content failure stopped the chain: the Release 2 behaviour.
 const result=failure(chain.error);
 if(item.liveRevision===null&&CONTENT_HOLD_CODES.includes(result.code||''))await holdUrbanNews(item.id,item.revision,result.code!,actor).catch(()=>{});
 return await finishUrbanNewsRun(runId,{...result,attempts:chain.attempts},undefined,lastCharge);
}

/**
 * The optional cheap-model breaking check for the news engine: the
 * classification chain (Groq, Mistral, OpenRouter), only on a consented desk,
 * only providers switched on with a key, caps and the monthly budget applied.
 * Returns null (heuristic only) when no provider can answer.
 */
export async function classifyBreakingWithChain(headlines:BreakingHeadline[],config:Pick<UrbanNewsConfig,'termsConfirmed'>):Promise<BreakingModelOpinion|null>{
 if(!headlines.length)return null;
 const keys=new Map<EngineProvider,string>();
 const context=await chainContext();
 const chain=await runProviderChain<BreakingClassification>(null,()=>chainCandidates('classification',null,context,keys),{
  start:candidate=>startProviderAttempt({job:'classification',provider:candidate.provider,model:candidate.model,reservedCents:candidate.reservedCents}),
  finish:(id,outcome,code,usage)=>finishProviderAttempt(id,outcome,code,usage),
  skip:(candidate,reason)=>skipProviderAttempt({job:'classification',provider:candidate.provider,model:candidate.model},reason),
  call:async candidate=>{const value=await classifyBreakingHeadlines(candidate.provider,candidate.model,keys.get(candidate.provider)??'',headlines);return {value,usage:value.usage}},
  log:reasonLog,
 });
 return chain.ok?{breaking:chain.value.breaking,probability:chain.value.probability,provider:chain.provider}:null;
}

function draftable(item:UrbanNewsItem){
 return (item.stage==='discovered'||item.stage==='draft'&&item.draft.claims.length===0)&&hasDraftEvidence(item.draft);
}

async function scheduledDrafts(snapshot:NewsConfigState,window:number):Promise<NewsJobResult|null>{
 const {config}=snapshot;
 let providers=[...new Set([config.provider,...(config.parallelProviders??[])])];
 // Parallel providers may be any of the Release 2 drafting providers, not only the original four.
 const modelFor=(provider:typeof config.provider)=>provider===config.provider?config.model:ENGINE_DRAFT_MODELS[provider as EngineProvider]?.[0]??'';
 const parallel=providers.length>1;
 if(parallel){
  const readiness=await getUrbanNewsProviderStatus();
  if(!readiness.storageAvailable||!readiness.budget)return blocked('news_storage_unavailable');
  const budget=readiness.budget;
  providers=providers.filter(provider=>(readiness.providers as Partial<Record<string,{configured:boolean}>>)[provider]?.configured===true&&!!modelFor(provider));
  if(!providers.length)return blocked('news_key_unavailable');
  providers=providers.filter(provider=>budgetAllows(budget.reservedCents,reserveNewsDraftCents(provider,modelFor(provider)),budget.monthlyLimitCents));
  if(!providers.length)return blocked('monthly_budget_exhausted');
  const paused=await pausedUrbanNewsProviders();
  providers=providers.filter(provider=>!paused.includes(null)&&!paused.includes(provider));
  if(!providers.length)return blocked('provider_backoff');
 }
 const items=await listReadyMarketDrafts(config.dailyMarketTarget??5,providers.length);
 const candidates=items.filter(draftable).slice(0,providers.length);
 if(!candidates.length)return null;
 const results=await Promise.allSettled(candidates.map((item,index)=>{
  const provider=providers[index];
  const model=modelFor(provider);
  const request=parallel?'scheduled-draft-'+window+'-'+provider:'scheduled-draft-'+window;
  return generateUrbanNewsDraft(item.id,item.revision,request,'scheduler',{provider,model,mode:'scheduled',configRevision:snapshot.revision});
 }));
 const jobs=results.map(result=>result.status==='fulfilled'?result.value:failure(result.reason));
 if(jobs.length===1)return jobs[0];
 const failed=jobs.find(job=>!job.ok);
 return {...(failed??{ok:true,state:'complete' as const}),drafted:jobs.reduce((sum,job)=>sum+(job.drafted??0),0)};
}

/** Lease and heartbeat fence overlapping cron invocations. Each model gets a distinct story revision. */
export async function runUrbanNewsAutomation():Promise<NewsJobResult>{
 if(process.env.URBAN_NEWS_ENABLED!=='true')return blocked('news_mode_disabled');
 const lease=await claimUrbanNewsLease();
 if(!lease)return {ok:false,state:'processing',code:'news_job_busy'};
 // C4 run log: every pass that holds the lease is recorded (state and counts only).
 const runId=await startEngineRun();
 const outcome=await leasedAutomationPass(lease);
 await finishEngineRun(runId,outcome.ok?outcome.state:outcome.code??outcome.state,engineRunCounts(outcome));
 return outcome;
}

/** Counts for urban_news_engine_runs: the job totals plus the engine pass's own counters (never text). */
export function engineRunCounts(outcome:NewsJobResult):Record<string,unknown>{
 const engine=(outcome as NewsJobResult&{engine?:Partial<EngineRunResult>&{code?:string}}).engine;
 const counts:Record<string,unknown>={ok:outcome.ok,state:outcome.state,...(outcome.code?{code:outcome.code}:{}),released:outcome.released??0,automaticPublished:outcome.automaticPublished??0,drafted:outcome.drafted??0,added:outcome.added??0};
 if(engine)for(const [key,value] of Object.entries(engine)){
  if(key==='reasons'&&value&&typeof value==='object'){for(const [reason,n] of Object.entries(value as Record<string,number>))counts['why_'+reason]=n;continue}
  counts['engine_'+key]=value;
 }
 return counts;
}

async function leasedAutomationPass(lease:string):Promise<NewsJobResult>{
 // Every story this run makes live (scheduled releases, chart briefs, engine
 // stories) is sent to IndexNow once, after the lease is released.
 const liveSlugs:string[]=[];
 const published=(slug:string)=>{if(slug)liveSlugs.push(slug)};
 try{
  const snapshot=await chartEditionConfig(),config=snapshot.config;
  if(!await heartbeatUrbanNewsLease(lease))return blocked('news_lease_lost');
  const {released,slugs:releasedSlugs}=await releaseApprovedUrbanNews(5);
  for(const slug of releasedSlugs??[])published(slug);
  const window=Math.floor(Date.now()/900_000);
  let discovered:NewsJobResult={ok:true,state:'complete'};
  if(config.discoveryEnabled)discovered=await discoverUrbanNews('scheduled-discovery-'+window,'scheduler');
  let automaticPublished=0,chartFailure:NewsJobResult|null=null;
  if(config.automaticChartBriefs){
   try{automaticPublished=await publishScheduledChartBrief(snapshot.revision,lease,window,published)}
   catch(error){chartFailure=failure(error)}
  }
  // Release 2 news engine: corroborated multi-source stories all day. Its own
  // failure never blocks chart briefs, releases or the private drafting lane.
  let engine:EngineRunResult|{ok:false;code:string}|null=null;
  if(hasDb()){
   if(!await heartbeatUrbanNewsLease(lease))return blocked('news_lease_lost');
   engine=await runNewsEngine(snapshot,lease,window,{
    generateDraft:generateUrbanNewsDraft,
    hasProviderKey:async provider=>!!await getUrbanNewsProviderKey(provider),
    heartbeat:()=>heartbeatUrbanNewsLease(lease),
    findSourceImage,
    enrichEvidence,
    classifyBreaking:headlines=>classifyBreakingWithChain(headlines,config),
    breakingOpinionCache:{get:cachedBreakingOpinion,set:rememberBreakingOpinion},
    onPublished:published,
   }).catch(error=>({ok:false as const,code:safeNewsError(error)}));
  }
  const withEngine=(result:NewsJobResult):NewsJobResult=>engine?{...result,engine} as NewsJobResult:result;
  if(config.draftingEnabled&&config.termsConfirmed){
   if(!await heartbeatUrbanNewsLease(lease))return blocked('news_lease_lost');
   const generated=await scheduledDrafts(snapshot,window);
   if(generated)return withEngine({...(generated.ok&&chartFailure?chartFailure:generated),drafted:generated.drafted,added:discovered.added,duplicates:discovered.duplicates,released,automaticPublished});
  }
  return withEngine({...discovered,...(chartFailure??{}),released,automaticPublished});
 }catch(error){return failure(error)}finally{
  await releaseUrbanNewsLease(lease).catch(()=>{});
  // pingNewsStories never throws; the 4s timeout bounds it.
  if(liveSlugs.length)await Promise.resolve().then(()=>pingNewsStories([...new Set(liveSlugs)])).catch(()=>{});
 }
}
