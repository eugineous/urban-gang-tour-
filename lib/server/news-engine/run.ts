import type {NewsConfigState,NewsJobResult,UrbanNewsDraft,UrbanNewsItem} from '@/lib/shared/urban-news';
import {readEngineHeadlines} from '@/lib/server/urban-news-market-sources';
import {createUrbanNewsCandidate,getUrbanNewsItem,saveUrbanNewsDraft} from '@/lib/server/urban-news-store';
import {clusterHeadlines,type NewsCluster} from './cluster';
import {bylineFor,COMPILED_LINE,isHostByline} from './editions';
import {buildFactBrief,corroboratingReports,evidenceDraft} from './facts';
import {libraryImageFor} from './images';
import {autoPublishDecision,breakingDecision} from './policy';
import {alertBreakingProposal,BREAKING_ALERTS_PER_HOUR,breakingProposalsInLastHour,breakingHeadlines,breakingHeuristic,createBreakingProposal,needsModelOpinion,scoreBreaking,type BreakingModelOpinion,type BreakingScore,type NewBreakingProposal} from './breaking';
import {editionFor} from './editions';
import type {BreakingHeadline} from '@/lib/server/urban-news-providers';
import {claimClusterSources,claimedSourceUrls,getEngineSettings,publishEngineStory,recentEngineSubjects,remainingEngineAllowance} from './store';
import {entityKey,namedEntities,sameEntity} from './text';

export type EngineDependencies={
 /** The existing scheduled-draft entry point (budget, dispatch fence, hold rules). */
 generateDraft:(id:string,revision:number,requestId:string,actor:string,authorization:{configRevision:number;provider:NewsConfigState['config']['provider'];model:string;mode:'scheduled'})=>Promise<NewsJobResult>;
 hasProviderKey:(provider:NewsConfigState['config']['provider'])=>Promise<boolean>;
 heartbeat:()=>Promise<boolean>;
 /** Optional cheap-model yes/no breaking check (Release 5). null = no opinion; the heuristic decides alone. */
 classifyBreaking?:(headlines:BreakingHeadline[])=>Promise<BreakingModelOpinion|null>;
 /** Files a breaking proposal and alerts the hosts. Returns the new proposal id, or null when one already exists. */
 proposeBreaking?:(proposal:NewBreakingProposal)=>Promise<string|null>;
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
export type EngineRunResult={ok:boolean;code?:string;headlines:number;clusters:number;corroborated:number;attempted:number;published:number;aiDrafted:number;factBriefs:number;breaking:number;proposals:number;review:number;held:number;failed:number};

const ACTOR='scheduler:news-engine';
const empty=(code?:string):EngineRunResult=>({ok:!code||code==='engine_disabled'||code==='daily_story_limit',...(code?{code}:{}),headlines:0,clusters:0,corroborated:0,attempted:0,published:0,aiDrafted:0,factBriefs:0,breaking:0,proposals:0,review:0,held:0,failed:0});
const mentions=(cluster:NewsCluster,keys:readonly string[])=>cluster.entities.some(entity=>{const key=entityKey(entity);return keys.some(other=>sameEntity(key,other))});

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
  .filter(cluster=>corroboratingReports(cluster).length>=2&&cluster.entities.length>0)
  .map(cluster=>({cluster,breaking:breakingDecision(cluster,now).breaking}))
  .sort((a,b)=>Number(b.breaking)-Number(a.breaking)||b.cluster.outlets.length-a.cluster.outlets.length||Date.parse(b.cluster.lastSeen)-Date.parse(a.cluster.lastSeen))
  .map(row=>row.cluster);
}

/**
 * One engine pass inside the scheduler lease: intake -> clustering -> writing
 * (model draft when a key and the owner's drafting switch allow it, otherwise a
 * structured fact brief) -> automatic publication policy -> breaking PROPOSAL.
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
 const headlines=await readEngineHeadlines(window,4,undefined,sensitiveTitles);
 const tainted=sensitiveTitles.flatMap(title=>namedEntities(title).map(entityKey).filter(key=>key.includes(' ')||key.length>=6));
 const recent=(await recentEngineSubjects()).map(entityKey);
 const clusters=clusterHeadlines(headlines);
 const ranked=rankClusters(clusters);
 const claimed=await claimedSourceUrls([...new Set(ranked.flatMap(cluster=>cluster.items.map(item=>item.url)))]);
 const open=ranked.filter(cluster=>!cluster.items.some(item=>claimed.has(item.url)));
 const result:EngineRunResult={...empty(),headlines:headlines.length,clusters:clusters.length,corroborated:ranked.length};
 const {config}=snapshot;
 const aiReady=settings.aiDrafts&&config.draftingEnabled&&config.termsConfirmed&&await deps.hasProviderKey(config.provider).catch(()=>false);
 // Held, recent and unpublishable clusters are skipped without spending an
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
 for(const cluster of open){
  if(result.published>=allowance||result.attempted>=maxAttempts)break;
  if(mentions(cluster,tainted)){result.held++;continue}
  if(mentions(cluster,recent))continue;
  // One failing cluster (storage conflict, capacity) never stops the rest of the run.
  try{
  const urls=cluster.items.map(item=>item.url);
  const brief=settings.factBriefs?buildFactBrief(cluster):null;
  if(!aiReady&&(!brief||!autoPublishDecision(cluster,brief.draft).publish)){
   // A breaking cluster the engine may not publish (a death, a sensitive or
   // developing story) becomes a private priority draft and a proposal, so the
   // hosts hear about it. It is never published from here.
   const score=await breakingFor(cluster).catch(()=>null);
   if(!score?.proposal){result.held++;continue}
   if(!await deps.heartbeat())return {...result,ok:false,code:'news_lease_lost'};
   result.attempted++;
   const held=await createUrbanNewsCandidate(primarySource(cluster),ACTOR,'engine-'+cluster.key);
   if(held.stage!=='discovered'||held.liveRevision!==null){await claimClusterSources(cluster.key,urls,held.id,'existing');continue}
   await saveUrbanNewsDraft(held.id,held.revision,evidenceDraft(cluster),ACTOR);
   await claimClusterSources(cluster.key,urls,held.id,'review');result.review++;
   await propose(cluster,held.id,proposalHeadline(cluster,brief?.draft.headline),score);continue;
  }
  if(!await deps.heartbeat())return {...result,ok:false,code:'news_lease_lost'};
  result.attempted++;
  let item:UrbanNewsItem=await createUrbanNewsCandidate(primarySource(cluster),ACTOR,'engine-'+cluster.key);
  if(item.stage!=='discovered'||item.liveRevision!==null){await claimClusterSources(cluster.key,urls,item.id,'existing');continue}
  let method:'fact_brief'|'ai_draft'|null=null,draft:UrbanNewsDraft|null=null,draftedBy:string|null=null;
  if(aiReady){
   const evidenceOnly=await saveUrbanNewsDraft(item.id,item.revision,evidenceDraft(cluster),ACTOR);
   const generated=await deps.generateDraft(evidenceOnly.id,evidenceOnly.revision,'engine-'+cluster.key,'scheduler',{configRevision:snapshot.revision,provider:config.provider,model:config.model,mode:'scheduled'}).catch(():NewsJobResult=>({ok:false,state:'failed'}));
   item=(await getUrbanNewsItem(item.id))??evidenceOnly;
   if(generated.ok&&item.stage==='draft'&&item.draft.claims.length){
    result.aiDrafted++;
    // The provider that actually wrote it (Release 5 failover may differ from the saved primary).
    draftedBy=typeof generated.provider==='string'?generated.provider:null;
    const author=isHostByline(item.draft.author)?item.draft.author:bylineFor(item.draft.country,item.draft.category).name;
    draft={...item.draft,author,disclosure:COMPILED_LINE+' Written with AI assistance from the facts in these reports.'};
    method='ai_draft';
    if(!autoPublishDecision(cluster,draft).publish){
     await saveUrbanNewsDraft(item.id,item.revision,draft,ACTOR);
     await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;
     await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));continue;
    }
   }
  }
  if(!draft&&brief&&autoPublishDecision(cluster,brief.draft).publish){draft=brief.draft;method='fact_brief'}
  if(!draft||!method){await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));continue}
  const saved=await saveUrbanNewsDraft(item.id,item.revision,draft,ACTOR);
  // Only the story's own subject may lead the story: a co-star, a mourned
  // relative or the other side of a dispute never does. No match = placeholder.
  const slug=await publishEngineStory({item:saved,clusterKey:cluster.key,subject:cluster.entities[0],method,provider:method==='ai_draft'?draftedBy??config.provider:null,image:libraryImageFor([cluster.entities[0]]),
   // No automatic breaking state: a host approval sets it (approveBreakingProposal).
   breaking:null,lease,dailyLimit:settings.dailyStoryLimit});
  if(!slug){await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));continue}
  await claimClusterSources(cluster.key,urls,item.id,'published');
  result.published++;
  try{deps.onPublished?.(slug)}catch{/* a listener never fails the run */}
  recent.push(entityKey(cluster.entities[0]));
  if(method==='fact_brief')result.factBriefs++;
  await propose(cluster,item.id,proposalHeadline(cluster,brief?.draft.headline));
  }catch{result.failed++}
 }
 return result;
}
