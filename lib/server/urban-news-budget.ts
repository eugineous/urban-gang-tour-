import type {UrbanNewsBudget} from '@/lib/shared/urban-news';
import {ENGINE_DRAFT_MODELS,ENGINE_PROVIDERS,EXTRA_NEWS_PROVIDERS,isEngineProvider,reserveEngineDraftCents,type EngineProvider} from './news-engine/provider-catalog';

/** A deliberately conservative per-dispatch allowance, not a price quotation. */
export const DEFAULT_NEWS_BUDGET:UrbanNewsBudget={
 monthlyLimitCents:500,reservedCents:0,revision:0,
 enabledProviders:{qwen:true,gemini:false,openai:false,nvidia:false}
};
export function reserveNewsDraftCents(provider:EngineProvider,model:string):number{
 if(!isEngineProvider(provider))throw Error('invalid_news_provider');
 return reserveEngineDraftCents(provider,model);
}

/**
 * Release 5 provider routing. A job tries its providers in this order (the
 * saved primary drafting provider always goes first). Only providers the owner
 * has switched on and holds a key for are ever tried.
 */
export const PROVIDER_CHAINS={
 drafting:['anthropic','openai','gemini','deepseek'],
 classification:['groq','mistral','openrouter'],
} as const satisfies Record<string,readonly EngineProvider[]>;
export type ProviderJob=keyof typeof PROVIDER_CHAINS;

/** The cheap model used for the yes/no breaking check, per provider. Each is on the drafting allowlist. */
export const CLASSIFIER_MODELS:Partial<Record<EngineProvider,string>>={
 groq:'llama-3.3-70b-versatile',mistral:'mistral-small-latest',openrouter:'meta-llama/llama-3.3-70b-instruct',
 anthropic:'claude-haiku-5-5',deepseek:'deepseek-chat',qwen:'qwen-flash',gemini:'gemini-3.5-flash-lite',openai:'gpt-4.1-mini',
};
/** A breaking check sends a few headlines and reads one boolean: one cent covers it with room to spare. */
export const CLASSIFICATION_RESERVE_CENTS=1;

/**
 * Network attempts per provider per UTC day (drafts and checks together). A
 * provider at its cap is skipped without any request. The owner may lower or
 * raise a cap through the budget's optional dailyCaps (0 stops the provider).
 */
export const DEFAULT_PROVIDER_DAILY_CAPS:Record<EngineProvider,number>={
 anthropic:20,openai:20,gemini:30,deepseek:30,qwen:40,nvidia:40,groq:200,mistral:200,openrouter:100,
};
export const MAX_PROVIDER_DAILY_CAP=1000;
export function providerDailyCap(budget:Pick<UrbanNewsBudget,'dailyCaps'>|null|undefined,provider:EngineProvider):number{
 const saved=budget?.dailyCaps?.[provider];
 return typeof saved==='number'&&Number.isInteger(saved)&&saved>=0&&saved<=MAX_PROVIDER_DAILY_CAP?saved:DEFAULT_PROVIDER_DAILY_CAPS[provider];
}
export function validProviderDailyCaps(value:unknown):value is Partial<Record<EngineProvider,number>>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 return Object.entries(value).every(([key,cap])=>isEngineProvider(key)&&typeof cap==='number'&&Number.isInteger(cap)&&cap>=0&&cap<=MAX_PROVIDER_DAILY_CAP);
}
/**
 * The cost-conscious model a FALLBACK provider drafts with (the saved primary
 * always keeps the owner's chosen model). Never the provider's most expensive
 * model: a failover draft must not burn the $3-5 monthly budget or a low daily
 * cap. Each is on that provider's drafting allowlist.
 */
export const FALLBACK_DRAFT_MODELS:Record<EngineProvider,string>={
 anthropic:'claude-sonnet-5-5',openai:'gpt-4.1-mini',gemini:'gemini-3.5-flash-lite',deepseek:'deepseek-chat',qwen:'qwen-flash',
 nvidia:'nvidia/nemotron-3.5-lightning-30b-a3b',groq:'llama-3.3-70b-versatile',mistral:'mistral-small-latest',openrouter:'meta-llama/llama-3.3-70b-instruct',
};
/** The model a provider uses for a job in the failover chain: the classifier model, or the fallback drafting model. */
export function chainModel(provider:EngineProvider,job:ProviderJob):string{
 const allowed=ENGINE_DRAFT_MODELS[provider];
 const pick=job==='classification'?CLASSIFIER_MODELS[provider]:FALLBACK_DRAFT_MODELS[provider];
 return pick&&allowed.includes(pick)?pick:allowed[0];
}

/** Release 2 providers are optional switches; a missing switch means disabled. dailyCaps is optional. */
export function validNewsBudget(value:unknown):value is Pick<UrbanNewsBudget,'monthlyLimitCents'|'enabledProviders'|'dailyCaps'>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const data=value as Record<string,unknown>,enabled=data.enabledProviders;
 if(Object.keys(data).some(key=>!['monthlyLimitCents','enabledProviders','dailyCaps'].includes(key)))return false;
 if(Object.hasOwn(data,'dailyCaps')&&!validProviderDailyCaps(data.dailyCaps))return false;
 if(typeof data.monthlyLimitCents!=='number'||!Number.isInteger(data.monthlyLimitCents)||data.monthlyLimitCents<300||data.monthlyLimitCents>500)return false;
 if(!enabled||typeof enabled!=='object'||Array.isArray(enabled))return false;
 const e=enabled as Record<string,unknown>,keys=Object.keys(e);
 const optional=['nvidia',...EXTRA_NEWS_PROVIDERS];
 return keys.every(k=>['qwen','gemini','openai',...optional].includes(k))&&optional.every(k=>!Object.hasOwn(e,k)||typeof e[k]==='boolean')&&['qwen','gemini','openai'].every(k=>typeof e[k]==='boolean');
}
/** True when the provider has an explicit owner switch turned on. */
export function providerEnabled(budget:Pick<UrbanNewsBudget,'enabledProviders'>,provider:EngineProvider):boolean{
 return (budget.enabledProviders as Record<string,boolean|undefined>)[provider]===true;
}
export function budgetAllows(usedCents:number,newReservationCents:number,limitCents:number):boolean{
 return [usedCents,newReservationCents,limitCents].every(n=>Number.isSafeInteger(n)&&n>=0)
  &&limitCents>=300&&limitCents<=500
  &&usedCents+newReservationCents<=limitCents;
}
export {ENGINE_PROVIDERS};
