// Adapter from the magazine copy writer to the existing Urban News provider
// chain. Keys come from the same encrypted store / Worker secrets the news desk
// uses (getUrbanNewsProviderKey); each provider's daily cap and rate-limit
// backoff are honoured and every try is written to the shared attempts ledger,
// so the magazine never spends outside the owner's news budget controls.
// Keys never leave this module and are never logged.
import {draftFromEvidence} from '../urban-news-providers';
import {runProviderChain,type ChainCandidate} from '../news-engine/failover';
import {getUrbanNewsProviderKey,providerAttemptStats,startProviderAttempt,finishProviderAttempt,skipProviderAttempt} from '../urban-news-secrets';
import {PROVIDER_CHAINS,chainModel,providerDailyCap,reserveNewsDraftCents} from '../urban-news-budget';
import type {EngineProvider} from '../news-engine/provider-catalog';
import type {CopyWriter} from './copy';

/** Null when no drafting provider has a key: the issue is written from templates. */
export async function newsChainWriter(issueId:string):Promise<CopyWriter|null>{
 const keys=new Map<EngineProvider,string>();
 for(const provider of PROVIDER_CHAINS.drafting as readonly EngineProvider[]){
  const key=await getUrbanNewsProviderKey(provider).catch(()=>null);
  if(key)keys.set(provider,key);
 }
 if(!keys.size)return null;
 const runId='magazine:'+issueId;
 return async(input,voice)=>{
  const stats=await providerAttemptStats().catch(()=>({used:{},backoff:[]} as {used:Partial<Record<EngineProvider,number>>;backoff:EngineProvider[]}));
  const candidates:ChainCandidate[]=[...keys.keys()].map(provider=>{
   const model=chainModel(provider,'drafting');
   const skip=stats.backoff.includes(provider)?'provider_backoff':(stats.used[provider]??0)>=providerDailyCap(null,provider)?'provider_daily_cap':null;
   return {provider,model,reservedCents:reserveNewsDraftCents(provider,model),skip};
  });
  const chain=await runProviderChain(candidates[0]??null,async()=>candidates.slice(1),{
   start:candidate=>startProviderAttempt({job:'draft',runId,provider:candidate.provider,model:candidate.model,reservedCents:candidate.reservedCents}),
   finish:(id,outcome,code,usage)=>finishProviderAttempt(id,outcome,code,usage),
   skip:(candidate,reason)=>skipProviderAttempt({job:'draft',runId,provider:candidate.provider,model:candidate.model},reason),
   call:async candidate=>{const result=await draftFromEvidence(candidate.provider,candidate.model,keys.get(candidate.provider)??'',input,voice);return {value:result.draft,usage:result.usage}},
   log:line=>console.warn(line.replace('[urban-news]','[magazine]')),
  });
  return chain.ok?{draft:chain.value,provider:chain.provider}:null;
 };
}
