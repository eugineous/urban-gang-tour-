import {nativeLocale,type InterfaceLocale} from '@/lib/i18n/locale';
import {NEWS_CATEGORIES,type NewsCategory} from './urban-news';

/** Selection is a reading preference, never evidence of an operational local desk. */
export const NEWS_MARKETS=[
 {code:'KE',name:'Kenya'}, {code:'UG',name:'Uganda'}, {code:'TZ',name:'Tanzania'},
 {code:'SO',name:'Somalia'}, {code:'GB',name:'United Kingdom'}, {code:'US',name:'United States'},
 {code:'SE',name:'Sweden'}, {code:'NL',name:'Netherlands'}, {code:'KZ',name:'Kazakhstan'},
 {code:'IN',name:'India'}, {code:'NG',name:'Nigeria'}, {code:'ZA',name:'South Africa'},
 {code:'GH',name:'Ghana'}, {code:'RW',name:'Rwanda'}, {code:'Global',name:'Global'},
] as const;
export type NewsMarketCode=typeof NEWS_MARKETS[number]['code'];
export type NewsPreferences=Readonly<{
 homeMarket:NewsMarketCode;
 followedMarkets:readonly NewsMarketCode[];
 topics:readonly NewsCategory[];
 language:InterfaceLocale;
}>;
export const DEFAULT_NEWS_PREFERENCES:NewsPreferences=Object.freeze({homeMarket:'KE',followedMarkets:Object.freeze([]),topics:Object.freeze([]),language:'en'});
export function isNewsMarket(value:unknown):value is NewsMarketCode{return NEWS_MARKETS.some(market=>market.code===value)}
export function parseNewsPreferences(value:unknown):NewsPreferences|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length!==4||Object.keys(v).some(key=>!['homeMarket','followedMarkets','topics','language'].includes(key))||!isNewsMarket(v.homeMarket)||!nativeLocale(v.language)||!Array.isArray(v.followedMarkets)||v.followedMarkets.length>10||v.followedMarkets.some(m=>!isNewsMarket(m))||!Array.isArray(v.topics)||v.topics.length>14||v.topics.some(topic=>!NEWS_CATEGORIES.includes(topic)))return null;
 const followedMarkets=[...new Set(v.followedMarkets)] as NewsMarketCode[],topics=[...new Set(v.topics)] as NewsCategory[];
 if(followedMarkets.length>5||topics.length>7)return null;
 return Object.freeze({homeMarket:v.homeMarket,followedMarkets:Object.freeze(followedMarkets),topics:Object.freeze(topics),language:v.language as InterfaceLocale});
}
export function newsMarketName(code:string,locale='en'):string{
 if(code==='Global')return 'Global';
 try{return new Intl.DisplayNames([locale],{type:'region'}).of(code)||code}catch{return NEWS_MARKETS.find(m=>m.code===code)?.name||code}
}

/**
 * Urban News publishes exactly three editions. A story's newsCountry stays an
 * internal source attribute; readers only ever see the edition it belongs to.
 */
export const NEWS_EDITIONS=[
 {id:'ke',name:'Kenya',path:'/news',slug:'kenya'},
 {id:'ea',name:'East Africa',path:'/news/east-africa',slug:'east-africa'},
 {id:'global',name:'Global',path:'/news/global',slug:'global'},
] as const;
export type NewsEditionId=typeof NEWS_EDITIONS[number]['id'];
export type NewsEdition=typeof NEWS_EDITIONS[number];
/** Kenya has its own edition; these neighbours make up East Africa. */
export const EAST_AFRICA_COUNTRIES=['UG','TZ','RW','BI','SS','SO','ET'] as const;
export function isNewsEditionId(value:unknown):value is NewsEditionId{return NEWS_EDITIONS.some(edition=>edition.id===value)}
/** KE -> Kenya; UG, TZ, RW, BI, SS, SO, ET -> East Africa; any other country, "Global" or no country -> Global. */
export function editionFor(country?:string|null):NewsEditionId{
 const code=typeof country==='string'?country.trim().toUpperCase():'';
 if(code==='KE')return 'ke';
 return (EAST_AFRICA_COUNTRIES as readonly string[]).includes(code)?'ea':'global';
}
export function newsEdition(id:NewsEditionId):NewsEdition{return NEWS_EDITIONS.find(edition=>edition.id===id)!}
/** Accepts an edition id ("ea") or URL slug ("east-africa"); anything else is unknown. */
export function parseNewsEdition(value:unknown):NewsEditionId|undefined{
 if(typeof value!=='string')return undefined;
 const raw=value.trim().toLowerCase();
 return NEWS_EDITIONS.find(edition=>edition.id===raw||edition.slug===raw)?.id;
}
