import {COMPILED_LINE,NEWS_DESK} from '@/lib/shared/urban-news-editing';

/** Owner decision (Release 2): exactly three editions. */
export type NewsEdition='kenya'|'east-africa'|'global';
export const EAST_AFRICA_MARKETS=['UG','TZ','RW','BI','SS','SO','ET'] as const;

export function editionFor(country:string):NewsEdition{
 const code=String(country||'').toUpperCase();
 if(code==='KE')return 'kenya';
 if((EAST_AFRICA_MARKETS as readonly string[]).includes(code))return 'east-africa';
 return 'global';
}

export {COMPILED_LINE,NEWS_DESK};

/** Automated copy must credit the desk and identify its sources. */
export function isDeskBrief(draft:{author:string;disclosure:string}){
 return draft.author===NEWS_DESK.name&&draft.disclosure?.startsWith(COMPILED_LINE)===true;
}
