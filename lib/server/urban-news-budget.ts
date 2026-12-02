import type {UrbanNewsBudget} from '@/lib/shared/urban-news';
import {EXTRA_NEWS_PROVIDERS,isEngineProvider,reserveEngineDraftCents,type EngineProvider} from './news-engine/provider-catalog';

/** A deliberately conservative per-dispatch allowance, not a price quotation. */
export const DEFAULT_NEWS_BUDGET:UrbanNewsBudget={
 monthlyLimitCents:500,reservedCents:0,revision:0,
 enabledProviders:{qwen:true,gemini:false,openai:false,nvidia:false}
};
export function reserveNewsDraftCents(provider:EngineProvider,model:string):number{
 if(!isEngineProvider(provider))throw Error('invalid_news_provider');
 return reserveEngineDraftCents(provider,model);
}
/** Release 2 providers are optional switches; a missing switch means disabled. */
export function validNewsBudget(value:unknown):value is Pick<UrbanNewsBudget,'monthlyLimitCents'|'enabledProviders'>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const data=value as Record<string,unknown>,enabled=data.enabledProviders;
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
