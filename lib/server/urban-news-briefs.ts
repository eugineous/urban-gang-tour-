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
import {blockedNewsMaterial} from '@/lib/shared/urban-news-editing';
import {cached} from './microcache';
import {canonicalNewsUrl} from './urban-news-policy';

const archive = newsroomArchive;
const outlets = {
  KE: {publisher:'The Standard Entertainment', hosts:['www.standardmedia.co.ke','www.tnx.africa'], country:'Kenya'},
  UG: {publisher:'Matooke Republic', hosts:['www.matookerepublic.com'], country:'Uganda'},
  NG: {publisher:'NotJustOk', hosts:['notjustok.com'], country:'Nigeria'},
  GB: {publisher:'BBC News', hosts:['www.bbc.co.uk','www.bbc.com'], country:'United Kingdom'},
  TZ: {publisher:'BBC News Swahili', hosts:['www.bbc.co.uk','www.bbc.com'], country:'Tanzania'},
  SO: {publisher:'BBC News Somali', hosts:['www.bbc.co.uk','www.bbc.com'], country:'Somalia'},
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
    const outlet=outlets[row.country as keyof typeof outlets];
    const publisher=outlet.publisher===row.publisher?outlet.publisher:row.country==='KE'&&row.publisher==='The Standard Sport'?'The Standard Sport':null;
    if(!publisher||blockedNewsMaterial(row.headline as string,row.sourceHeadline as string,row.body as string,row.url as string)||!topics.some(topic=>topic===row.topic)||
      !storyText(row.sourceHeadline,190)||!storyText(row.headline,230)||!storyText(row.body,450)||typeof row.sourceDate!=='string'||
      !Number.isFinite(Date.parse(row.sourceDate))||typeof row.publishedAt!=='string'||
      !Number.isFinite(Date.parse(row.publishedAt))||Date.parse(row.publishedAt)>Date.now()+60000)return [];
    let url:URL;
    try{url=new URL(canonicalNewsUrl(row.url))}catch{return []}
    if(url.protocol!=='https:'||!outlet.hosts.some(host=>host===url.hostname)||
      typeof row.id!=='string'||row.id!==createHash('sha256').update(url.href).digest('hex').slice(0,24))return [];
    const sourcePhoto=parsePhoto(row.sourcePhoto,outlet.hosts);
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

const editorialReports=([...reports,...archiveRepairs] as PublisherBrief[]).filter(brief=>!retracted.has(brief.id)&&!blockedNewsMaterial(brief.headline,brief.body,...(brief.paragraphs??[])));
function mergeReports(rows:PublisherBrief[]) {
  const saved=parsePublisherBriefs(publicBackup);
  const newest=new Map(rows.map(story=>[story.id,story]));
  for(const story of saved){
    const current=newest.get(story.id);
    if(!current||(!isFullNewsReport(current)&&isFullNewsReport(story)))newest.set(story.id,story);
  }
  for(const story of editorialReports)newest.set(story.id,story);
  return [...newest.values()]
    .sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
}

export function isFullNewsReport(brief:PublisherBrief){
  return (brief.paragraphs?.length??0)>=2 && Boolean(briefPhoto(brief));
}

const archiveRows=()=>cached('urban-news:brief-archive',15*60_000,async()=>parsePublisherBriefs(await readEdition('archive-briefs.json',1_250_000),1500));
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

export async function getPublisherBriefs(country?:string) {
  const fresh=await cached('urban-news:local-edition',5*60_000,async()=>{
    return parsePublisherBriefs(await readEdition('latest-briefs.json'));
  }).catch(error=>{console.warn('[urban-news] latest-briefs unavailable, serving bundled copy',errorText(error));return parsePublisherBriefs(bundledBriefs)});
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
  if(historical)return found(mergeReports([...historical,...latest]).filter(isFullNewsReport).find(sameStory)??local);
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
