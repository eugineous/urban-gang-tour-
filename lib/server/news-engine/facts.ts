import type {NewsEvidence,NewsStoryType,UrbanNewsDraft} from '@/lib/shared/urban-news';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';
import {canonicalNewsUrl} from '@/lib/server/urban-news-policy';
import {sharedEntities,type NewsCluster} from './cluster';
import {bylineFor,COMPILED_LINE,editionFor} from './editions';
import {cleanReaderText,DEATH_BLOCKERS,EVENT_PATTERNS,hasFormattingResidue,headlineKinds,longestSharedRun,subjectDies,subjectOutcome,type HeadlineKind} from './text';

/**
 * 'loss' is bereavement coverage (mourning, tributes, a relative's funeral, or a
 * death report that is not clearly about the subject). It is never published
 * automatically and never becomes a "has died" story.
 */
export type EventKind=HeadlineKind|'loss'|'news';
export type EventAnalysis={kind:EventKind;reports:EngineHeadline[]};
/** Kinds that may raise the breaking banner once independent outlets agree. */
const HIGH_SIGNAL_KINDS=new Set<EventKind>(['death','win','release','cancel','announce']);
const BEREAVEMENT=EVENT_PATTERNS.find(row=>row[0]==='death')![1];
const time=(item:EngineHeadline)=>Date.parse(item.publishedAt||item.observedAt);

function matchesKind(kind:HeadlineKind,title:string,subject:string|undefined):boolean{
 if(kind==='win'||kind==='nomination')return !!subject&&subjectOutcome(title,subject,kind);
 return headlineKinds(title).has(kind);
}

/**
 * Decide what happened from the headlines and which independent outlets say so.
 * A kind needs two or more independent newsrooms whose own headline states it;
 * otherwise the story falls back to the neutral 'news' wording. A death needs
 * the death verb applied to the subject itself ("<subject> dies"), and any
 * relative, fan, possessive or hoax wording turns the cluster into 'loss'.
 */
export function analyseItems(items:readonly EngineHeadline[],subject:string|undefined,category?:UrbanNewsDraft['category']):EventAnalysis{
 const owners=new Map<string,EngineHeadline[]>();
 for(const item of [...items].sort((a,b)=>time(a)-time(b)))owners.set(item.owner,[...(owners.get(item.owner)??[]),item]);
 const lists=[...owners.values()];
 const independent=lists.map(list=>list[0]);
 const agreeing=(test:(item:EngineHeadline)=>boolean)=>lists.map(list=>list.find(test)).filter((item):item is EngineHeadline=>!!item).sort((a,b)=>time(a)-time(b));
 const clean=items.map(item=>cleanReaderText(item.title));
 if(clean.some(title=>BEREAVEMENT.test(title))){
  const unsafe=!subject||clean.some(title=>DEATH_BLOCKERS.test(title));
  const deaths=subject?agreeing(item=>subjectDies(item.title,subject)):[];
  return !unsafe&&deaths.length>=2?{kind:'death',reports:deaths}:{kind:'loss',reports:independent};
 }
 let best:EventAnalysis|null=null;
 for(const [kind] of EVENT_PATTERNS){
  if(kind==='death')continue;
  const reports=agreeing(item=>matchesKind(kind,item.title,subject));
  if(reports.length>=2&&(!best||reports.length>best.reports.length))best={kind,reports};
 }
 const result:EventAnalysis=best??{kind:'news',reports:independent};
 // The desk settles generic verbs: a "director of football" story is sport, not screen.
 if(category==='sport'&&['screen','live','release','news'].includes(result.kind))return {...result,kind:'sport'};
 if(category==='screen'&&result.kind==='sport')return {...result,kind:'screen'};
 if(category==='music'&&result.kind==='screen')return {kind:'news',reports:independent};
 return result;
}
export function analyseEvent(cluster:NewsCluster):EventAnalysis{
 return analyseItems(cluster.items,cluster.entities[0],cluster.category);
}
/** Kind for a list of headlines from different outlets (subject = the most-named person). */
export function eventKind(titles:readonly string[],category?:UrbanNewsDraft['category']):EventKind{
 const at=new Date(0).toISOString();
 const items=titles.map((title,index):EngineHeadline=>({title,url:'https://outlet'+index+'.invalid/',publisher:'Outlet '+index,owner:'outlet-'+index,feedId:'outlet-'+index,country:'KE',language:'English',observedAt:at,publishedAt:at,provider:'publisher_feed'}));
 return analyseItems(items,sharedEntities([...titles],titles.length===1)[0],category).kind;
}
/** True when the agreed event is a high-signal one (a death only once three outlets confirm it). */
export function highSignalEvent(cluster:NewsCluster):boolean{
 const {kind,reports}=analyseEvent(cluster);
 return HIGH_SIGNAL_KINDS.has(kind)&&(kind!=='death'||reports.length>=3);
}

const nairobiDay=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Africa/Nairobi'});
const onDay=(iso:string)=>'on '+nairobiDay.format(new Date(iso));
const nairobiTime=new Intl.DateTimeFormat('en-GB',{hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Africa/Nairobi'});
const nairobiDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'});
/** "3:20 am East Africa Time", plus the day when it differs from the reference report's day. */
const at=(iso:string,reference?:string)=>nairobiTime.format(new Date(iso)).replace(/\s?([ap])\.?m\.?$/i,' $1m').toLowerCase()+' East Africa Time'
 +(reference&&nairobiDate.format(new Date(iso))!==nairobiDate.format(new Date(reference))?' '+onDay(iso):'');
const regionNames=new Intl.DisplayNames(['en'],{type:'region',fallback:'code'});
const DEFINITE=new Set(['US','GB','NL','AE','PH','CD','CG','CF']);
const place=(code:string)=>(DEFINITE.has(code)?'the ':'')+(regionNames.of(code)??code);
function list(values:readonly string[]){return values.length<=1?values.join(''):values.slice(0,-1).join(', ')+' and '+values[values.length-1]}
const NUMBERS=['no','one','two','three','four','five','six','seven','eight','nine','ten'];
const count=(n:number)=>n<NUMBERS.length?NUMBERS[n]:String(n);
const EDITION_NAME={kenya:'Kenya','east-africa':'East Africa',global:'Global'} as const;
const DESK_NAME:Record<UrbanNewsDraft['category'],string>={celebrity:'celebrity',music:'music',screen:'film and TV',style:'style',creators:'creators',sport:'sport',culture:'culture'};


/** One agreeing report per independent newsroom, earliest first. */
export function corroboratingReports(cluster:NewsCluster){
 return analyseEvent(cluster).reports;
}

/** Evidence records describing what each outlet published; titles stay private evidence, never reader copy. */
export function clusterEvidence(cluster:NewsCluster):NewsEvidence[]{
 return cluster.items.slice(0,12).map((item,index)=>({
  id:'src-'+(index+1),url:canonicalNewsUrl(item.url),publisher:item.publisher,title:cleanReaderText(item.title).slice(0,300),
  observedAt:new Date(item.observedAt).toISOString(),publishedAt:item.publishedAt?new Date(item.publishedAt).toISOString():null,
  excerpt:(item.publisher+' published a report headlined "'+cleanReaderText(item.title)+'" at '+new Date(item.publishedAt||item.observedAt).toISOString()+'.').slice(0,4000),
  rights:'public_facts',role:'report',independenceKey:item.owner,checked:true,
 }));
}

/** The lede leads with the event, then the attribution ("X has ..., according to N outlets"), never with the coverage itself. */
function lede(kind:EventKind,subject:string,outlets:number,when:string){
 const n=count(outlets);
 switch(kind){
  case 'death':return `${subject} has died, according to ${n} news outlets that reported the death ${when}.`;
  case 'win':return `${subject} has won, according to ${n} independent outlets that reported the result ${when}.`;
  case 'nomination':return `${subject} has been nominated, according to ${n} independent outlets that reported the nomination ${when}.`;
  case 'release':return `${subject} has released new work, according to ${n} independent outlets that reported the release ${when}.`;
  case 'cancel':return `A planned event involving ${subject} has been called off or delayed, according to ${n} independent outlets that reported it ${when}.`;
  case 'announce':return `${subject} has made an announcement, according to ${n} independent outlets that reported it ${when}.`;
  case 'live':return `${subject} has live-performance news, according to ${n} independent outlets that reported it ${when}.`;
  case 'screen':return `${subject} has new film and TV news, according to ${n} independent outlets that reported it ${when}.`;
  case 'sport':return `${subject} is at the centre of a sports story, according to ${n} independent outlets that reported it ${when}.`;
  default:return `${subject} is making headlines, according to ${n} independent outlets that reported on it ${when}.`;
 }
}
const STORY_TYPE:Partial<Record<EventKind,NewsStoryType>>={release:'release',sport:'sport',live:'event',announce:'news',win:'news',nomination:'news',cancel:'news',screen:'news'};
/** What the reports leave open, per kind. Generic, never a guess about the answer. */
function openQuestions(kind:EventKind,subject:string):string[]{
 const byKind:Partial<Record<EventKind,string>>={
  release:'Full release details, such as the tracklist, label and credits, have not been confirmed by Urban News.',
  win:'The full list of results and any reaction from the winners have not been confirmed by Urban News.',
  nomination:'When the winners will be named, and any reaction from the nominees, has not been confirmed by Urban News.',
  cancel:'The reason, any new date and refund arrangements have not been confirmed by Urban News.',
  announce:'Dates, venues and other details of the announcement have not been confirmed by Urban News.',
  live:'Dates, venues and ticket details have not been confirmed by Urban News.',
  sport:'What comes next for '+subject+' has not been confirmed by Urban News.',
 };
 return [byKind[kind]??'Details beyond what these outlets published have not been independently confirmed by Urban News.',`Whether ${subject} or their team has commented publicly.`];
}
function headline(kind:EventKind,subject:string,outlets:number){
 switch(kind){
  case 'death':return `${subject} has died, ${count(outlets)} outlets report`;
  case 'win':return `${subject} reported as a winner: what we know`;
  case 'nomination':return `${subject} nomination: what we know`;
  case 'release':return `${subject} has new work out: what we know`;
  case 'cancel':return `${subject} event reported called off: what we know`;
  case 'announce':return `${subject} announcement: what we know`;
  case 'live':return `${subject} live-show news: what we know`;
  case 'screen':return `${subject} film and TV news: what we know`;
  case 'sport':return `${subject}: what we know so far`;
  default:return `${subject}: what we know so far`;
 }
}

/**
 * A one-word subject ("Seniors", "Where") is trusted only when a sentence-case
 * headline capitalises it mid-sentence, which marks a real name (e.g. Stonebwoy).
 */
export function credibleSubject(subject:string,titles:readonly string[]):boolean{
 if(subject.trim().includes(' '))return true;
 return titles.some(title=>{
  const words=cleanReaderText(title).split(/\s+/).filter(word=>/\p{L}/u.test(word));
  const capitalised=words.filter(word=>/^\p{Lu}/u.test(word)).length;
  if(words.length<4||capitalised/words.length>0.5)return false;
  return words.slice(1).some(word=>word.replace(/[^\p{L}\p{N}]/gu,'')===subject);
 });
}

export type FactBrief={draft:UrbanNewsDraft;kind:EventKind;subject:string};

/**
 * A structured fact brief built only from who/what/where/when and attribution.
 * It never reuses a source sentence: every paragraph is generated from fields,
 * and any run of six or more words shared with a source headline rejects it.
 * Returns null when the cluster cannot support three distinct factual paragraphs.
 */
export function buildFactBrief(cluster:NewsCluster):FactBrief|null{
 const {kind,reports}=analyseEvent(cluster);
 const subject=cluster.entities[0];
 // Bereavement coverage never becomes an automatic story (see analyseItems).
 if(kind==='loss'||reports.length<2||!subject||!credibleSubject(subject,cluster.items.map(item=>item.title)))return null;
 const edition=editionFor(cluster.country);
 const evidence=clusterEvidence(cluster);
 const evidenceFor=(url:string)=>evidence.find(row=>row.url===canonicalNewsUrl(url))?.id;
 const allIds=evidence.map(row=>row.id);
 const first=reports[0];
 const when=onDay(first.publishedAt);
 const p1=lede(kind,subject,reports.length,when);
 const [second,...rest]=reports.slice(1,4);
 const extra=reports.length-4;
 // Without an agreed event the outlets only published about the subject; never imply they reported one thing.
 const verb=kind==='news'?['published first','published at']:['reported it first','reported it at'];
 const p2=`${first.publisher} ${verb[0]}, at ${at(first.publishedAt)}. `
  +`${second.publisher} ${verb[1]} ${at(second.publishedAt,first.publishedAt)}`
  +(rest.length?`, followed by ${list(rest.map(item=>`${item.publisher} at ${at(item.publishedAt,first.publishedAt)}`))}`:'')+'.'
  +(extra>0?` ${extra===1?'One more outlet':count(extra)[0].toUpperCase()+count(extra).slice(1)+' more outlets'} carried it later.`:'');
 const others=cluster.entities.slice(1).filter(name=>name.includes(' ')).slice(0,3);
 const countries=[...new Set(reports.map(item=>item.country))];
 const p3=(others.length?`Other names in the coverage include ${list(others)}. `:'')+`The reporting came from outlets based in ${list(countries.map(place))}, and Urban News files it on the ${DESK_NAME[cluster.category]} desk of its ${EDITION_NAME[edition]} edition.`;
 const p4=`Urban News has not independently confirmed details beyond what these outlets published. Each original report is linked below for readers who want the full account.`;
 const body=[p1,p2,p3,p4].map(cleanReaderText);
 const title=cleanReaderText(headline(kind,subject,reports.length));
 const dek=cleanReaderText(`Urban News compiled the key facts from ${list(reports.slice(0,3).map(item=>item.publisher))}${reports.length>3?' and others':''}.`);
 const reportIds=reports.map(item=>evidenceFor(item.url)).filter((id):id is string=>!!id);
 // C3 context, built only from the same fields (outlets, times, places). Never from article text.
 const hours=Math.max(1,Math.round((time(reports[reports.length-1])-time(first))/3600_000));
 const kenyan=reports.filter(item=>item.country==='KE').map(item=>item.publisher);
 const context={
  storyType:STORY_TYPE[kind]??(cluster.category==='celebrity'?'celebrity':'news'),
  whyItMatters:cleanReaderText(`${count(reports.length)[0].toUpperCase()+count(reports.length).slice(1)} independent newsrooms reported this ${reports.length>1&&hours<=48?`within ${hours===1?'an hour':hours+' hours'}`:'separately'}, a sign of how widely it is being followed${edition==='global'?'':' in '+EDITION_NAME[edition]}.`),
  ...(kenyan.length?{kenyaAngle:cleanReaderText(`Kenyan outlets are among those reporting it: ${list([...new Set(kenyan)])}.`)}:{}),
  quickFacts:([
   {label:'Independent outlets',value:String(reports.length),sourceId:reportIds[0] as string|undefined},
   {label:'First reported by',value:`${first.publisher}, ${at(first.publishedAt)}`,sourceId:evidenceFor(first.url)??reportIds[0]},
  ]).flatMap(fact=>fact.sourceId?[{label:fact.label,value:cleanReaderText(fact.value).slice(0,200),sourceId:fact.sourceId}]:[]),
  whatWeKnow:[
   cleanReaderText(p1),
   cleanReaderText(`${first.publisher} reported it first; ${list(reports.slice(1,4).map(item=>item.publisher))} followed.`),
  ],
  whatWeDontKnow:openQuestions(kind,subject).map(cleanReaderText),
 } satisfies Partial<UrbanNewsDraft>;
 // Copy guard: no six-word run from any source headline, and no formatting residue.
 for(const text of [title,dek,...body,context.whyItMatters,context.kenyaAngle??'',...context.whatWeKnow,...context.whatWeDontKnow,...context.quickFacts.map(fact=>fact.value)]){
  if(hasFormattingResidue(text))return null;
  for(const item of cluster.items)if(longestSharedRun(text,item.title)>=6)return null;
 }
 if(new Set(body.slice(0,3)).size<3)return null;
 const draft:UrbanNewsDraft={
  headline:title,dek,body,category:cluster.category,country:/^[A-Z]{2}$/.test(cluster.country)?cluster.country:'Global',
  verification:'attributed',subjectKind:'public_figure',risk:kind==='death'?'sensitive':'routine',
  evidence,claims:[
   {text:p1,evidenceIds:reportIds},
   {text:p2,evidenceIds:reportIds.slice(0,4)},
   {text:p3,evidenceIds:allIds},
  ],
  image:'',imageAlt:'',imageRights:'none',
  author:bylineFor(cluster.country,cluster.category).name,
  disclosure:COMPILED_LINE,
  ...(cluster.eventKey?{eventKey:cluster.eventKey}:{}),
  ...context,
 };
 return {draft,kind,subject};
}

/** The draft without its C3 context: exactly the fields the automatic-publication policy has always checked. */
export function policyFields(draft:UrbanNewsDraft):UrbanNewsDraft{
 const {eventKey:_e,whyItMatters:_w,quickFacts:_q,relatedSlugs:_r,kenyaAngle:_k,storyType:_s,chart:_c,whatWeKnow:_wk,whatWeDontKnow:_wd,supersededBy:_sb,...core}=draft;
 return core;
}

/** Evidence-only private draft handed to draftFromEvidence when a model key is configured. */
export function evidenceDraft(cluster:NewsCluster):UrbanNewsDraft{
 const subject=cluster.entities[0]??cleanReaderText(cluster.items[0].title);
 return {headline:subject,dek:'',body:[],category:cluster.category,country:/^[A-Z]{2}$/.test(cluster.country)?cluster.country:'Global',
  verification:'attributed',subjectKind:'public_figure',risk:'routine',evidence:clusterEvidence(cluster),claims:[],image:'',imageAlt:'',imageRights:'none',
  author:bylineFor(cluster.country,cluster.category).name,disclosure:COMPILED_LINE};
}
