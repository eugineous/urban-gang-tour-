import type {NewsCategory} from '@/lib/shared/urban-news';

/** Owner decision (Release 2): exactly three editions. */
export type NewsEdition='kenya'|'east-africa'|'global';
export const EAST_AFRICA_MARKETS=['UG','TZ','RW','BI','SS','SO','ET'] as const;

export function editionFor(country:string):NewsEdition{
 const code=String(country||'').toUpperCase();
 if(code==='KE')return 'kenya';
 if((EAST_AFRICA_MARKETS as readonly string[]).includes(code))return 'east-africa';
 return 'global';
}

export const BYLINES={
 eugine:{name:'Eugine Micah',href:'/author/eugine-micah'},
 lucy:{name:'Lucy Ogunde',href:'/author/lucy-ogunde'},
} as const;
export type Byline=typeof BYLINES[keyof typeof BYLINES];

/** Shown on every automatically compiled story, beside the source list. */
export const COMPILED_LINE='Compiled by Urban News from the sources listed below.';

/**
 * Deterministic byline. A desk named in the owner rule decides first
 * (Music/Sport -> Eugine Micah; Screen/Style/Culture -> Lucy Ogunde); the
 * remaining desks (celebrity, creators) follow the edition (Kenya -> Eugine
 * Micah; East Africa and Global -> Lucy Ogunde).
 */
export function bylineFor(country:string,category:NewsCategory):Byline{
 if(category==='music'||category==='sport')return BYLINES.eugine;
 if(category==='screen'||category==='style'||category==='culture')return BYLINES.lucy;
 return editionFor(country)==='kenya'?BYLINES.eugine:BYLINES.lucy;
}

const AUTHORS=new Set<string>([BYLINES.eugine.name,BYLINES.lucy.name]);
export const isHostByline=(name:unknown)=>typeof name==='string'&&AUTHORS.has(name);
