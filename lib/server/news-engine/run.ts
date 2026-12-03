import type {NewsConfigState,NewsEvidence,NewsJobResult,UrbanNewsDraft,UrbanNewsItem} from '@/lib/shared/urban-news';
import {ENGINE_DIRECT_FEEDS,readEngineHeadlines,type EngineHeadline} from '@/lib/server/urban-news-market-sources';
import {createUrbanNewsCandidate,getUrbanNewsItem,saveUrbanNewsDraft} from '@/lib/server/urban-news-store';
import {candidateRef,claimEvent,findEvent,postRef,slugFromRef,touchEvent,type NewsEvent} from '@/lib/server/news-events';
import {clusterHeadlines,type NewsCluster} from './cluster';
import {contextDecision,sanitizeContext} from './context';
import {bylineFor,COMPILED_LINE,isHostByline} from './editions';
import {clusterClaimKeys,clusterLookupKeys,normalizeNewsUrl} from './event-keys';
import {buildFactBrief,clusterEvidence,corroboratingReports,evidenceDraft} from './facts';
import {libraryImageFor} from './images';
import type {enrichEvidence,findSourceImage} from './source-image';
import {autoPublishDecision,breakingDecision,type PublishDecision} from './policy';
import {alertBreakingProposal,BREAKING_ALERTS_PER_HOUR,breakingProposalsInLastHour,breakingHeadlines,breakingHeuristic,createBreakingProposal,needsModelOpinion,scoreBreaking,type BreakingModelOpinion,type BreakingScore,type NewBreakingProposal} from './breaking';
import {editionFor} from './editions';
import type {BreakingHeadline} from '@/lib/server/urban-news-providers';
import {briefEventKeys,claimClusterSources,claimedSourceUrls,engineStoryBySlug,getEngineSettings,publishEngineStory,relatedEngineSlugs,remainingEngineAllowance,updateEngineStory} from './store';
import {cleanReaderText,entityKey,namedEntities,sameEntity} from './text';

export type EngineDependencies={
 /** The existing scheduled-draft entry point (budget, dispatch fence, hold rules). */
 generateDraft:(id:string,revision:number,requestId:string,actor:string,authorization:{configRevision:number;provider:NewsConfigState['config']['provider'];model:string;mode:'scheduled'})=>Promise<NewsJobResult>;
 hasProviderKey:(provider:NewsConfigState['config']['provider'])=>Promise<boolean>;
 heartbeat:()=>Promise<boolean>;
 /** Optional cheap-model yes/no breaking check (Release 5). null = no opinion; the heuristic decides alone. */
 classifyBreaking?:(headlines:BreakingHeadline[])=>Promise<BreakingModelOpinion|null>;
 /** Files a breaking proposal and alerts the hosts. Returns the new proposal id, or null when one already exists. */
 proposeBreaking?:(proposal:NewBreakingProposal)=>Promise<string|null>;
 /** Finds a cited report's share photo for a story with no library image (tests stub it; unset = no source photos). */
 findSourceImage?:typeof findSourceImage;
 /** Adds each report's own summary and opening paragraphs to its evidence (unset = headlines only). */
 enrichEvidence?:typeof enrichEvidence;
 /**
  * Optional memory of a paid model opinion per cluster. A cluster held below the
  * threshold comes back every tick; with this it is classified once per hour
  * while its outlet count is unchanged, instead of being re-billed each tick.
  */
 breakingOpinionCache?:{get:(clusterKey:string,outlets:number)=>Promise<BreakingModelOpinion|null>;set:(clusterKey:string,outlets:number,opinion:BreakingModelOpinion)=>Promise<void>};
 /** Called with each story slug the engine publishes live (Release 6: the run pings IndexNow for them). */
 onPublished?:(slug:string)=>void;
};
/**
 * Default proposal path: store it privately, then send the urgent admin alert.
 * Never raises the public banner. Alerts are capped per hour so a busy news
 * day cannot flood the hosts' inbox; every proposal still waits on the desk.
 */
export async function fileBreakingProposal(proposal:NewBreakingProposal):Promise<string|null>{
 const id=await createBreakingProposal(proposal);
 if(id&&await breakingProposalsInLastHour().then(count=>count<=BREAKING_ALERTS_PER_HOUR).catch(()=>true))await alertBreakingProposal({id,headline:proposal.headline,edition:proposal.edition,score:proposal.score}).catch(()=>{});
 return id;
}
export type EngineRunResult={ok:boolean;code?:string;headlines:number;clusters:number;corroborated:number;attempted:number;published:number;aiDrafted:number;factBriefs:number;breaking:number;proposals:number;review:number;held:number;failed:number;
 /** Live engine stories republished with new coverage of the same event (follow-ups, never new stories). */
 updated:number;
 /** Corroborated clusters skipped because another story (engine, chart, brief or desk) already covers the event. */
 covered:number;
 /** Why stories were not published this pass: reason code to count (diagnostics, counts only). */
 reasons?:Record<string,number>};

const ACTOR='scheduler:news-engine';
const reasonOf=(decision:PublishDecision)=>decision.publish?'publishable':decision.reason;
/** Follow-ups per pass, outside the new-story allowance. */
const MAX_UPDATES=2;
/** A live story is republished with new coverage at most this often. */
const UPDATE_INTERVAL_MS=60*60_000;
const empty=(code?:string):EngineRunResult=>({ok:!code||code==='engine_disabled'||code==='daily_story_limit',...(code?{code}:{}),headlines:0,clusters:0,corroborated:0,attempted:0,published:0,aiDrafted:0,factBriefs:0,breaking:0,proposals:0,review:0,held:0,failed:0,updated:0,covered:0});
const mentions=(cluster:NewsCluster,keys:readonly string[])=>cluster.entities.some(entity=>{const key=entityKey(entity);return keys.some(other=>sameEntity(key,other))});
/** Calls an optional store helper; a missing or failing helper degrades to the fallback, never fails the run. */
async function optional<T>(call:()=>Promise<T>,fallback:T):Promise<T>{try{return await call()}catch{return fallback}}

function primarySource(cluster:NewsCluster){
 const first=cluster.items[0];
 return {url:first.url,title:first.title.slice(0,480),publisher:first.publisher,country:first.country,language:first.language.slice(0,30)||'English',observedAt:new Date(first.observedAt).toISOString(),publishedAt:new Date(first.publishedAt).toISOString(),provider:'publisher_feed' as const};
}

/** Our own words for a proposal: the fact-brief headline, else the subject. Never a publisher's headline. */
function proposalHeadline(cluster:NewsCluster,brief?:string):string{
 return brief||(cluster.entities[0]?cluster.entities[0]+': developing story':'Developing story');
}

/** Clusters worth a story this tick: corroborated, named, unclaimed; breaking and widely covered first. */
export function rankClusters(clusters:NewsCluster[],now=Date.now()):NewsCluster[]{
 return clusters
  // Corroborated stories rank first; a single report can still become an attributed AI story (owner decision, 3 Dec 2026).
  .filter(cluster=>corroboratingReports(cluster).length>=1&&cluster.entities.length>0)
  .map(cluster=>({cluster,breaking:breakingDecision(cluster,now).breaking}))
  .sort((a,b)=>Number(b.breaking)-Number(a.breaking)||Number(corroboratingReports(b.cluster).length>=2)-Number(corroboratingReports(a.cluster).length>=2)||b.cluster.outlets.length-a.cluster.outlets.length||Date.parse(b.cluster.lastSeen)-Date.parse(a.cluster.lastSeen))
  .map(row=>row.cluster);
}

/**
 * The C3 context gate, then the unchanged automatic-publication policy.
 * policy.ts sees the same draft it always has; the context gate can only hold more.
 */
export function publicationDecision(cluster:NewsCluster,draft:UrbanNewsDraft):PublishDecision{
 const context=contextDecision(draft);
 return context.publish?autoPublishDecision(cluster,draft):context;
}

const time=(item:EngineHeadline)=>Date.parse(item.publishedAt||item.observedAt);
/** A stored story's evidence as headlines again, so a follow-up can re-check corroboration over old and new reports together. */
function evidenceHeadlines(draft:UrbanNewsDraft):EngineHeadline[]{
 return draft.evidence.map(source=>({url:source.url,title:source.title,publisher:source.publisher,country:draft.country==='Global'?'GB':draft.country,language:'English',
  observedAt:source.observedAt,publishedAt:source.publishedAt??source.observedAt,provider:'publisher_feed' as const,feedId:source.independenceKey,owner:source.independenceKey}));
}
/** The existing story's reports plus the new coverage, as one cluster under the story's original key. */
export function mergedCluster(cluster:NewsCluster,draft:UrbanNewsDraft,clusterKey:string):NewsCluster{
 const seen=new Set<string>(),items:EngineHeadline[]=[];
 for(const item of [...evidenceHeadlines(draft),...cluster.items]){
  const key=normalizeNewsUrl(item.url)??item.url;
  if(seen.has(key))continue;seen.add(key);items.push(item);
 }
 items.sort((a,b)=>time(a)-time(b)||a.url.localeCompare(b.url));
 const outlets:string[]=[];for(const item of items)if(!outlets.includes(item.owner))outlets.push(item.owner);
 return {...cluster,key:clusterKey,eventKey:draft.eventKey??cluster.eventKey,items,outlets,firstSeen:new Date(time(items[0])).toISOString(),lastSeen:new Date(time(items[items.length-1])).toISOString()};
}

const nairobiDay=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',timeZone:'Africa/Nairobi'});
const joined=(values:readonly string[])=>values.length<=1?values.join(''):values.slice(0,-1).join(', ')+' and '+values[values.length-1];
/** "Update, 4 December: BBC News and Nation have since reported it; N independent outlets now cover it." Generated, never copied. */
export function updateLine(publishers:readonly string[],outlets:number,now=Date.now()):string{
 const names=[...new Set(publishers)].slice(0,3);
 return cleanReaderText(`Update, ${nairobiDay.format(new Date(now))}: ${joined(names)} ${names.length===1?'has':'have'} since reported it, bringing the number of independent outlets covering the story to ${outlets}.`);
}

/**
 * Follow-up draft for a live engine story: the old and new reports together.
 * A fact brief is rebuilt from all of them; a model-written story keeps its
 * text and gains the new evidence plus a dated update line. Null when the new
 * coverage adds no independent outlet or the result would not pass the gates.
 */
export function followUpDraft(current:UrbanNewsDraft,method:'fact_brief'|'ai_draft',cluster:NewsCluster,clusterKey:string,now=Date.now()):{draft:UrbanNewsDraft;merged:NewsCluster}|null{
 const known=new Set(current.evidence.map(source=>normalizeNewsUrl(source.url)??source.url));
 const owners=new Set(current.evidence.map(source=>source.independenceKey));
 const fresh=cluster.items.filter(item=>!known.has(normalizeNewsUrl(item.url)??item.url));
 const newOutlets=fresh.filter(item=>!owners.has(item.owner));
 if(!newOutlets.length)return null;
 const merged=mergedCluster(cluster,current,clusterKey);
 const line=updateLine(newOutlets.map(item=>item.publisher),merged.outlets.length,now);
 const keep={author:current.author,...(current.eventKey?{eventKey:current.eventKey}:{}),...(current.relatedSlugs?{relatedSlugs:current.relatedSlugs}:{})};
 let draft:UrbanNewsDraft;
 if(method==='fact_brief'){
  const brief=buildFactBrief(merged);
  if(!brief)return null;
  const ids=brief.draft.evidence.filter(source=>fresh.some(item=>normalizeNewsUrl(item.url)===normalizeNewsUrl(source.url))).map(source=>source.id);
  draft={...brief.draft,...keep,body:[...brief.draft.body,line],claims:[...brief.draft.claims,...(ids.length?[{text:line,evidenceIds:ids}]:[])]};
 }else{
  const evidence:NewsEvidence[]=[...current.evidence];
  let next=evidence.reduce((max,source)=>Math.max(max,Number(/^src-(\d+)$/.exec(source.id)?.[1]??0)),0);
  const added:string[]=[];
  for(const source of clusterEvidence({...cluster,items:fresh})){
   if(evidence.length>=20)break;
   const id='src-'+(++next);evidence.push({...source,id});added.push(id);
  }
  if(!added.length)return null;
  draft={...current,evidence,body:[...current.body,line],claims:[...current.claims,{text:line,evidenceIds:added}]};
 }
 return {draft,merged};
}

/**
 * One engine pass inside the scheduler lease: intake -> clustering -> event
 * identity (C4) -> writing (model draft when a key and the owner's drafting
 * switch allow it, otherwise a structured fact brief) -> context gate and the
 * automatic publication policy -> breaking PROPOSAL.
 * A cluster that matches an event we already cover never becomes a new story:
 * new outlets on one of our live engine stories republish that story (same
 * slug) with the extra evidence; events owned by a chart story, a brief or the
 * desk are skipped.
 * Since Release 5 the engine never raises the public Breaking banner itself: a
 * cluster scoring >= 0.8 becomes a priority proposal plus an urgent admin alert,
 * and only a host's approval (approveBreakingProposal) shows the banner.
 */
export async function runNewsEngine(snapshot:NewsConfigState,lease:string,window:number,deps:EngineDependencies):Promise<EngineRunResult>{
 const {settings}=await getEngineSettings();
 if(!settings.enabled)return empty('engine_disabled');
 const allowance=Math.min(settings.perRunLimit,await remainingEngineAllowance(settings.dailyStoryLimit));
 if(allowance<1)return empty('daily_story_limit');
 // Headlines dropped as sensitive taint their subjects: a story about the same
 // person is held for the desk instead of published beside a sensitive report.
 const sensitiveTitles:string[]=[];
 const headlines=await readEngineHeadlines(window,ENGINE_DIRECT_FEEDS,undefined,sensitiveTitles);
 const tainted=sensitiveTitles.flatMap(title=>namedEntities(title).map(entityKey).filter(key=>key.includes(' ')||key.length>=6));
 const clusters=clusterHeadlines(headlines);
 const ranked=rankClusters(clusters);
 const claimed=await claimedSourceUrls([...new Set(ranked.flatMap(cluster=>cluster.items.map(item=>item.url)))]);
 // C2: event keys our briefs already cover (same article, song, album, or subject+kind in the same 48 hours).
 const briefs=await optional(()=>briefEventKeys(),new Map<string,string>());
 const result:EngineRunResult={...empty(),reasons:{},headlines:headlines.length,clusters:clusters.length,corroborated:ranked.filter(cluster=>corroboratingReports(cluster).length>=2).length};
 const {config}=snapshot;
 // Autonomous newsroom (owner decision, 3 Dec 2026): any saved key that is switched on lets the engine write.
 const aiReady=settings.aiDrafts&&await deps.hasProviderKey(config.provider).catch(()=>false);
 const why=(reason:string)=>{const key=reason.replace(/[^a-z0-9_]/gi,'_').slice(0,40);result.reasons![key]=(result.reasons![key]??0)+1};
 if(!aiReady)why(settings.aiDrafts?'ai_no_key_for_'+config.provider:'ai_drafts_off');
 // Held, covered and unpublishable clusters are skipped without spending an
 // attempt, so they can never block fresher stories ranked below them. Only
 // clusters that reach storage count against the per-tick attempt cap.
 const maxAttempts=allowance*3;
 // Breaking score per cluster, with the optional model check only where it can change the outcome.
 const breakingFor=async(cluster:NewsCluster):Promise<BreakingScore>=>{
  const now=Date.now(),base=breakingHeuristic(cluster,now);
  let opinion:BreakingModelOpinion|null=null;
  if(deps.classifyBreaking&&needsModelOpinion(base)){
   const outlets=cluster.outlets.length,cache=deps.breakingOpinionCache;
   opinion=cache?await cache.get(cluster.key,outlets).catch(()=>null):null;
   if(!opinion){
    opinion=await deps.classifyBreaking(breakingHeadlines(cluster)).catch(()=>null);
    if(opinion&&cache)await cache.set(cluster.key,outlets,opinion).catch(()=>{});
   }
  }
  return scoreBreaking(cluster,now,opinion);
 };
 const propose=async(cluster:NewsCluster,candidateId:string,headline:string,scored?:BreakingScore|null)=>{
  const score=scored??await breakingFor(cluster).catch(()=>null);
  if(!score?.proposal)return;
  result.breaking++;
  const id=await (deps.proposeBreaking??fileBreakingProposal)({candidateId,clusterKey:cluster.key,headline,edition:editionFor(cluster.country),score}).catch(()=>null);
  if(id)result.proposals++;
 };
 // C4: a held or desk-bound cluster still owns its event, so later coverage is not filed again.
 const own=async(cluster:NewsCluster,ref:string)=>{await claimEvent(clusterClaimKeys(cluster),ref,'engine').catch(()=>null)};
 /** New coverage of an event one of our live engine stories owns: republish that story. */
 const followUp=async(cluster:NewsCluster,event:NewsEvent):Promise<boolean|'lease_lost'>=>{
  const slug=slugFromRef(event.storyRef);
  if(!slug||result.updated>=MAX_UPDATES||Date.now()-Date.parse(event.lastUpdated)<UPDATE_INTERVAL_MS)return false;
  const story=await optional(()=>engineStoryBySlug(slug),null);
  if(!story)return false;
  const current=await getUrbanNewsItem(story.candidateId);
  if(!current||current.slug!==slug||current.liveRevision===null||!['live','draft'].includes(current.stage))return false;
  const next=followUpDraft(current.draft,story.method,cluster,story.clusterKey);
  if(!next)return false;
  const draft=sanitizeContext(next.draft,current.draft.relatedSlugs??[]);
  if(!publicationDecision(next.merged,draft).publish)return false;
  if(!await deps.heartbeat())return 'lease_lost';
  const saved=await saveUrbanNewsDraft(current.id,current.revision,draft,ACTOR);
  const updated=await updateEngineStory({item:saved,clusterKey:story.clusterKey,image:libraryImageFor([next.merged.entities[0]]),lease});
  if(!updated)return false;
  const urls=cluster.items.map(item=>item.url);
  await claimClusterSources(story.clusterKey,urls,current.id,'updated');
  for(const key of clusterClaimKeys(cluster))await touchEvent(key,event.storyRef,'engine').catch(()=>false);
  try{deps.onPublished?.(updated)}catch{/* a listener never fails the run */}
  return true;
 };
 for(const cluster of ranked){
  if(result.published>=allowance||result.attempted>=maxAttempts)break;
  if(mentions(cluster,tainted)){result.held++;why('tainted');continue}
  // One failing cluster (storage conflict, capacity) never stops the rest of the run.
  try{
  // Event identity replaces the old 24-hour subject block: the same event is
  // updated in place, a different event about the same person is a new story.
  const event=await findEvent(clusterLookupKeys(cluster)).catch(()=>null);
  if(event){
   const outcome=event.lane==='engine'?await followUp(cluster,event):false;
   if(outcome==='lease_lost')return {...result,ok:false,code:'news_lease_lost'};
   if(outcome)result.updated++;else result.covered++;
   continue;
  }
  if(cluster.items.some(item=>claimed.has(item.url))||clusterClaimKeys(cluster).some(key=>briefs.has(key))){result.covered++;continue}
  const urls=cluster.items.map(item=>item.url);
  const subject=cluster.entities[0];
  // Our own earlier stories on the subject (headlines and slugs only) for relatedSlugs.
  const archive=(await optional(()=>relatedEngineSlugs(subject),[] as {slug:string;headline:string}[])).map(row=>row.slug);
  const withContext=(draft:UrbanNewsDraft):UrbanNewsDraft=>sanitizeContext({...draft,...(cluster.eventKey?{eventKey:cluster.eventKey}:{}),...(archive.length?{relatedSlugs:archive}:{})},archive);
  const factBrief=settings.factBriefs?buildFactBrief(cluster):null;
  const brief=factBrief?{...factBrief,draft:withContext(factBrief.draft)}:null;
  if(!aiReady&&(!brief||!publicationDecision(cluster,brief.draft).publish)){
   // A breaking cluster the engine may not publish (a death, a sensitive or
   // developing story) becomes a private priority draft and a proposal, so the
   // hosts hear about it. It is never published from here.
   const score=await breakingFor(cluster).catch(()=>null);
   why(!aiReady&&!brief?'ai_off_single_report':!brief?'no_fact_brief':'policy_'+reasonOf(publicationDecision(cluster,brief.draft)));
   if(!score?.proposal){result.held++;continue}
   if(!await deps.heartbeat())return {...result,ok:false,code:'news_lease_lost'};
   result.attempted++;
   const held=await createUrbanNewsCandidate(primarySource(cluster),ACTOR,'engine-'+cluster.key);
   if(held.stage!=='discovered'||held.liveRevision!==null){await claimClusterSources(cluster.key,urls,held.id,'existing');continue}
   await saveUrbanNewsDraft(held.id,held.revision,withContext(evidenceDraft(cluster)),ACTOR);
   await claimClusterSources(cluster.key,urls,held.id,'review');result.review++;
   await own(cluster,candidateRef(held.id));
   await propose(cluster,held.id,proposalHeadline(cluster,brief?.draft.headline),score);continue;
  }
  if(!await deps.heartbeat())return {...result,ok:false,code:'news_lease_lost'};
  result.attempted++;
  let item:UrbanNewsItem=await createUrbanNewsCandidate(primarySource(cluster),ACTOR,'engine-'+cluster.key);
  if(item.stage!=='discovered'||item.liveRevision!==null){await claimClusterSources(cluster.key,urls,item.id,'existing');continue}
  let method:'fact_brief'|'ai_draft'|null=null,draft:UrbanNewsDraft|null=null,draftedBy:string|null=null;
  if(aiReady){
   const bare=evidenceDraft(cluster);
   // The writer gets each report's own summary and opening paragraphs, not just its headline.
   const facts=deps.enrichEvidence?await deps.enrichEvidence(bare.evidence).catch(()=>bare.evidence):bare.evidence;
   const evidenceOnly=await saveUrbanNewsDraft(item.id,item.revision,withContext({...bare,evidence:facts}),ACTOR);
   const generated=await deps.generateDraft(evidenceOnly.id,evidenceOnly.revision,'engine-'+cluster.key,'scheduler',{configRevision:snapshot.revision,provider:config.provider,model:config.model,mode:'scheduled'}).catch(():NewsJobResult=>({ok:false,state:'failed'}));
   item=(await getUrbanNewsItem(item.id))??evidenceOnly;
   if(!generated.ok)why('ai_'+(generated.code||generated.state||'failed'));
   if(generated.ok&&item.stage==='draft'&&item.draft.claims.length){
    result.aiDrafted++;
    // The provider that actually wrote it (Release 5 failover may differ from the saved primary).
    draftedBy=typeof generated.provider==='string'?generated.provider:null;
    const author=isHostByline(item.draft.author)?item.draft.author:bylineFor(item.draft.country,item.draft.category).name;
    // Model quick facts survive only with an evidence id or one of our archive slugs (checked before policy).
    draft=withContext({...item.draft,author,disclosure:COMPILED_LINE+' Written with AI assistance from the facts in these reports.'});
    method='ai_draft';
    const decision=publicationDecision(cluster,draft);
    if(!decision.publish){
     why('policy_'+decision.reason);
     await saveUrbanNewsDraft(item.id,item.revision,draft,ACTOR);
     await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;
     await own(cluster,candidateRef(item.id));
     await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));continue;
    }
   }
  }
  if(!draft&&brief&&publicationDecision(cluster,brief.draft).publish){draft=brief.draft;method='fact_brief'}
  if(!draft||!method){why(brief?'policy_'+reasonOf(publicationDecision(cluster,brief.draft)):'no_draft');await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;await own(cluster,candidateRef(item.id));await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));continue}
  const saved=await saveUrbanNewsDraft(item.id,item.revision,draft,ACTOR);
  // Only the story's own subject may lead the story: a co-star, a mourned
  // relative or the other side of a dispute never does. No match = placeholder.
  const libraryImage=libraryImageFor([subject]);
  // No photo of our own: show a cited report's photo, unaltered and credited (owner decision, 3 Dec 2026). A miss keeps the Urban News card.
  const sourceImage=libraryImage?null:await deps.findSourceImage?.(saved.draft.evidence).catch(()=>null)??null;
  const slug=await publishEngineStory({item:saved,clusterKey:cluster.key,eventKey:cluster.eventKey,subject,method,provider:method==='ai_draft'?draftedBy??config.provider:null,image:libraryImage,sourceImage,
   // No automatic breaking state: a host approval sets it (approveBreakingProposal).
   breaking:null,lease,dailyLimit:settings.dailyStoryLimit});
  if(!slug){why('publish_refused');await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;await own(cluster,candidateRef(item.id));await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));continue}
  await claimClusterSources(cluster.key,urls,item.id,'published');
  await own(cluster,postRef(slug));
  result.published++;
  try{deps.onPublished?.(slug)}catch{/* a listener never fails the run */}
  if(method==='fact_brief')result.factBriefs++;
  await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));
  }catch(error){result.failed++;why('error_'+(error instanceof Error&&/^[a-z_]{1,40}$/.test(error.message)?error.message:'unexpected'))}
 }
 return result;
}
