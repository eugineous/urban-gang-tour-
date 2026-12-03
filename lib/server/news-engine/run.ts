import type {NewsConfigState,NewsJobResult,UrbanNewsDraft,UrbanNewsItem} from '@/lib/shared/urban-news';
import {readEngineHeadlines} from '@/lib/server/urban-news-market-sources';
import {createUrbanNewsCandidate,getUrbanNewsItem,saveUrbanNewsDraft} from '@/lib/server/urban-news-store';
import {clusterHeadlines,type NewsCluster} from './cluster';
import {bylineFor,COMPILED_LINE,isHostByline} from './editions';
import {buildFactBrief,corroboratingReports,evidenceDraft} from './facts';
import {libraryImageFor} from './images';
import {autoPublishDecision,breakingDecision} from './policy';
import {claimClusterSources,claimedSourceUrls,getEngineSettings,publishEngineStory,raiseEngineBreakingFlag,recentEngineSubjects,remainingEngineAllowance} from './store';
import {entityKey,namedEntities,sameEntity} from './text';

export type EngineDependencies={
 /** The existing scheduled-draft entry point (budget, dispatch fence, hold rules). */
 generateDraft:(id:string,revision:number,requestId:string,actor:string,authorization:{configRevision:number;provider:NewsConfigState['config']['provider'];model:string;mode:'scheduled'})=>Promise<NewsJobResult>;
 hasProviderKey:(provider:NewsConfigState['config']['provider'])=>Promise<boolean>;
 heartbeat:()=>Promise<boolean>;
};
export type EngineRunResult={ok:boolean;code?:string;headlines:number;clusters:number;corroborated:number;attempted:number;published:number;aiDrafted:number;factBriefs:number;breaking:number;review:number;held:number;failed:number};

const ACTOR='scheduler:news-engine';
const empty=(code?:string):EngineRunResult=>({ok:!code||code==='engine_disabled'||code==='daily_story_limit',...(code?{code}:{}),headlines:0,clusters:0,corroborated:0,attempted:0,published:0,aiDrafted:0,factBriefs:0,breaking:0,review:0,held:0,failed:0});
const mentions=(cluster:NewsCluster,keys:readonly string[])=>cluster.entities.some(entity=>{const key=entityKey(entity);return keys.some(other=>sameEntity(key,other))});

function primarySource(cluster:NewsCluster){
 const first=cluster.items[0];
 return {url:first.url,title:first.title.slice(0,480),publisher:first.publisher,country:first.country,language:first.language.slice(0,30)||'English',observedAt:new Date(first.observedAt).toISOString(),publishedAt:new Date(first.publishedAt).toISOString(),provider:'publisher_feed' as const};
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
 * structured fact brief) -> automatic publication policy -> breaking flag.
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
 for(const cluster of open){
  if(result.published>=allowance||result.attempted>=maxAttempts)break;
  if(mentions(cluster,tainted)){result.held++;continue}
  if(mentions(cluster,recent))continue;
  // One failing cluster (storage conflict, capacity) never stops the rest of the run.
  try{
  const urls=cluster.items.map(item=>item.url);
  const brief=settings.factBriefs?buildFactBrief(cluster):null;
  if(!aiReady&&(!brief||!autoPublishDecision(cluster,brief.draft).publish)){result.held++;continue}
  if(!await deps.heartbeat())return {...result,ok:false,code:'news_lease_lost'};
  result.attempted++;
  let item:UrbanNewsItem=await createUrbanNewsCandidate(primarySource(cluster),ACTOR,'engine-'+cluster.key);
  if(item.stage!=='discovered'||item.liveRevision!==null){await claimClusterSources(cluster.key,urls,item.id,'existing');continue}
  let method:'fact_brief'|'ai_draft'|null=null,draft:UrbanNewsDraft|null=null;
  if(aiReady){
   const evidenceOnly=await saveUrbanNewsDraft(item.id,item.revision,evidenceDraft(cluster),ACTOR);
   const generated=await deps.generateDraft(evidenceOnly.id,evidenceOnly.revision,'engine-'+cluster.key,'scheduler',{configRevision:snapshot.revision,provider:config.provider,model:config.model,mode:'scheduled'}).catch(():NewsJobResult=>({ok:false,state:'failed'}));
   item=(await getUrbanNewsItem(item.id))??evidenceOnly;
   if(generated.ok&&item.stage==='draft'&&item.draft.claims.length){
    result.aiDrafted++;
    const author=isHostByline(item.draft.author)?item.draft.author:bylineFor(item.draft.country,item.draft.category).name;
    draft={...item.draft,author,disclosure:COMPILED_LINE+' Written with AI assistance from the facts in these reports.'};
    method='ai_draft';
    if(!autoPublishDecision(cluster,draft).publish){
     await saveUrbanNewsDraft(item.id,item.revision,draft,ACTOR);
     await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;continue;
    }
   }
  }
  if(!draft&&brief&&autoPublishDecision(cluster,brief.draft).publish){draft=brief.draft;method='fact_brief'}
  if(!draft||!method){await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;continue}
  const saved=await saveUrbanNewsDraft(item.id,item.revision,draft,ACTOR);
  const breaking=breakingDecision(cluster);
  // Only the story's own subject may lead the story: a co-star, a mourned
  // relative or the other side of a dispute never does. No match = placeholder.
  const slug=await publishEngineStory({item:saved,clusterKey:cluster.key,subject:cluster.entities[0],method,provider:method==='ai_draft'?config.provider:null,image:libraryImageFor([cluster.entities[0]]),
   breaking:breaking.breaking?{expiresAt:breaking.expiresAt!,reason:breaking.reason!}:null,lease,dailyLimit:settings.dailyStoryLimit});
  if(!slug){await claimClusterSources(cluster.key,urls,item.id,'review');result.review++;continue}
  await claimClusterSources(cluster.key,urls,item.id,'published');
  result.published++;
  recent.push(entityKey(cluster.entities[0]));
  if(method==='fact_brief')result.factBriefs++;
  if(breaking.breaking){
   result.breaking++;
   await raiseEngineBreakingFlag({candidateId:item.id,headline:saved.draft.headline,slug,expiresAt:breaking.expiresAt!}).catch(()=>false);
  }
  }catch{result.failed++}
 }
 return result;
}
