// Issue builder. On the 1st of each month (Africa/Nairobi) the previous month's
// issue is assembled from OUR OWN published Urban News stories (ranked by reads,
// then recency, per edition), our chart tracking and UGT events, then written up
// by the AI provider chain (or templates) and stored as a 'built' issue that the
// renderer (GitHub Actions, scripts/magazine/render.mjs) turns into the PDF and
// carousel. Idempotent: the build claim in store.ts admits one builder per month.
import {hasDb,q} from '../db';
import {getPublicPostPredicate} from '../editorial-publication';
import {readPublicEvents,type PublicEvent} from '../public-events';
import {editionFor} from '../news-engine/editions';
import {EDITION_LABEL,MAGAZINE_BYLINE,MAGAZINE_MIN_STORIES,defaultIssueTitle,isIssueId,issueWindow,previousIssueId,isReleaseDay,type MagazineChartRow,type MagazineCover,type MagazineEdition,type MagazineEvent,type MagazineIssue,type MagazinePromo,type MagazineSections,type MagazineStory} from '@/lib/shared/magazine';
import {chartCard,editionCard,magazineImage} from './images';
import {writeIssueCopy,type CopyWriter,type IssueCopy} from './copy';
import {abandonIssueBuild,claimIssueBuild,getIssue,saveBuiltIssue} from './store';

export type SourceStory={slug:string;headline:string;dek:string;body:unknown;section:string;image:string;imageAlt:string|null;imageRights:string|null;country:string|null;author:string|null;publishedAt:string;urbanNews:boolean;reads:number};
export type SourceChart={market:string;artist:string;track:string;peak:number;daysOn:number};
export type IssueSources={stories:SourceStory[];charts:SourceChart[];events:PublicEvent[]};

const text=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const SLUG=/^[a-z0-9][a-z0-9-]{0,159}$/;
const isChartSlug=(slug:string)=>slug.includes('-apple-music-chart-');
function bodyOf(value:unknown,max:number):string[]{
 let raw=value;if(typeof raw==='string'){try{raw=JSON.parse(raw)}catch{return []}}
 if(!Array.isArray(raw))return [];
 return raw.map(item=>typeof item==='string'?text(item,1400):item&&typeof item==='object'&&typeof (item as {text?:unknown}).text==='string'?text((item as {text:string}).text,1400):'').filter(p=>p.length>=20).slice(0,max);
}
function storyOf(row:SourceStory,bodyParagraphs:number):MagazineStory|null{
 if(!SLUG.test(row.slug))return null;
 const headline=text(row.headline,200);if(!headline)return null;
 const country=text(row.country,8)||'KE',edition:MagazineEdition=row.urbanNews?editionFor(country):'kenya';
 // Urban News snapshots state their image rights; only owned/licensed art is printed.
 const rightsOk=!row.urbanNews||row.imageRights==='owned'||row.imageRights==='licensed';
 const image=rightsOk?magazineImage(row.image,row.imageAlt,headline):null;
 const published=Date.parse(row.publishedAt);
 return {slug:row.slug,headline,dek:text(row.dek,400),body:bodyOf(row.body,bodyParagraphs),edition,category:text(row.section,40)||'News',reads:Math.max(0,Math.trunc(Number(row.reads)||0)),
  publishedAt:Number.isFinite(published)?new Date(published).toISOString():new Date(0).toISOString(),image,author:text(row.author,80)||MAGAZINE_BYLINE};
}
const rank=(a:MagazineStory,b:MagazineStory)=>b.reads-a.reads||Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||a.slug.localeCompare(b.slug);
function eventOf(event:PublicEvent):MagazineEvent{
 return {slug:event.slug,name:text(event.name,160),date:event.eventDate,dateLabel:text(event.dateLabel,80),venue:text(event.venue,120),city:text(event.city,80),image:magazineImage(event.image,event.name+' poster',event.name+' poster')};
}
export const HOUSE_PROMOS:MagazinePromo[]=[
 {title:'Advertise with Urban News',body:'Put your brand in front of the city every month, in print-style issues, on the site and across our socials.',href:'/advertise'},
 {title:'Tickets on Urban Gang Tour',body:'The next tour stop is a tap away. Get your tickets before they are gone.',href:'/events'},
 {title:'Wear the tour',body:'Official Urban Gang Tour merchandise, made for the crowd.',href:'/shop'},
 {title:'Never miss a story',body:'Switch on Urban News alerts for breaking entertainment news.',href:'/news'},
];

export type AssembledIssue={cover:MagazineCover;sections:MagazineSections;copyInput:Parameters<typeof writeIssueCopy>[0];storyCount:number};
/**
 * Pure assembly from fixture-able sources. Stories outside the month window or
 * unparseable are dropped; the cover is the most-read story with printable art.
 */
export function assembleIssue(issueId:string,sources:IssueSources):AssembledIssue{
 if(!isIssueId(issueId))throw Error('invalid_issue');
 const {start,end}=issueWindow(issueId),from=Date.parse(start),to=Date.parse(end);
 const seen=new Set<string>();
 const stories=sources.stories.filter(row=>{const at=Date.parse(row.publishedAt);return Number.isFinite(at)&&at>=from&&at<to&&!seen.has(row.slug)&&seen.add(row.slug)})
  .map(row=>storyOf(row,0)).filter((s):s is MagazineStory=>!!s).sort(rank);
 const chartStories=stories.filter(s=>isChartSlug(s.slug)).slice(0,3).map(s=>({...s,image:s.image??chartCard()}));
 const features=stories.filter(s=>!isChartSlug(s.slug));
 const coverPick=features.slice(0,5).find(s=>s.image&&!s.image.src.startsWith('/news-cards/'))??features[0]??null;
 const coverRow=coverPick?sources.stories.find(row=>row.slug===coverPick.slug):null;
 const coverStory=coverPick&&coverRow?{...storyOf(coverRow,8)!,reads:coverPick.reads,image:coverPick.image??editionCard(coverPick.edition)}:null;
 const editions=(['kenya','east-africa','global'] as MagazineEdition[]).map(edition=>({edition,label:EDITION_LABEL[edition],
  stories:features.filter(s=>s.edition===edition&&s.slug!==coverStory?.slug).slice(0,4).map(s=>({...s,image:s.image??editionCard(s.edition)}))}));
 const rows:MagazineChartRow[]=sources.charts.filter(c=>text(c.artist,120)&&text(c.track,160)&&Number.isSafeInteger(c.peak)&&c.peak>=1&&c.peak<=100)
  .sort((a,b)=>Number(b.market==='KE')-Number(a.market==='KE')||a.peak-b.peak||b.daysOn-a.daysOn).slice(0,10)
  .map(c=>({market:text(c.market,4).toUpperCase(),artist:text(c.artist,120),track:text(c.track,160),peak:c.peak,daysOn:Math.max(1,Math.trunc(c.daysOn)||1)}));
 const release=to,horizon=release+60*86400_000;
 const dated=sources.events.filter(e=>e.eventDate&&/^\d{4}-\d{2}-\d{2}$/.test(e.eventDate)).map(e=>({event:e,at:Date.parse(e.eventDate+'T12:00:00+03:00')})).filter(e=>Number.isFinite(e.at));
 const recap=dated.filter(e=>e.at>=from&&e.at<to).sort((a,b)=>a.at-b.at).slice(0,6).map(e=>eventOf(e.event));
 const upcoming=dated.filter(e=>e.at>=release&&e.at<horizon&&['announced','published','sales_paused','sold_out','ongoing','rescheduled'].includes(e.event.status)).sort((a,b)=>a.at-b.at).slice(0,6).map(e=>eventOf(e.event));
 const top=[...(coverStory?[coverStory]:[]),...features.filter(s=>s.slug!==coverStory?.slug)].slice(0,8);
 const sections:MagazineSections={letter:{title:'',paragraphs:[],byline:MAGAZINE_BYLINE},coverStory,features:{intro:'',editions},charts:{intro:'',rows,stories:chartStories},events:{intro:'',recap,upcoming},promos:HOUSE_PROMOS};
 const cover:MagazineCover={headline:'',standfirst:'',coverLines:[],storySlug:coverStory?.slug??null,image:coverStory?.image??null};
 return {cover,sections,storyCount:stories.length,copyInput:{issueId,cover:coverStory,top,chartRows:rows,chartStories,recap,upcoming,storyCount:stories.length}};
}
export function applyCopy(assembled:AssembledIssue,copy:IssueCopy):{cover:MagazineCover;sections:MagazineSections}{
 return {
  cover:{...assembled.cover,headline:copy.headline,standfirst:copy.standfirst,coverLines:copy.coverLines},
  sections:{...assembled.sections,letter:{title:copy.letterTitle,paragraphs:copy.letter,byline:MAGAZINE_BYLINE},
   features:{...assembled.sections.features,intro:copy.intros.features},charts:{...assembled.sections.charts,intro:copy.intros.charts},events:{...assembled.sections.events,intro:copy.intros.events}},
 };
}

/** Reads our own published stories, read counts, chart tracking and public events for one month. */
export async function loadIssueSources(issueId:string):Promise<IssueSources>{
 if(!hasDb())throw Error('db_not_configured');
 const {start,end}=issueWindow(issueId);
 const published=`COALESCE((to_jsonb(posts)->'urban_news_public'->>'publishedAt')::timestamptz,(date::timestamp AT TIME ZONE 'Africa/Nairobi'))`;
 const rows=await q<{slug:string;headline:string;dek:string;body:unknown;section:string;image:string;image_alt:string|null;image_rights:string|null;country:string|null;author:string|null;published_at:string;urban_news:boolean}>(
  `SELECT slug,headline,COALESCE(dek,'') AS dek,body,COALESCE(section,'') AS section,COALESCE(image,'') AS image,
    to_jsonb(posts)->'urban_news_public'->>'imageAlt' AS image_alt,to_jsonb(posts)->'urban_news_public'->>'imageRights' AS image_rights,
    to_jsonb(posts)->'urban_news_public'->>'country' AS country,to_jsonb(posts)->'urban_news_public'->>'author' AS author,
    ${published}::text AS published_at,COALESCE(to_jsonb(posts)->>'urban_news_id','')<>'' AS urban_news
   FROM posts WHERE ${getPublicPostPredicate()} AND ${published}>=$1::timestamptz AND ${published}<$2::timestamptz
   ORDER BY ${published} DESC LIMIT 500`,[start,end]);
 const reads=new Map<string,number>();
 // Engaged reads (news_reads, the Trending counter; hourly totals kept 30 days) lead.
 const engaged=await q<{story_id:string;reads:string}>(`SELECT story_id,SUM(reads)::text AS reads FROM news_reads WHERE hour>=$1::timestamptz AND hour<$2::timestamptz GROUP BY story_id`,[start,end]).catch(()=>[]);
 for(const row of engaged)if(SLUG.test(row.story_id))reads.set(row.story_id,Number(row.reads||0)*1000);
 // Page hits from our own traffic table break ties and cover reads older than 30 days.
 const traffic=await q<{path:string;hits:string}>(`SELECT path,SUM(hits)::text AS hits FROM traffic WHERE day>=($1::timestamptz AT TIME ZONE 'Africa/Nairobi')::date AND day<($2::timestamptz AT TIME ZONE 'Africa/Nairobi')::date+1 AND path LIKE '/news/%' GROUP BY path`,[start,end]).catch(()=>[]);
 for(const row of traffic){const slug=row.path.replace(/^\/news\//,'').replace(/\/$/,'');if(SLUG.test(slug))reads.set(slug,(reads.get(slug)||0)+Number(row.hits||0))}
 const charts=await q<{market:string;artist:string;track:string;peak:number;days_on:number}>(`SELECT market,artist,track,peak,days_on FROM urban_news_chart_state WHERE last_seen>=$1::timestamptz AND first_seen<$2::timestamptz ORDER BY peak ASC,days_on DESC LIMIT 60`,[start,end]).catch(()=>[]);
 const events=await readPublicEvents().catch(()=>[] as PublicEvent[]);
 return {
  stories:rows.map(row=>({slug:row.slug,headline:row.headline,dek:row.dek,body:row.body,section:row.section,image:row.image,imageAlt:row.image_alt,imageRights:row.image_rights,country:row.country,author:row.author,publishedAt:row.published_at,urbanNews:row.urban_news===true,reads:reads.get(row.slug)||0})),
  charts:charts.map(row=>({market:row.market,artist:row.artist,track:row.track,peak:Number(row.peak),daysOn:Number(row.days_on)})),
  events,
 };
}

export type BuildDeps={sources?:(issueId:string)=>Promise<IssueSources>;writer?:(issueId:string)=>Promise<CopyWriter|null>};
export type BuildResult={ok:true;built:true;issue:MagazineIssue}|{ok:true;built:false;code:'issue_exists'|'build_in_progress'}|{ok:false;code:'insufficient_stories'|'invalid_issue'|'build_failed'};
/** Builds (or, with force, rebuilds) one issue. Safe to call repeatedly. */
export async function buildMagazineIssue(issueId:string,options:{force?:boolean}={},deps:BuildDeps={}):Promise<BuildResult>{
 if(!isIssueId(issueId))return {ok:false,code:'invalid_issue'};
 if(!options.force){const existing=await getIssue(issueId);if(existing)return {ok:true,built:false,code:existing.status==='building'?'build_in_progress':'issue_exists'}}
 const sources=await (deps.sources??loadIssueSources)(issueId);
 const assembled=assembleIssue(issueId,sources);
 if(assembled.storyCount<MAGAZINE_MIN_STORIES)return {ok:false,code:'insufficient_stories'};
 const token=await claimIssueBuild(issueId,{force:options.force});
 if(!token)return {ok:true,built:false,code:'build_in_progress'};
 try{
  const writer=deps.writer?await deps.writer(issueId):await (await import('./ai')).newsChainWriter(issueId).catch(()=>null);
  const copy=await writeIssueCopy(assembled.copyInput,writer);
  const {cover,sections}=applyCopy(assembled,copy);
  const issue=await saveBuiltIssue(issueId,token,{title:defaultIssueTitle(issueId),cover,sections,copySource:copy.source,copyProvider:copy.provider});
  if(!issue)return {ok:false,code:'build_failed'};
  return {ok:true,built:true,issue};
 }catch(error){
  await abandonIssueBuild(issueId,token).catch(()=>{});
  throw error;
 }
}
/** The cron decision: only on the 1st (Nairobi), only for the previous month, only once. */
export function dueIssue(now:number):string|null{return isReleaseDay(now)?previousIssueId(now):null}
