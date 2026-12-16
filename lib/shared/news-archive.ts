import {kenyaLeadPick} from './news-ranking';
import {NEWS_CATEGORIES} from './urban-news';
import categories from '@/ui/data/news-categories.json';
import {newestPublishedFirst} from './newsroom-chronology';
import {editionFor,newsEdition,parseNewsEdition,type NewsEditionId} from './news-preferences';
import {collapseNewsEvents} from './news-event-key';
import {publicationDate} from './publication-date';

export const NEWS_PAGE_SIZE=12;
/** In news mode `edition` selects the page; `country` is only a legacy single-market filter kept for older callers. */
export type NewsArchiveQuery={q:string;category:string;page:number;edition?:NewsEditionId;country?:string};
export type NewsArchiveParams=Record<string,string|string[]|undefined>;
export type NewsArchiveOptions={now?:number;newsMode?:boolean;edition?:NewsEditionId};
type Story={id?:string;slug?:string;href?:string;headline:string;section?:string;dek?:string;description?:string;date?:unknown;datePublished?:unknown;newsCountry?:string;categories?:string[];
  /** Source URLs for event identity (C1). Stories without them are never collapsed. */
  urls?:readonly string[];
  /** An automated chart story (chart guard: one per artist per week, at most CHART_STORIES_PER_PAGE per page). */
  chart?:boolean;
  /** Normalized artist of a chart story. */
  artist?:string;
};

/** Chart stories allowed on one list page (until the chart lane publishes only on a change, Group B). */
export const CHART_STORIES_PER_PAGE=2;
const WEEK=7*86400_000;
/** Publication instant in ms (date-only legacy posts at Nairobi midnight), 0 when unknown. Same clock as newestPublishedFirst. */
const time=(story:Story)=>{
  const value=publicationDate(story.datePublished??story.date)?.dateTime;
  if(!value)return 0;
  return Date.parse(value.length===10?`${value}T00:00:00+03:00`:value)||0;
};

const collapsed=new WeakMap<readonly object[],object[]>();
/**
 * One story per event (C1 sameNewsEvent): a brief and a chart story about the
 * same song, or two briefs citing each other's article, become the newest
 * version. Stories without `urls` pass through. Every collapse is logged.
 * Memoised on the input array, so one read per request does the work once.
 */
export function collapseSameEvents<T extends Story>(stories:readonly T[]):T[]{
  const hit=collapsed.get(stories);
  if(hit)return hit as T[];
  const keyed=stories.filter(story=>story.urls!==undefined);
  const survivors=new Set(collapseNewsEvents(keyed,story=>({headline:story.headline,urls:story.urls,publishedAt:time(story)||null}),(a,b)=>time(b)-time(a),(kept,dropped)=>{
    console.info('[urban-news] collapsed duplicate story',JSON.stringify({kept:kept.href??kept.slug??kept.id,dropped:dropped.href??dropped.slug??dropped.id}));
  }));
  const result=stories.filter(story=>story.urls===undefined||survivors.has(story));
  collapsed.set(stories,result);
  return result;
}

/**
 * Read-side chart guard: a newer chart story about the same artist within a
 * week hides the older one, and no list page carries more than
 * CHART_STORIES_PER_PAGE chart stories (later ones move down, nothing else
 * changes order). Input must be newest first.
 */
export function guardChartStories<T extends Story>(stories:readonly T[],pageSize:number):T[]{
  const kept:T[]=[];
  const newest=new Map<string,number>();
  for(const story of stories){
    if(!story.chart){kept.push(story);continue}
    const artist=story.artist||story.headline.toLowerCase(),seen=newest.get(artist),at=time(story);
    if(seen!==undefined&&seen-at<WEEK)continue;
    newest.set(artist,at);kept.push(story);
  }
  const charts=kept.filter(story=>story.chart),others=kept.filter(story=>!story.chart);
  const out:T[]=[];
  let pageCharts=0;
  while(charts.length||others.length){
    if(out.length%pageSize===0)pageCharts=0;
    const chartFirst=charts.length&&(!others.length||time(charts[0])>=time(others[0]));
    const next=chartFirst&&pageCharts<CHART_STORIES_PER_PAGE||!others.length?charts.shift()!:others.shift()!;
    if(next.chart)pageCharts++;
    out.push(next);
  }
  return out;
}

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
const publishedCache=new WeakMap<readonly object[],{length:number;result:object[]}>();
/** Newest first, one per id, one per event (collapseSameEvents). Memoised on the input array. */
export function publishedNews<T extends Story>(posts:readonly T[]):T[]{
 const hit=publishedCache.get(posts);
 if(hit&&hit.length===posts.length)return hit.result as T[];
 const seen=new Set<string>();
 const result=collapseSameEvents(newestPublishedFirst(posts).filter(story=>{const id=story.slug??story.id;if(!id||seen.has(id))return false;seen.add(id);return true;}));
 publishedCache.set(posts,{length:posts.length,result});
 return result;
}

export function newsArchive<T extends Story>(posts:readonly T[],query:NewsArchiveQuery,options:NewsArchiveOptions={}){
 const published=publishedNews(posts);
 const search=query.q.toLowerCase();
 const found=published.filter(story=>(query.category==='all'||newsStoryCategory(story,options)?.id===query.category||story.categories?.includes(query.category))&&(!options.newsMode||inEdition(story,query))&&`${story.headline} ${story.dek??story.description??''} ${story.section||''} ${(story.slug??story.id??'').replaceAll('-',' ')}`.toLowerCase().includes(search));
 const pageSize=options.newsMode&&query.category!=='all'&&!query.q?10:NEWS_PAGE_SIZE;
 // Bring an active pick into the first window before chart limits and
 // pagination. Do not reorder searches, category views or publishedNews.
 const now=options.now;
 if(options.newsMode&&query.edition==='ke'&&query.category==='all'&&!query.q&&now!==undefined){
   const index=found.findIndex(story=>kenyaLeadPick(story,now));
   if(index>0)found.unshift(...found.splice(index,1));
 }
 // Search shows every match; browsing applies the chart guard.
 const matches=options.newsMode&&!query.q?guardChartStories(found,pageSize):found;
 const pageCount=Math.max(1,Math.ceil(matches.length/pageSize));
 return {published,matches,pageCount,visible:matches.slice((query.page-1)*pageSize,query.page*pageSize)};
}
