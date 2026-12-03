import {NEWS_CATEGORIES} from './urban-news';
import categories from '@/ui/data/news-categories.json';
import {newestPublishedFirst} from './newsroom-chronology';
import {editionFor,newsEdition,parseNewsEdition,type NewsEditionId} from './news-preferences';

export const NEWS_PAGE_SIZE=12;
/** In news mode `edition` selects the page; `country` is only a legacy single-market filter kept for older callers. */
export type NewsArchiveQuery={q:string;category:string;page:number;edition?:NewsEditionId;country?:string};
export type NewsArchiveParams=Record<string,string|string[]|undefined>;
export type NewsArchiveOptions={newsMode?:boolean;edition?:NewsEditionId};
type Story={id?:string;slug?:string;headline:string;section?:string;dek?:string;description?:string;date?:unknown;datePublished?:unknown;newsCountry?:string;categories?:string[]};

/** Duplicate/unknown inputs never become alternate archive URLs or unbounded offsets. */
export function newsArchiveQuery(params:NewsArchiveParams={},options:NewsArchiveOptions={}):NewsArchiveQuery{
 const single=(key:string)=>typeof params[key]==='string'?params[key] as string:'';
 const page=single('page'),category=single('category');
 const edition=options.edition??parseNewsEdition(single('edition'))??legacyCountryEdition(single('country'))??'ke';
 return {q:single('q').slice(0,200).trim(),category:(options.newsMode?NEWS_CATEGORIES.some(value=>value===category):categories.categories.some(value=>value.id===category))?category:'all',page:/^[1-9]\d{0,5}$/.test(page)?Number(page):1,...(options.newsMode?{edition}:{})};
}

/**
 * Old /news?country=XX links: KE is Kenya, the seven East African markets are
 * East Africa, "Global" and every other two-letter code is Global. A value that
 * is not a country code at all is ignored (the reader lands on Kenya).
 */
export function legacyCountryEdition(raw:string):NewsEditionId|undefined{
 const code=raw.trim();
 if(/^(?:global|world)$/i.test(code))return 'global';
 return /^[a-z]{2}$/i.test(code)?editionFor(code):undefined;
}

/** The edition a query belongs to: its edition, else the edition of a legacy country filter, else Kenya. */
export function queryEdition(query:Pick<NewsArchiveQuery,'edition'|'country'>):NewsEditionId{
 return query.edition??(query.country?legacyCountryEdition(query.country)??'ke':'ke');
}

/** Every edition has exactly one path (Kenya is /news); filters and pages are the only query parameters. */
export function newsArchiveHref(query:NewsArchiveQuery,page=query.page):string{
 const params=new URLSearchParams();
 if(query.q)params.set('q',query.q);
 if(query.category!=='all')params.set('category',query.category);
 if(page>1)params.set('page',String(page));
 const path=query.edition||query.country?newsEdition(queryEdition(query)).path:'/news';
 return path+(params.size?'?'+params.toString():'');
}

/**
 * The news-desk API URL for one page of cards. The edition lives in the page
 * path, which the API path replaces, so a non-Kenya edition travels as
 * ?edition=<slug>; without it the API would answer with Kenya stories.
 */
export function newsDeskCardsHref(query:NewsArchiveQuery,page=query.page):string{
 const params=new URLSearchParams();
 if(query.q)params.set('q',query.q);
 if(query.category!=='all')params.set('category',query.category);
 if(page>1)params.set('page',String(page));
 const edition=query.edition||query.country?queryEdition(query):'ke';
 if(edition!=='ke')params.set('edition',newsEdition(edition).slug);
 params.set('include','cards');
 return '/api/site-data/news-desk?'+params.toString();
}

export function newsStoryCategory(story:Story,options:NewsArchiveOptions={}){
 if(options.newsMode){const id=story.section?.toLowerCase().trim();return NEWS_CATEGORIES.includes(id as typeof NEWS_CATEGORIES[number])?{id:id!,label:id!.charAt(0).toUpperCase()+id!.slice(1)}:undefined;}
 const id=story.slug??story.id??'',mapped=(categories.byPost as Record<string,string>)[id];
 const section=(story.section||'').toLowerCase().trim();
 const fallback=/school|campus/.test(section)?'schools':/event|recap|concert|festival/.test(section)?'events':/talent|culture/.test(section)?'culture':/eugine|lucy|people|hosts/.test(section)?'people':/partner|sponsor/.test(section)?'partners':/update|tour/.test(section)?'updates':undefined;
 return categories.categories.find(category=>category.id===(mapped||fallback)||category.label.toLowerCase()===section);
}

function inEdition(story:Story,query:NewsArchiveQuery){
 if(query.edition)return editionFor(story.newsCountry)===query.edition;
 return !query.country||story.newsCountry?.toUpperCase()===query.country.toUpperCase();
}

/** Only accepts the already-public feed; never changes editorial eligibility. */
export function newsArchive<T extends Story>(posts:readonly T[],query:NewsArchiveQuery,options:NewsArchiveOptions={}){
 const seen=new Set<string>();
 const published=newestPublishedFirst(posts).filter(story=>{const id=story.slug??story.id;if(!id||seen.has(id))return false;seen.add(id);return true;});
 const search=query.q.toLowerCase();
 const matches=published.filter(story=>(query.category==='all'||newsStoryCategory(story,options)?.id===query.category||story.categories?.includes(query.category))&&(!options.newsMode||inEdition(story,query))&&`${story.headline} ${story.dek??story.description??''} ${story.section||''} ${(story.slug??story.id??'').replaceAll('-',' ')}`.toLowerCase().includes(search));
 const pageSize=options.newsMode&&query.category!=='all'&&!query.q?10:NEWS_PAGE_SIZE;
 const pageCount=Math.max(1,Math.ceil(matches.length/pageSize));
 return {published,matches,pageCount,visible:matches.slice((query.page-1)*pageSize,query.page*pageSize)};
}
