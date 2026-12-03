import type {NewsProviderAttempt} from '@/lib/shared/urban-news';
import type {EngineProvider} from './provider-catalog';

/**
 * Release 5 provider failover. A job walks an ordered provider chain:
 *  - a candidate marked `skip` (daily cap reached, rate-limit backoff, monthly
 *    budget) is passed over with the reason recorded and NO network request;
 *  - each real try is written to the ledger before the request is sent;
 *  - provider_finish_unsafe (incl. 'length'/'max_tokens'), 429 and 5xx/network
 *    failures fall through to the next provider, with the reason logged;
 *  - any other failure (copying, invented evidence, invalid output, timeout with
 *    an unknown outcome, rejected key) stops the chain so a person looks at it.
 * When every candidate has failed or been skipped the result is `exhausted`:
 * the caller ends the job as 'needs_human' and saves no draft.
 */
export const FALL_THROUGH_CODES:ReadonlySet<string>=new Set(['provider_finish_unsafe','provider_rate_limited','provider_unavailable']);

export type ChainCandidate={provider:EngineProvider;model:string;reservedCents:number;skip?:string|null};
export type ChainUsage={inputTokens:number;outputTokens:number};
export type ChainDeps<T>={
 /** Durable ledger row before any request; may return null when there is no ledger. Throwing stops the chain. */
 start:(candidate:ChainCandidate)=>Promise<number|null>;
 finish:(id:number|null,outcome:'succeeded'|'failed',code:string|null,usage?:ChainUsage)=>Promise<void>;
 skip:(candidate:ChainCandidate,reason:string)=>Promise<void>;
 call:(candidate:ChainCandidate)=>Promise<{value:T;usage:ChainUsage}>;
 /** Reason log for operators. Receives provider, model and a bounded code only - never keys or text. */
 log?:(line:string)=>void;
};
export type ChainSuccess<T>={ok:true;provider:EngineProvider;model:string;value:T;usage:ChainUsage;attempts:NewsProviderAttempt[];reservedCents:number};
export type ChainFailure={ok:false;code:string;error:unknown;exhausted:boolean;attempts:NewsProviderAttempt[];reservedCents:number};

export const errorCode=(error:unknown)=>error instanceof Error&&/^[a-z0-9_]{1,80}$/.test(error.message)?error.message:'provider_unavailable';

/**
 * Walk the chain. `fallbacks` is only evaluated when the first candidate does
 * not succeed, so a healthy primary costs no extra readiness or key reads.
 */
export async function runProviderChain<T>(first:ChainCandidate|null,fallbacks:()=>Promise<ChainCandidate[]>,deps:ChainDeps<T>):Promise<ChainSuccess<T>|ChainFailure>{
 const attempts:NewsProviderAttempt[]=[],log=deps.log??(()=>{});
 let reservedCents=0,lastCode='needs_human',lastError:unknown=null,expanded=false,queue:ChainCandidate[]=first?[first]:[];
 const tried=new Set<EngineProvider>();
 while(true){
  if(!queue.length){
   if(expanded)break;
   expanded=true;
   queue=(await fallbacks()).filter(candidate=>!tried.has(candidate.provider)&&candidate.provider!==first?.provider);
   continue;
  }
  const candidate=queue.shift()!;
  if(tried.has(candidate.provider))continue;
  tried.add(candidate.provider);
  if(candidate.skip){
   attempts.push({provider:candidate.provider,model:candidate.model,outcome:'skipped',code:candidate.skip});
   log(`[urban-news] provider skipped: ${candidate.provider} ${candidate.model} (${candidate.skip})`);
   await deps.skip(candidate,candidate.skip).catch(()=>{});
   continue;
  }
  const id=await deps.start(candidate);
  reservedCents+=candidate.reservedCents;
  try{
   const {value,usage}=await deps.call(candidate);
   attempts.push({provider:candidate.provider,model:candidate.model,outcome:'succeeded',code:null});
   await deps.finish(id,'succeeded',null,usage).catch(()=>{});
   return {ok:true,provider:candidate.provider,model:candidate.model,value,usage,attempts,reservedCents};
  }catch(error){
   const code=errorCode(error);
   attempts.push({provider:candidate.provider,model:candidate.model,outcome:'failed',code});
   await deps.finish(id,'failed',code).catch(()=>{});
   lastCode=code;lastError=error;
   if(!FALL_THROUGH_CODES.has(code)){
    log(`[urban-news] provider chain stopped: ${candidate.provider} ${candidate.model} (${code})`);
    return {ok:false,code,error,exhausted:false,attempts,reservedCents};
   }
   log(`[urban-news] provider fell through: ${candidate.provider} ${candidate.model} (${code})`);
  }
 }
 return {ok:false,code:lastCode,error:lastError,exhausted:true,attempts,reservedCents};
}
