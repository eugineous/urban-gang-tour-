import {getMarketCoverageToday} from '@/lib/server/urban-news-market-queue';
import {candidateProvidersForKey,ENGINE_PROVIDERS,forbiddenProviderKey,isEngineProvider,validEngineProviderKey,type EngineProvider} from '@/lib/server/news-engine/provider-catalog';
import {getEngineSettings,saveEngineSettings} from '@/lib/server/news-engine/store';
import {newsHostForEmail} from '@/lib/server/news-hosts';
import {validProviderDailyCaps} from '@/lib/server/urban-news-budget';
import {NextResponse,after} from 'next/server';
import {pingNewsStories} from '@/lib/server/indexnow';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {verifyAdminSession,hasPerm,isSuperAdmin,adminActor} from '@/lib/server/session';
import {requireOrigin} from '@/lib/server/origin';
import {rateLimit,clientIp} from '@/lib/server/ratelimit';
import {readJsonObject} from '@/lib/server/json-body';
import {getUrbanNewsOverview,getUrbanNewsItem,createUrbanNewsCandidate,saveUrbanNewsDraft,publishUrbanNews,holdUrbanNews,retractUrbanNews,clearUrbanNewsBreaking} from '@/lib/server/urban-news-store';
import {getUrbanNewsProviderStatus,getUrbanNewsConfigState,saveUrbanNewsConfig,discoverUrbanNews,generateUrbanNewsDraft,saveUrbanNewsBudget} from '@/lib/server/urban-news-automation';
import {fetchKenyaChartBackup} from '@/lib/server/urban-news-market-sources';
import {fetchKenyaMusicLead,checkNewsProviderModel,checkProviderKey,resolveKeyProvider} from '@/lib/server/urban-news-providers';
import {activateUrbanNewsDesk,getUrbanNewsProviderKey,storedUrbanNewsProviderKey,setUrbanNewsProviderKeyActive,urbanNewsKeySwitches,saveUrbanNewsProviderKey,deleteUrbanNewsProviderKey,listProviderAttempts} from '@/lib/server/urban-news-secrets';
import {NEWS_CATEGORIES,type NewsStage,type NewsProvider,type UrbanNewsDraft,type UrbanNewsConfig,type NewsPublication,type NewsProviderReadiness} from '@/lib/shared/urban-news';
import {keyLastFour} from '@/lib/shared/news-provider-key';
import {breakingStoryUrl,publicBreaking,readBreakingSetting} from '@/app/api/site-data/breaking/flag';
import {approveBreakingProposal,listBreakingProposals,rejectBreakingProposal,validApproverId,type BreakingProposal} from '@/lib/server/news-engine/breaking';
import {sendBreakingPush} from '@/lib/server/push';
import {NEWS_AUTHORS,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';

export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v:Record<string,unknown>,allowed:readonly string[])=>Object.keys(v).every(k=>allowed.includes(k));
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const revision=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const requestId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(v);
const provider=(v:unknown):v is EngineProvider=>isEngineProvider(v);
const stages=['discovered','draft','review','approved','live','held','retracted','archived','all'];
const actions={'key.toggle':['provider','active'],'desk.start':['expectedConfigRevision','expectedBudgetRevision','termsConfirmed','dailyPublicationLimit'],'key.check':['provider','model'],'chart.prepare':['requestId'],create:['candidate','requestId'],save:['id','expectedRevision','draft'],publish:['publication'],hold:['id','expectedRevision','reason'],retract:['id','expectedRevision','reason'],discover:['requestId'],generate:['id','expectedRevision','requestId','expectedConfigRevision','provider','model'],'config.save':['config','expectedConfigRevision'],'key.save':['provider','key'],'engine.save':['settings','expectedRevision'],'key.delete':['provider'],'budget.save':['budget','expectedBudgetRevision'],'breaking.clear':[],'breaking.approve':['id','host'],'breaking.reject':['id']} as const;
// breaking.approve and breaking.reject have their own gate (see decideBreaking): the owner or a configured host, with an individual identity.
const ownerActions=new Set(['key.toggle','engine.save','desk.start','key.check','chart.prepare','publish','retract','config.save','key.save','key.delete','budget.save','breaking.clear']);
async function access(req:Request){
 if(!await verifyAdminSession(req))return reply({error:'unauthorized'},401);
 if(!hasPerm(req,'content'))return reply({error:'forbidden'},403);
 return null;
}
function safeConfig(c:UrbanNewsConfig):UrbanNewsConfig{
 return {discoveryEnabled:c.discoveryEnabled===true,draftingEnabled:c.draftingEnabled===true,provider:isEngineProvider(c.provider)?c.provider:'gemini',model:String(c.model||'').slice(0,100),dailyDraftLimit:Number(c.dailyDraftLimit),dailyDiscoveryLimit:Number(c.dailyDiscoveryLimit),termsConfirmed:c.termsConfirmed===true,...(Array.isArray(c.parallelProviders)?{parallelProviders:c.parallelProviders.filter(provider)}:{}),...(typeof c.voice==='string'?{voice:c.voice.slice(0,1000)}:{}),...(typeof c.automaticChartBriefs==='boolean'?{automaticChartBriefs:c.automaticChartBriefs}:{}),...(Number.isInteger(c.dailyPublicationLimit)?{dailyPublicationLimit:c.dailyPublicationLimit}:{}),...(Number.isInteger(c.dailyMarketTarget)?{dailyMarketTarget:c.dailyMarketTarget}:{})};
}
function safeReadiness(p:NewsProviderReadiness):NewsProviderReadiness{
 const rows=p.providers as Partial<Record<EngineProvider,{configured:boolean;keySource:string}>>|undefined;
 const item=(key:EngineProvider)=>({configured:rows?.[key]?.configured===true,keySource:(['managed','environment'].includes(String(rows?.[key]?.keySource))?rows![key]!.keySource:'none') as 'managed'|'environment'|'none'});
 const enabled=p.budget?.enabledProviders as Partial<Record<EngineProvider,boolean>>|undefined;
 const number=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:0;
 const last=p.lastRun;
 // Owner overrides of the per-provider daily attempt caps: known providers, whole numbers 0-1000 only.
 const caps=p.budget?.dailyCaps&&validProviderDailyCaps(p.budget.dailyCaps)?p.budget.dailyCaps:null;
 return {storageAvailable:p.storageAvailable===true,providers:Object.fromEntries(ENGINE_PROVIDERS.map(key=>[key,item(key)])) as NewsProviderReadiness['providers'],discoveryAvailable:p.discoveryAvailable===true,draftsUsedToday:number(p.draftsUsedToday),discoveriesUsedToday:number(p.discoveriesUsedToday),budget:p.budget?{monthlyLimitCents:number(p.budget.monthlyLimitCents),reservedCents:number(p.budget.reservedCents),revision:number(p.budget.revision),enabledProviders:Object.fromEntries(ENGINE_PROVIDERS.map(key=>[key,enabled?.[key]===true])) as Record<NewsProvider,boolean>,...(caps?{dailyCaps:{...caps}}:{})}:undefined,lastRun:last&&typeof last.at==='string'&&Number.isFinite(Date.parse(last.at))?{at:last.at,state:String(last.state).slice(0,40),code:typeof last.code==='string'&&/^[a-z0-9_]{1,80}$/.test(last.code)?last.code:null}:null};
}
function failure(error:unknown){
 const code=error instanceof Error?error.message:'';
 if(['provider_auth_rejected','provider_rate_limited','news_key_unavailable','news_model_not_listed','provider_unavailable','provider_timeout'].includes(code))return reply({error:code},422);
 if(code==='news_not_found')return reply({error:code},404);
 if(code==='news_conflict'||code==='news_capacity_reached'||code==='news_config_changed')return reply({error:code},409);
 if(code.startsWith('invalid_news_'))return reply({error:'invalid_news_request'},400);
 const review=['news_correction_note_required','news_evidence_required','news_review_checks_required','news_risk_review_required','news_sensitive_notes_required','news_claim_evidence_required','news_independent_sources_required','news_image_rights_required','news_editorial_exclusion','news_incomplete_draft'];
 if(review.includes(code))return reply({error:code},422);
 return reply({error:'newsroom_unavailable'},503);
}

/**
 * Release 5 breaking proposals (lib/server/news-engine/breaking.ts). The engine
 * proposes; only a host's approval here raises the public banner, recorded with
 * the acting admin's user id and the host the server linked that session to.
 * Who may decide, and in whose name the push goes, comes from the session
 * (lib/server/news-hosts.ts), never from the request body:
 *  - an individual identity is required: an access-code session ('admin'),
 *    scheduler or automated actor gets 403 breaking_approver_required;
 *  - until the owner confirms that newsroom staff may decide, only the owner
 *    (super_admin) or an admin whose email URBAN_NEWS_HOST_EMAILS links to a host
 *    may approve or reject (403 breaking_host_required otherwise);
 *  - the public push is sent only when the session is a linked host, in that
 *    host's name; otherwise the banner is set and push is {sent:false,reason:'not_host'}.
 */
const BREAKING_FAILURES:Record<string,readonly [string,number]>={invalid_breaking_request:['invalid_news_request',400],proposal_not_found:['breaking_not_found',404],proposal_decided:['breaking_already_decided',409],proposal_expired:['breaking_expired',409],story_not_live:['breaking_story_not_live',409],banner_in_use:['breaking_banner_in_use',409]};
/** The host this session is (null when none), and whether it may decide breaking proposals at all. */
function breakingAuthority(req:Request){
 const actor=adminActor(req);
 const identified=validApproverId(actor)&&actor.includes('@');
 const host=identified?newsHostForEmail(actor):null;
 return {actor,identified,host,canDecide:identified&&(host!==null||isSuperAdmin(req))};
}
const decisionFailure=(code:unknown)=>{const [error,status]=BREAKING_FAILURES[String(code)]??['newsroom_unavailable',503];return reply({error},status)};
const HOSTS=Object.keys(NEWS_AUTHORS) as NewsAuthorSlug[];
const isHost=(v:unknown):v is NewsAuthorSlug=>typeof v==='string'&&(HOSTS as string[]).includes(v);
/** Batches sent inside the approval request (sendBreakingPush delivers one resumable batch per call). */
const PUSH_BATCHES=5;
const iso=(v:unknown)=>{const at=typeof v==='string'||v instanceof Date?new Date(v).getTime():NaN;return Number.isFinite(at)?new Date(at).toISOString():null};
const plain=(v:unknown,max:number)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const EDITIONS=['kenya','east-africa','global'];
/** Only what the desk shows; candidate ids, signals detail and decision metadata stay server-side. */
function safeProposal(value:BreakingProposal){
 if(!object(value)||!identifier(value.id))return null;
 const headline=plain(value.headline,180);if(headline.length<4)return null;
 const story=object(value.story)?value.story:null,signals:Record<string,unknown>=object(value.signals)?value.signals:{};
 const live=story?.live===true,url=live?breakingStoryUrl(story?.href):null;
 const score=typeof value.score==='number'&&Number.isFinite(value.score)?Math.round(Math.min(1,Math.max(0,value.score))*100)/100:null;
 const outlets=Number.isSafeInteger(signals.outletsIn30)&&Number(signals.outletsIn30)>=0?Number(signals.outletsIn30):null;
 const watchlisted=Array.isArray(signals.watchlisted)?signals.watchlisted.map(name=>plain(name,60)).filter(Boolean).slice(0,5):[];
 return {id:value.id,headline,url,live:live&&!!url,edition:EDITIONS.includes(String(value.edition))?String(value.edition):null,score,outlets,watchlisted,status:/^[a-z_]{1,20}$/.test(String(value.status))?String(value.status):'proposed',createdAt:iso(value.createdAt),expiresAt:iso(value.expiresAt)};
}
/** The stored site-wide flag as the desk sees it: the public shape plus who raised or approved it. */
function bannerState(stored:unknown){
 const raw=object(stored)?stored:null;
 return {live:publicBreaking(stored),active:!!raw&&raw.active!==false,source:raw?(raw.source==='news-engine'?'engine':'desk'):null,approvedBy:raw&&typeof raw.approvedBy==='string'&&raw.approvedBy.length<=200?plain(raw.approvedBy,200):null};
}
/**
 * The public push for an approved story, on the session host's authority. A
 * push failure never undoes the banner. An unfinished send (more than
 * PUSH_BATCHES batches, or a later batch refused) reports complete:false; the
 * urban-news cron finishes it (lib/server/news-engine/push-resume.ts).
 */
async function sendApprovedPush(story:{id:string;slug:string;title:string;edition:'kenya'|'east-africa'|'global'},host:NewsAuthorSlug){
 let delivered=0;
 try{
  for(let batch=0;batch<PUSH_BATCHES;batch++){
   const result=await sendBreakingPush({id:story.id,slug:story.slug,title:story.title,edition:story.edition,approvedBy:NEWS_AUTHORS[host].name});
   if(!result.ok){
    if(batch===0)return {sent:false,reason:result.reason};
    // already_sent after a first batch means another request finished it.
    return result.reason==='already_sent'?{sent:true,delivered,complete:true}:{sent:true,delivered,complete:false,reason:result.reason};
   }
   delivered+=result.delivered;
   if(result.done)return {sent:true,delivered,complete:true};
  }
  return {sent:true,delivered,complete:false};
 }catch{return delivered>0?{sent:true,delivered,complete:false}:{sent:false,reason:'push_failed'}}
}

// Content staff read/edit/request drafts; only the owner configures or publishes.
export async function GET(req:Request){
 const denied=await access(req);if(denied)return denied;
 if(!rateLimit('urban-news-read:'+clientIp(req),90,60000))return reply({error:'too_many_requests'},429);
 const params=new URL(req.url).searchParams;
 if(params.get('view')==='engine'&&params.size===1){
  try{
   // `breaking` is the real public banner (the same stored flag readers see), not an engine publication row,
   // so a cleared or desk-raised banner is reported correctly. breakingProposals = open proposals (null if unavailable).
   const [engine,stored,open]=await Promise.all([getEngineSettings(),readBreakingSetting(),listBreakingProposals({limit:100}).then(rows=>rows.length).catch(()=>null)]);
   const live=publicBreaking(stored);
   return reply({ok:true,engine:engine.settings,engineRevision:engine.revision,breaking:live?{headline:live.headline,href:live.url,expiresAt:live.expiresAt}:null,breakingProposals:open});
  }catch(error){return failure(error)}
 }
 // Owner only: the provider attempts ledger (no keys or text are stored), newest first, optionally for one story.
 if(params.get('view')==='provider-attempts'){
  if(!isSuperAdmin(req))return reply({error:'forbidden'},403);
  if([...params.keys()].some(k=>!['view','candidateId','limit'].includes(k)||params.getAll(k).length!==1))return reply({error:'invalid_news_request'},400);
  const candidateId=params.get('candidateId'),limitText=params.get('limit');
  if(candidateId!==null&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(candidateId))return reply({error:'invalid_news_request'},400);
  if(limitText!==null&&(!/^\d{1,3}$/.test(limitText)||Number(limitText)<1||Number(limitText)>200))return reply({error:'invalid_news_request'},400);
  try{return reply({ok:true,attempts:await listProviderAttempts({...(candidateId?{candidateId}:{}),...(limitText?{limit:Number(limitText)}:{})})})}catch(error){return failure(error)}
 }
 if(params.get('view')==='coverage'&&params.size===1){
  try{return reply({ok:true,rows:await getMarketCoverageToday()})}catch(error){return failure(error)}
 }
 // Owner only: which providers hold a key, and its last four characters. Never more of the key.
 if(params.get('view')==='keys'&&params.size===1){
  if(!isSuperAdmin(req))return reply({error:'forbidden'},403);
  try{
   const status=safeReadiness(await getUrbanNewsProviderStatus());
   const switches=await urbanNewsKeySwitches().catch(()=>({} as Partial<Record<string,boolean>>));
   const rows=await Promise.all(ENGINE_PROVIDERS.map(async key=>{
    const row=status.providers[key as NewsProvider]??{configured:false,keySource:'none' as const};
    const active=switches[key]!==false;
    // A key that is switched off still shows its last four characters so the owner knows which one it is.
    const last4=row.configured||!active?keyLastFour(await storedUrbanNewsProviderKey(key).catch(()=>null)):null;
    return [key,{configured:row.configured||!active,keySource:row.keySource,last4,active}] as const;
   }));
   return reply({ok:true,keys:Object.fromEntries(rows)});
  }catch(error){return failure(error)}
 }
 // Content staff: the live banner and the engine's breaking proposals awaiting a host.
 if(params.get('view')==='breaking'&&params.size===1){
  try{
   const [stored,proposals]=await Promise.all([readBreakingSetting(),listBreakingProposals().then(rows=>rows.map(safeProposal).filter(row=>row!==null)).catch(()=>null)]);
   const authority=breakingAuthority(req);
   return reply({ok:true,banner:bannerState(stored),proposals,hosts:HOSTS.map(slug=>({slug,name:NEWS_AUTHORS[slug].name})),canClear:isSuperAdmin(req),you:{host:authority.host,canDecide:authority.canDecide}});
  }catch(error){return failure(error)}
 }
 if([...params.keys()].some(k=>!['id','cursor','q','stage','category'].includes(k)||params.getAll(k).length!==1))return reply({error:'invalid_news_request'},400);
 const id=params.get('id');if(id!==null&&!identifier(id))return reply({error:'invalid_news_request'},400);
 const q=params.get('q')||'',stage=params.get('stage')||'all',category=params.get('category')||'all',cursor=params.get('cursor')||undefined;
 if(q.length>100||/[\u0000-\u001f]/.test(q)||!stages.includes(stage)||category!=='all'&&!(NEWS_CATEGORIES as readonly string[]).includes(category)||cursor&&cursor.length>1000)return reply({error:'invalid_news_request'},400);
 try{
  if(id){const item=await getUrbanNewsItem(id);return item?reply({ok:true,item}):reply({error:'news_not_found'},404)}
  const [overview,config,providers]=await Promise.all([getUrbanNewsOverview(cursor,{q,stage:stage as NewsStage|'all',category:category as typeof NEWS_CATEGORIES[number]|'all'}),getUrbanNewsConfigState(),getUrbanNewsProviderStatus()]);
  return reply({ok:true,...overview,config:safeConfig(config.config),configRevision:config.revision,providers:safeReadiness(providers),canPublish:isSuperAdmin(req),enabled:urbanNewsEnabled()});
 }catch(error){return failure(error)}
}

export async function POST(req:Request){
 const denied=await access(req);if(denied)return denied;
 if(!requireOrigin(req))return reply({error:'bad_origin'},403);
 if(!rateLimit('urban-news-write:'+clientIp(req),30,60000))return reply({error:'too_many_requests'},429);
 const parsed=await readJsonObject(req,96*1024);if(!parsed.ok)return reply({error:parsed.error},parsed.status);
 const body=parsed.value,action=body.action;
 if(typeof action!=='string'||!Object.hasOwn(actions,action))return reply({error:'invalid_news_request'},400);
 if(ownerActions.has(action)&&!isSuperAdmin(req))return reply({error:'forbidden'},403);
 if(!keys(body,['action',...actions[action as keyof typeof actions]]))return reply({error:'invalid_news_request'},400);
 const actor=adminActor(req);
 try{
  if(action==='breaking.clear')return reply({ok:true,...await clearUrbanNewsBreaking(actor)});
  if(action==='breaking.approve'||action==='breaking.reject'){
   if(!identifier(body.id))return reply({error:'invalid_news_request'},400);
   // `host` is optional and only a cross-check: the host is decided from the session, never from the body.
   if(body.host!==undefined&&!isHost(body.host))return reply({error:'invalid_news_request'},400);
   const authority=breakingAuthority(req);
   // An individual identity is required: never the shared access-code session, a scheduler or an automated actor.
   if(!authority.identified)return reply({error:'breaking_approver_required'},403);
   if(!authority.canDecide)return reply({error:'breaking_host_required'},403);
   if(body.host!==undefined&&authority.host&&body.host!==authority.host)return reply({error:'breaking_host_mismatch'},403);
   if(action==='breaking.reject'){
    const rejected=await rejectBreakingProposal(body.id,actor,authority.host);
    return rejected.ok?reply({ok:true,id:rejected.proposalId,rejected:true}):decisionFailure(rejected.code);
   }
   const approval=await approveBreakingProposal(body.id,actor,authority.host);
   if(!approval.ok)return decisionFailure(approval.code);
   const push=authority.host?await sendApprovedPush(approval.story,authority.host):{sent:false,reason:'not_host'};
   return reply({ok:true,id:approval.proposalId,approvedBy:actor,host:authority.host,banner:{headline:approval.flag.headline,url:approval.flag.url,expiresAt:approval.flag.expiresAt},push});
  }
  if(action==='key.check'){
   if(!provider(body.provider)||typeof body.model!=='string'||body.model.length>100)return reply({error:'invalid_news_request'},400);
   const key=await getUrbanNewsProviderKey(body.provider);
   if(!key)return reply({error:'news_key_unavailable'},422);
   const started=Date.now();
   try{
    const access=await checkNewsProviderModel(body.provider,body.model,key,4500);
    return reply({ok:true,access,check:{provider:body.provider,valid:true,modelListed:true,latencyMs:Date.now()-started}});
   }catch(error){
    const code=error instanceof Error?error.message:'';
    if(code==='provider_auth_rejected')return reply({ok:true,check:{provider:body.provider,valid:false,modelListed:false,latencyMs:Date.now()-started}});
    if(code==='news_model_not_listed')return reply({ok:true,check:{provider:body.provider,valid:true,modelListed:false,latencyMs:Date.now()-started}});
    throw error;
   }
  }
  if(action==='engine.save'){
   if(!Number.isSafeInteger(body.expectedRevision)||Number(body.expectedRevision)<0||!object(body.settings))return reply({error:'invalid_news_request'},400);
   const saved=await saveEngineSettings(body.settings,actor,Number(body.expectedRevision));
   return reply({ok:true,engine:saved.settings,engineRevision:saved.revision});
  }
  if(action==='chart.prepare'){
   if(!requestId(body.requestId))return reply({error:'invalid_news_request'},400);
   const source=await fetchKenyaMusicLead().catch(()=>fetchKenyaChartBackup());
   return reply({ok:true,item:await createUrbanNewsCandidate(source,actor,body.requestId)});
  }
  if(action==='create'){
   const c=body.candidate;
   if(!object(c)||!keys(c,['url','title','publisher','country','language'])||!requestId(body.requestId)||typeof c.url!=='string'||typeof c.title!=='string'||typeof c.publisher!=='string'||c.url.length>2048||c.title.length>240||c.publisher.length>120||c.country!==undefined&&typeof c.country!=='string'||c.language!==undefined&&typeof c.language!=='string')return reply({error:'invalid_news_request'},400);
   const item=await createUrbanNewsCandidate({url:c.url,title:c.title,publisher:c.publisher,country:String(c.country||'Global'),language:String(c.language||'English'),observedAt:new Date().toISOString(),provider:'manual'},actor,body.requestId);
   return reply({ok:true,item});
  }
  // POST {action:'key.toggle',provider,active} - owner only. Turns one saved key on or off without deleting it.
  // An off key is never used for drafting, checks or classification; a newly saved key is always on.
  if(action==='key.toggle'){
   if(!provider(body.provider)||typeof body.active!=='boolean'||Object.keys(body).some(k=>!['action','provider','active'].includes(k)))return reply({error:'invalid_news_request'},400);
   if(!await setUrbanNewsProviderKeyActive(body.provider as EngineProvider,body.active,actor))return reply({error:'news_key_unavailable'},404);
   return reply({ok:true,provider:body.provider,active:body.active,providers:safeReadiness(await getUrbanNewsProviderStatus())});
  }
  if(action==='key.save'||action==='key.delete'){
   // key.save accepts provider "auto": the vendor is detected from the key prefix, then by read-only probes.
   if(!provider(body.provider)&&!(action==='key.save'&&body.provider==='auto'))return reply({error:'invalid_news_request'},400);
   let updated,check;
   if(action==='key.save'){
    if(typeof body.key!=='string'||body.key.length<20||body.key.length>4096||/[\s\u0000-\u001f]/.test(body.key))return reply({error:'invalid_news_request'},400);
    // Admin/management keys and malformed vendor prefixes are refused before any network call.
    if(forbiddenProviderKey(body.key))return reply({error:'invalid_news_request'},400);
    let target:EngineProvider;
    if(body.provider==='auto'){
     // A secret is only ever sent to the one vendor its format names, after a shape check.
     // Generic sk- keys (DeepSeek, Qwen, OpenAI) are never probed: the owner picks the provider.
     const candidates=candidateProvidersForKey(body.key);
     if(candidates.length!==1)return reply({error:'news_key_provider_unknown'},422);
     if(!validEngineProviderKey(candidates[0],body.key))return reply({error:'invalid_news_request'},400);
     const resolved=await resolveKeyProvider(body.key).catch(()=>null);
     if(!resolved)return reply({error:'news_key_provider_unknown'},422);
     target=resolved.provider;check=resolved.check;
    }else target=body.provider as EngineProvider;
    if(!validEngineProviderKey(target,body.key))return reply({error:'invalid_news_request'},400);
    updated=await saveUrbanNewsProviderKey(target,body.key,actor);
    // Instant key/model check after save; the key itself is never echoed.
    check??=await checkProviderKey(target,body.key).catch(()=>({provider:target,valid:false,modelListed:false,latencyMs:0,code:'provider_unavailable'}));
   }
   else updated=await deleteUrbanNewsProviderKey(body.provider as EngineProvider,actor);
   const savedHint=action==='key.save'&&typeof body.key==='string'?keyLastFour(body.key):null;
   return reply({ok:true,config:safeConfig(updated.config),configRevision:updated.revision,providers:safeReadiness(await getUrbanNewsProviderStatus()),...(savedHint&&check?{keyHint:{provider:check.provider,last4:savedHint}}:{}),...(check?{check:{provider:check.provider,valid:check.valid,modelListed:check.modelListed,latencyMs:check.latencyMs,...(typeof check.code==='string'&&/^[a-z0-9_]{1,80}$/.test(check.code)?{code:check.code}:{})}}:{})});
  }
  if(action==='desk.start'){
   const {expectedConfigRevision,expectedBudgetRevision,termsConfirmed,dailyPublicationLimit}=body;
   if(![expectedConfigRevision,expectedBudgetRevision].every(v=>Number.isSafeInteger(v)&&Number(v)>=0)||termsConfirmed!==true||!Number.isInteger(dailyPublicationLimit)||Number(dailyPublicationLimit)<1||Number(dailyPublicationLimit)>15)return reply({error:'invalid_news_request'},400);
   const {configState}=await activateUrbanNewsDesk({expectedConfigRevision:Number(expectedConfigRevision),expectedBudgetRevision:Number(expectedBudgetRevision),termsConfirmed:true,dailyPublicationLimit:Number(dailyPublicationLimit)},actor);
   return reply({ok:true,config:safeConfig(configState.config),configRevision:configState.revision,providers:safeReadiness(await getUrbanNewsProviderStatus())});
  }
  if(action==='budget.save'){
   if(!Number.isSafeInteger(body.expectedBudgetRevision)||Number(body.expectedBudgetRevision)<0||!object(body.budget)||!keys(body.budget,['monthlyLimitCents','enabledProviders','dailyCaps'])||Object.hasOwn(body.budget,'dailyCaps')&&!validProviderDailyCaps(body.budget.dailyCaps))return reply({error:'invalid_news_request'},400);
   await saveUrbanNewsBudget(body.budget,actor,Number(body.expectedBudgetRevision));
   return reply({ok:true,providers:safeReadiness(await getUrbanNewsProviderStatus())});
  }
  if(action==='config.save'){
   if(!Number.isSafeInteger(body.expectedConfigRevision)||Number(body.expectedConfigRevision)<0||!object(body.config)||!keys(body.config,['discoveryEnabled','draftingEnabled','provider','model','dailyDraftLimit','dailyDiscoveryLimit','termsConfirmed','parallelProviders','voice','dailyMarketTarget','automaticChartBriefs','dailyPublicationLimit']))return reply({error:'invalid_news_request'},400);
   const updated=await saveUrbanNewsConfig(body.config as UrbanNewsConfig,actor,Number(body.expectedConfigRevision));return reply({ok:true,config:safeConfig(updated.config),configRevision:updated.revision});
  }
  if(action==='discover'){if(!requestId(body.requestId))return reply({error:'invalid_news_request'},400);return reply(await discoverUrbanNews(body.requestId,actor))}
  if(action==='publish'){
   const p=body.publication;
   if(!object(p)||!keys(p,['id','expectedRevision','expectedLiveRevision','approvedHash','scheduledAt','correctionNote','checks'])||!identifier(p.id)||!revision(p.expectedRevision)||(p.expectedLiveRevision!==null&&!revision(p.expectedLiveRevision))||typeof p.approvedHash!=='string'||!/^[a-f0-9]{64}$/.test(p.approvedHash)||!object(p.checks)||!keys(p.checks,['facts','rights','attribution','sensitiveNotes']))return reply({error:'invalid_news_request'},400);
   const item=await publishUrbanNews(p as NewsPublication,actor);
   // IndexNow on publish and on update/correction, once the story is live now.
   // A future-scheduled story is pinged by the automation run that releases it.
   if(item.slug&&item.publishedAt&&Date.parse(item.publishedAt)<=Date.now()){const slug=item.slug;after(()=>pingNewsStories([slug]))}
   return reply({ok:true,item});
  }
  if(!identifier(body.id)||!revision(body.expectedRevision))return reply({error:'invalid_news_request'},400);
  if(action==='save'){if(!object(body.draft))return reply({error:'invalid_news_request'},400);return reply({ok:true,item:await saveUrbanNewsDraft(body.id,body.expectedRevision,body.draft as UrbanNewsDraft,actor)})}
  if(action==='generate'){if(!requestId(body.requestId)||!Number.isSafeInteger(body.expectedConfigRevision)||Number(body.expectedConfigRevision)<0||!provider(body.provider)||typeof body.model!=='string'||body.model.length>100)return reply({error:'invalid_news_request'},400);return reply(await generateUrbanNewsDraft(body.id,body.expectedRevision,body.requestId,actor,{configRevision:Number(body.expectedConfigRevision),provider:body.provider as NewsProvider,model:body.model,mode:'manual'}))}
  if(typeof body.reason!=='string'||body.reason.trim().length<10||body.reason.length>2000)return reply({error:'invalid_news_request'},400);
  return reply({ok:true,item:await(action==='hold'?holdUrbanNews:retractUrbanNews)(body.id,body.expectedRevision,body.reason.trim(),actor)});
 }catch(error){return failure(error)}
}
