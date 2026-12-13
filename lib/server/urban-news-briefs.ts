import {createHash} from 'node:crypto';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {fetchNewsSnapshot,newsroomArchive,newsSnapshotKey,newsSnapshotLimits} from '../../news-snapshot.mjs';
import reports from '../../data/urban-news-reports.json';
import archiveRepairs from '../../data/urban-news-archive-repairs.json';
import photos from '../../data/urban-news-photos.json';
import portraits from '../../data/urban-news-press-portraits.json';
import bundledBriefs from '../../data/urban-news-local-briefs.json';
import publicBackup from '../../data/urban-news-public-backup.json';
import retractions from '../../data/urban-news-retractions.json';
import merges from '../../data/urban-news-merges.json';
import {blockedNewsMaterial} from '@/lib/shared/urban-news-editing';
import {appleIds,eventKeys,strongEventKeys} from '@/lib/shared/news-event-key';
import {cached} from './microcache';
import {canonicalNewsUrl} from './urban-news-policy';

const archive = newsroomArchive;
const BBC = ['www.bbc.co.uk','www.bbc.com'] as const;
/**
 * The outlets a Git-lane brief may cite as its source, per market. Keep in step
 * with OUTLETS in scripts/publish-news-edition.py: a story whose publisher or
 * host is not listed here never renders. The Kenya, Uganda and Tanzania rows
 * beyond the first are the engine's East Africa feeds (ENGINE_FEEDS).
 */
const outlets = {
  KE: {country:'Kenya', sources:[
    {publisher:'The Standard Entertainment', hosts:['www.standardmedia.co.ke','www.tnx.africa']},
    {publisher:'The Standard Sport', hosts:['www.standardmedia.co.ke']},
    {publisher:'Tuko', hosts:['www.tuko.co.ke']},
    {publisher:'Capital FM', hosts:['capitalfm.africa']},
    {publisher:'Ghafla Kenya', hosts:['www.ghafla.co.ke']},
    {publisher:'Nation', hosts:['nation.africa']},
    {publisher:'Kenyans.co.ke', hosts:['www.kenyans.co.ke']},
  ]},
  UG: {country:'Uganda', sources:[
    {publisher:'Matooke Republic', hosts:['www.matookerepublic.com']},
    {publisher:'Bigeye', hosts:['bigeye.ug']},
    {publisher:'Nile Post', hosts:['nilepost.co.ug']},
    {publisher:'SoftPower', hosts:['softpower.ug']},
    {publisher:'The Independent Uganda', hosts:['www.independent.co.ug']},
  ]},
  NG: {country:'Nigeria', sources:[{publisher:'NotJustOk', hosts:['notjustok.com']}]},
  GB: {country:'United Kingdom', sources:[{publisher:'BBC News', hosts:BBC}]},
  TZ: {country:'Tanzania', sources:[
    {publisher:'BBC News Swahili', hosts:BBC},
    {publisher:'Daily News Tanzania', hosts:['dailynews.co.tz']},
    {publisher:'Global Publishers', hosts:['globalpublishers.co.tz']},
  ]},
  SO: {country:'Somalia', sources:[{publisher:'BBC News Somali', hosts:BBC}]},
} as const;
const topics = ['Music','Screen','Culture','Sport'] as const;
const dayFormat = new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'});
const validDay = /^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const validId = /^[a-f0-9]{24}$/;
/** The Git lane's Retract: ids listed in data/urban-news-retractions.json never render from any copy (feed, KV, bundled, backup). */
const retracted = new Set<string>((retractions.ids as unknown[]).filter((id):id is string=>typeof id==='string'&&validId.test(id)));
export const isRetractedBrief = (id:string) => retracted.has(id);
const errorText = (error:unknown) => error instanceof Error ? error.message : String(error);

type SourcePhoto={source:string;license:string;credit:string;licenseLabel:string;alt:string};
const licenseUrl=/^https:\/\/creativecommons\.org\/(?:licenses\/(?:by|by-sa)\/(?:3\.0|4\.0)|publicdomain\/(?:mark|zero)\/1\.0)\/?$/;
export type PublisherBrief = {
  id:string;
  url:string;
  publisher:string;
  country:keyof typeof outlets;
  topic:typeof topics[number];
  sourceHeadline:string;
  headline:string;
  body:string;
  sourceDate:string;
  publishedAt:string;
  /** Set only when an editor materially revises a published story; publishedAt never changes. */
  updatedAt?:string;
  paragraphs?:string[];
  references?:{url:string;label:string}[];
  photo?:string;
  kind?:string;
  categories?:string[];
  sourcePhoto?:SourcePhoto;
};
const storyText=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length>=12&&value.length<=max&&!/[<>\p{Cf}\u0000-\u001f]/u.test(value);
const isObject = (value:unknown):value is Record<string,unknown> => !!value && typeof value==='object' && !Array.isArray(value);

export function publisherBriefHref(brief:PublisherBrief) {
  return '/news/brief/'+dayFormat.format(new Date(brief.publishedAt))+'/'+brief.id;
}

/** A brief's id is sha256 of its source URL (canonical form), first 24 hex characters. */
export function briefIdFor(url:string){
  return createHash('sha256').update(canonicalNewsUrl(url)).digest('hex').slice(0,24);
}

const briefUrls=(brief:PublisherBrief)=>[brief.url,...(brief.references??[]).map(reference=>reference.url)];
/**
 * Every C1 event key a brief answers to: its article, the Apple songs and
 * albums it cites, and its subject (both the outlet's headline and ours).
 * Mirrors story_event_keys in scripts/publish-news-edition.py.
 */
export function briefEventKeys(brief:PublisherBrief):string[]{
  const publishedAt=brief.sourceDate||brief.publishedAt;
  const keys=eventKeys({headline:brief.sourceHeadline||brief.headline,urls:briefUrls(brief),publishedAt,newsCountry:brief.country});
  if(brief.sourceHeadline&&brief.headline)for(const key of eventKeys({headline:brief.headline,urls:[],publishedAt}))if(!keys.includes(key))keys.push(key);
  return keys;
}

/**
 * Keys that make two briefs one story on their own: the same source article,
 * the same Apple song, or (for a brief that cites no song) the same album.
 * Subject keys are left to the read side's sameNewsEvent, which also compares wording.
 */
function briefIdentityKeys(brief:PublisherBrief):string[]{
  const own=strongEventKeys(eventKeys({headline:'',urls:[brief.url]})).filter(key=>key.startsWith('url|'));
  const ids=appleIds(briefUrls(brief));
  return [...own,...ids.tracks.map(track=>'chart|'+track),...(ids.tracks.length?[]:ids.albums.map(album=>'album|'+album))];
}

/** Content fingerprint of a bundled report. Change it (and set updatedAt) only when readers see a change. */
export function briefContentHash(brief:Pick<PublisherBrief,'headline'|'body'|'paragraphs'|'references'|'photo'|'sourcePhoto'>){
  return createHash('sha256').update(JSON.stringify([brief.headline,brief.body,brief.paragraphs??[],(brief.references??[]).map(ref=>[ref.url,ref.label]),brief.photo??null,brief.sourcePhoto??null])).digest('hex').slice(0,16);
}

type MergeTarget={to:string;reason:string};
const mergeTargets=(rows:Record<string,MergeTarget>)=>new Map(Object.entries(rows).filter(([,row])=>/^\/news\/(?:brief\/20\d\d-\d\d-\d\d\/[a-f0-9]{24}|[a-z0-9-]{1,200})$/.test(row.to)).map(([from,row])=>[from,row.to]));
/** Owner-approved merges (data/urban-news-merges.json): the merged brief's URL answers with a permanent redirect. */
const mergedBriefs=mergeTargets(merges.briefs);
const mergedPosts=mergeTargets(merges.posts);
/** Where a merged brief now lives, or undefined. Records are kept; only the URL redirects. */
export function briefMergeTarget(id:string){return mergedBriefs.get(id)}
/**
 * For the /news/<slug> story page (Group D): the surviving story a merged
 * database post redirects to (a 301), or undefined. Lists and sitemaps should
 * leave such a post out.
 */
export function newsMergeTarget(slug:string){return mergedPosts.get(slug)}

const portraitSubjects=portraits.subjectPatterns.map(pattern=>new RegExp(pattern, 'iu'));
function filePortrait(country:string, title:string){
  if(!Object.hasOwn(portraits.markets,country))return;
  const names=portraits.markets[country as keyof typeof portraits.markets];
  for(const pattern of portraitSubjects){
    const subject=pattern.exec(title)?.[1];
    if(!subject)continue;
    for(const artist of subject.split(/\s+(?:feat\.?|&|and)\s+|,\s+/i)){
      const match=Object.entries(names).find(([name])=>name.toLowerCase()===artist.toLowerCase());
      if(match && Object.hasOwn(photos, match[1]))return match[1];
    }
  }
}

export function parsePublisherBriefs(input:unknown,limit=45):PublisherBrief[] {
  if(!Array.isArray(input)||input.length>limit)return [];
  return input.flatMap(row=>{
    if(!isObject(row)||typeof row.country!=='string'||!Object.hasOwn(outlets,row.country)||typeof row.id==='string'&&retracted.has(row.id))return [];
    const source=(outlets[row.country as keyof typeof outlets].sources as readonly {publisher:string;hosts:readonly string[]}[]).find(item=>item.publisher===row.publisher);
    const publisher=source?.publisher;
    if(!source||!publisher||blockedNewsMaterial(row.headline as string,row.sourceHeadline as string,row.body as string,row.url as string)||!topics.some(topic=>topic===row.topic)||
      !storyText(row.sourceHeadline,190)||!storyText(row.headline,230)||!storyText(row.body,450)||typeof row.sourceDate!=='string'||
      !Number.isFinite(Date.parse(row.sourceDate))||typeof row.publishedAt!=='string'||
      !Number.isFinite(Date.parse(row.publishedAt))||Date.parse(row.publishedAt)>Date.now()+60000)return [];
    let url:URL;
    try{url=new URL(canonicalNewsUrl(row.url))}catch{return []}
    if(url.protocol!=='https:'||!source.hosts.some(host=>host===url.hostname)||
      typeof row.id!=='string'||row.id!==briefIdFor(url.href))return [];
    const sourcePhoto=parsePhoto(row.sourcePhoto,source.hosts);
    const photo=row.photo && row.photo===filePortrait(row.country,row.sourceHeadline)?String(row.photo):undefined;
    const paragraphs=Array.isArray(row.paragraphs)&&row.paragraphs.length>=2&&row.paragraphs.length<=8&&
      row.paragraphs.every(item=>storyText(item,700)&&!blockedNewsMaterial(item))&&
      new Set(row.paragraphs).size===row.paragraphs.length ? row.paragraphs as string[] : undefined;
    const references=Array.isArray(row.references)?row.references.slice(0,5).flatMap(ref=>{
      if(!isObject(ref)||typeof ref.url!=='string'||typeof ref.label!=='string'||!storyText(ref.label,180))return [];
      try{
        const url=new URL(ref.url);
        if(url.protocol==='https:'&&url.host==='music.apple.com'&&!url.username&&!url.password&&
          /^\/[a-z]{2}\/album\/[a-z0-9-]+\/\d+$/i.test(url.pathname))return [{url:url.href,label:ref.label}];
      }catch{}
      return [];
    }):[];
    const content=paragraphs&&references.length?{paragraphs,references,kind:'reported'}:{};
    const updatedAt=briefUpdatedAt(row.updatedAt,row.publishedAt);
    return [{...content,...(updatedAt?{updatedAt}:{}),...(sourcePhoto?{sourcePhoto}:photo?{photo}:{}),id:row.id,url:url.href,publisher,country:row.country as keyof typeof outlets,
      topic:row.topic as PublisherBrief['topic'],headline:row.headline,body:row.body,sourceHeadline:row.sourceHeadline,sourceDate:row.sourceDate,publishedAt:row.publishedAt}];
  });
}

/** A revision date is shown only when it is a real instant after publication and not in the future. */
export function briefUpdatedAt(value:unknown,publishedAt:unknown):string|undefined{
  if(typeof value!=='string'||typeof publishedAt!=='string')return;
  const updated=Date.parse(value),published=Date.parse(publishedAt);
  return Number.isFinite(updated)&&Number.isFinite(published)&&updated>published&&updated<=Date.now()+60000?value:undefined;
}

/** Latest meaningful modification for structured data and sitemaps. */
export function briefModifiedAt(brief:PublisherBrief){
  return briefUpdatedAt(brief.updatedAt,brief.publishedAt)??brief.publishedAt;
}

function parsePhoto(value:unknown,hosts:readonly string[]):SourcePhoto|undefined{
  if(!isObject(value)||typeof value.license!=='string'||!licenseUrl.test(value.license)||
    !storyText('Image credit '+value.credit,200)||typeof value.credit!=='string'||typeof value.alt!=='string'||
    !storyText('Photograph '+value.alt,250)||typeof value.licenseLabel!=='string'||value.licenseLabel.length>50)return;
  try{
    const source=new URL(canonicalNewsUrl(value.source));
    if(hosts.includes(source.hostname))return {source:source.href,license:value.license,credit:value.credit,licenseLabel:value.licenseLabel,alt:value.alt};
  }catch{}
}

async function readEdition(path:string,maxBytes?:number) {
  const mirrored=Object.hasOwn(newsSnapshotLimits,path);
  const max=maxBytes??(newsSnapshotLimits as Record<string,number>)[path]??160_000;
  try {
    const data=JSON.parse(await fetchNewsSnapshot(path,max)) as unknown;
    if(mirrored&&!Array.isArray(data))throw Error('news_edition_invalid');
    return data;
  } catch(error) {
    if(mirrored){
      console.warn('[urban-news] snapshot read failed, trying KV copy',path,errorText(error));
      const copy=await snapshotKv()?.get(newsSnapshotKey(path));
      if(copy&&copy.length<=max)return JSON.parse(copy) as unknown;
    }
    throw error;
  }
}

function snapshotKv(){
  return (getCloudflareContextSafe()?.env as {UGT_MEDIA?:{get(key:string):Promise<string|null>}}|undefined)?.UGT_MEDIA;
}

function getCloudflareContextSafe(){
  try{return getCloudflareContext()}catch{return undefined}
}

const latestTime=(values:string[])=>values.reduce<string|null>((best,value)=>best===null||Date.parse(value)>Date.parse(best)?value:best,null);
/** Health only: reads latest-briefs.json from origin, then the KV mirror, never the bundled copy, and reports which answered. */
export async function getNewsSnapshotHealth(){
  return cached('urban-news:snapshot-health',60_000,async()=>{
    const path='latest-briefs.json',max=newsSnapshotLimits[path];
    let rows:unknown,source:'origin'|'kv'|'none'='none';
    try{rows=JSON.parse(await fetchNewsSnapshot(path,max));source='origin'}catch(error){
      console.warn('[urban-news] health: snapshot origin unreadable',errorText(error));
      try{const copy=await snapshotKv()?.get(newsSnapshotKey(path));if(copy&&copy.length<=max){rows=JSON.parse(copy);source='kv'}}catch(kvError){console.warn('[urban-news] health: KV copy unreadable',errorText(kvError))}
    }
    if(!Array.isArray(rows))source='none';
    const briefs=source==='none'?[]:parsePublisherBriefs(rows,160);
    return {snapshotReadable:source!=='none',snapshotSource:source,snapshotLatestPublishedAt:latestTime(briefs.map(brief=>brief.publishedAt)),snapshotLatestSourceDate:latestTime(briefs.map(brief=>brief.sourceDate))};
  });
}

type BundledReport=PublisherBrief&{originUrl?:string};
/**
 * A bundled report keeps the id of the article it was first built from:
 * sha256(originUrl) when an editor rewrote it in place from a later source
 * (the URL readers and search engines know never changes), else sha256(url).
 * A row that breaks the rule is an id reused for another story and never renders.
 */
export function bundledReportIdValid(row:BundledReport){
  try{return row.id===briefIdFor(row.originUrl??row.url)}catch{return false}
}
const editorialReports=([...reports,...archiveRepairs] as BundledReport[]).filter(brief=>{
  if(!bundledReportIdValid(brief)){console.warn('[urban-news] bundled report id does not match its source URL',brief.id);return false}
  return !retracted.has(brief.id)&&!blockedNewsMaterial(brief.headline,brief.body,...(brief.paragraphs??[]));
});

/** Every copy of every brief, newest copy per id: feed rows, then the saved backup, then the editors' bundled reports. */
function combineReports(rows:PublisherBrief[]) {
  const saved=parsePublisherBriefs(publicBackup);
  const newest=new Map(rows.map(story=>[story.id,story]));
  for(const story of saved){
    const current=newest.get(story.id);
    if(!current||(!isFullNewsReport(current)&&isFullNewsReport(story)))newest.set(story.id,story);
  }
  for(const story of editorialReports)newest.set(story.id,story);
  return [...newest.values()];
}

const words=(brief:PublisherBrief)=>[brief.body,...(brief.paragraphs??[])].join(' ').split(/\s+/).length;
/** The richest version survives a collapse: a full report, then more paragraphs and words, then the first published (its URL is the one already known). */
function richer(a:PublisherBrief,b:PublisherBrief){
  return Number(isFullNewsReport(b))-Number(isFullNewsReport(a))||(b.paragraphs?.length??0)-(a.paragraphs?.length??0)||
    words(b)-words(a)||Date.parse(a.publishedAt)-Date.parse(b.publishedAt)||a.id.localeCompare(b.id);
}

/**
 * One event, one brief. Owner-approved merges leave first; then briefs that
 * share an identity key (briefIdentityKeys) collapse into the richest one.
 * `into` maps each collapsed id to its survivor for the redirect.
 */
const loggedCollapses=new Set<string>();
function collapseBriefs(rows:PublisherBrief[]){
  const live=rows.filter(story=>!mergedBriefs.has(story.id)).sort(richer);
  const owner=new Map<string,PublisherBrief>(),kept:PublisherBrief[]=[],into=new Map<string,PublisherBrief>();
  for(const story of live){
    const keys=briefIdentityKeys(story);
    const survivor=keys.map(key=>owner.get(key)).find(Boolean);
    if(survivor){
      into.set(story.id,survivor);
      if(!loggedCollapses.has(story.id)){loggedCollapses.add(story.id);console.info('[urban-news] brief collapsed into the same event',story.id,survivor.id)}
    }else kept.push(story);
    for(const key of keys)if(!owner.has(key))owner.set(key,survivor??story);
  }
  return {kept,into};
}

function mergeReports(rows:PublisherBrief[]) {
  return collapseBriefs(combineReports(rows)).kept
    .sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
}

export function isFullNewsReport(brief:PublisherBrief){
  return (brief.paragraphs?.length??0)>=2 && Boolean(briefPhoto(brief));
}

// A shared outage must not make every page wait for another origin timeout.
// This delay applies only to the two public feeds. Health probes stay independent.
const feedRetryDelay = 30_000;
const archiveRows=()=>cached('urban-news:brief-archive',15*60_000,
  async()=>parsePublisherBriefs(await readEdition('archive-briefs.json',1_250_000),1500),true,feedRetryDelay);
export async function getBriefArchive(){
  const [latest,historical]=await Promise.all([
    getPublisherBriefs(),
    archiveRows().catch(error=>{console.warn('[urban-news] archive-briefs unavailable',errorText(error));return []}),
  ]);
  return mergeReports([...historical,...latest]).filter(isFullNewsReport);
}

export function briefPhoto(brief:PublisherBrief) {
  if(brief.sourcePhoto){
    const href=publisherBriefHref(brief)+'/photo/';
    return {...brief.sourcePhoto,path:href+'960',srcSet:undefined};
  }
  const key=brief.photo||filePortrait(brief.country,brief.sourceHeadline);
  if(!key||['nairobi','mogadishu'].includes(key)||!Object.hasOwn(photos,key))return;
  const photo=photos[key as keyof typeof photos];
  return {...photo,srcSet:photo.smallWidth<photo.width?`${photo.small} ${photo.smallWidth}w, ${photo.path} ${photo.width}w`:undefined};
}

const latestRows=()=>cached('urban-news:local-edition',5*60_000,async()=>{
  return parsePublisherBriefs(await readEdition('latest-briefs.json'));
},true,feedRetryDelay).catch(error=>{console.warn('[urban-news] latest-briefs unavailable, serving bundled copy',errorText(error));return parsePublisherBriefs(bundledBriefs)});

/** Every brief we hold (latest, archive, bundled and backup copies) and which ones collapse into another. */
const briefIndex=()=>cached('urban-news:brief-index',15*60_000,async()=>{
  const [fresh,historical]=await Promise.all([
    latestRows(),
    archiveRows().catch(error=>{console.warn('[urban-news] archive-briefs unavailable',errorText(error));return [] as PublisherBrief[]}),
  ]);
  const all=combineReports([...parsePublisherBriefs(bundledBriefs),...historical,...fresh]);
  return {all,into:collapseBriefs(all).into};
});

/**
 * C2: every event key a brief covers (latest, archive and bundled reports),
 * mapped to the href of the brief that now tells that story. The chart lane
 * and the engine check it before publishing. Cached 15 minutes.
 */
export async function getBriefEventKeys():Promise<Map<string,string>>{
  return cached('urban-news:brief-event-keys',15*60_000,async()=>{
    const {all,into}=await briefIndex();
    const href=(brief:PublisherBrief)=>mergedBriefs.get(brief.id)??publisherBriefHref(into.get(brief.id)??brief);
    const keys=new Map<string,string>();
    for(const brief of [...all].sort(richer))for(const key of briefEventKeys(brief))if(!keys.has(key))keys.set(key,href(brief));
    return keys;
  });
}

/**
 * Where a brief URL now answers from, for a permanent redirect: an
 * owner-approved merge, else the richer brief its event collapsed into.
 * Undefined when the brief stands on its own (or the archive is unreadable).
 */
export async function getPublisherBriefRedirect(day:string,id:string):Promise<string|undefined>{
  if(!validDay.test(day)||!validId.test(id)||retracted.has(id))return;
  const merged=mergedBriefs.get(id);
  if(merged)return merged;
  const index=await briefIndex().catch(()=>undefined);
  const survivor=index?.into.get(id);
  return survivor?publisherBriefHref(survivor):undefined;
}

export async function getPublisherBriefs(country?:string) {
  const fresh=await latestRows();
  return mergeReports(fresh.filter(brief=>Date.now()-Date.parse(brief.sourceDate)<72*3600_000)).filter(brief=>(!country||brief.country===country)&&Date.parse(brief.publishedAt)>Date.now()-7*86400_000);
}

export type PublisherBriefStatus={brief:PublisherBrief}|{missing:true}|{unavailable:true};
/** Tells a confirmed absence (404) apart from a failed read (503) for the edge guard. */
export async function getPublisherBriefStatus(day:string,id:string):Promise<PublisherBriefStatus> {
  if(!validDay.test(day)||!validId.test(id)||retracted.has(id))return {missing:true};
  const sameStory=(brief:PublisherBrief)=>brief.id===id&&dayFormat.format(new Date(brief.publishedAt))===day;
  const found=(brief?:PublisherBrief):PublisherBriefStatus=>brief?{brief}:{missing:true};
  const report=editorialReports.find(sameStory)??parsePublisherBriefs(publicBackup).filter(isFullNewsReport).find(sameStory);
  if(report)return {brief:report};
  const local=[...parsePublisherBriefs(publicBackup),...parsePublisherBriefs(bundledBriefs)].find(sameStory);
  const latest=await getPublisherBriefs();
  const active=latest.find(sameStory);
  if(active)return {brief:active};
  const edition=await cached('urban-news:edition:'+day,15*60_000,async()=>{
    // No edition file for that day is a real absence, not an outage.
    const data=await readEdition('editions/'+day+'.json').catch(error=>{if(errorText(error)==='news_edition_missing')return null;throw error});
    return isObject(data)&&data.day===day?parsePublisherBriefs(data.stories):[];
  }).catch(error=>{console.warn('[urban-news] edition unavailable',day,errorText(error));return undefined});
  if(edition)return found(edition.find(sameStory)??local);
  const historical=await archiveRows().catch(error=>{console.warn('[urban-news] archive-briefs unavailable',errorText(error));return undefined});
  // Every copy, collapsed or not: a collapsed brief still resolves (its page redirects to the survivor).
  if(historical)return found(combineReports([...historical,...latest]).filter(isFullNewsReport).find(sameStory)??local);
  return local?{brief:local}:{unavailable:true};
}

export async function getPublisherBrief(day:string,id:string) {
  const status=await getPublisherBriefStatus(day,id);
  return 'brief' in status?status.brief:undefined;
}

export async function fetchBriefPhoto(brief:PublisherBrief,width:string){
  const target=archive+'photos/'+brief.id+'-'+width+'.webp';
  const response=await fetch(target,{redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(!response.ok||!['image/webp','application/octet-stream'].includes(response.headers.get('content-type')||'')||!response.body){
    await response.body?.cancel();
    return new Response(null,{status:404});
  }
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];
  let bytes=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>1_000_000){await reader.cancel();return new Response(null,{status:404})}
      chunks.push(value);
    }
    const buffer=new Uint8Array(bytes);
    let offset=0;
    for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.byteLength;}
    const signature=new TextDecoder().decode(buffer.slice(0,12));
    if(!signature.startsWith('RIFF')||!signature.endsWith('WEBP'))return new Response(null,{status:404});
    return new Response(buffer,{headers:{'Content-Type':'image/webp','Cache-Control':'public,max-age=86400','X-Content-Type-Options':'nosniff'}});
  }finally{reader.releaseLock()}
}

export function briefCountry(brief:PublisherBrief) {
  return outlets[brief.country].country;
}

export async function getKenyaXLinks(){
  return cached('urban-news:kenya-x',30*60_000,async()=>{
    const rows=await readEdition('x-entertainment.json',20_000);
    if(!Array.isArray(rows)||rows.length>6)return [];
    return rows.flatMap(row=>{
      if(!isObject(row)||typeof row.url!=='string'||typeof row.user!=='string'||typeof row.date!=='string'||
        !/^[A-Za-z0-9_]{1,15}$/.test(row.user)||!/^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}\/status\/\d{8,25}$/.test(row.url)||
        !row.url.startsWith('https://x.com/'+row.user+'/status/'))return [];
      const age=Date.now()-Date.parse(row.date);
      return age>=0&&age<72*3600_000?[{url:row.url,user:row.user,date:row.date}]:[];
    });
  }).catch(()=>[]);
}
