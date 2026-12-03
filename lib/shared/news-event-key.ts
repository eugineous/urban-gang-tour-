import {headlineKinds,jaccard,namedEntities,normalizeTitle,sameEntity,titleTokens} from '@/lib/server/news-engine/text';

/**
 * C1: one identity per news event, shared by every lane (chart, engine, Git
 * briefs) and by the read side. Pure functions, no database, safe in the
 * browser. `scripts/news-event-key.py` mirrors this module and both must pass
 * `__tests__/fixtures/news-event-keys.json`.
 *
 *   chart|<apple track id>        one song, across every market
 *   album|<apple album id>        an album or EP page (an /album/ URL without ?i=)
 *   url|<normalized url>          one article (www. stripped, bbc.co.uk = bbc.com, no tracking)
 *   ent|<entity>|<kind>|<bucket>  a named subject doing one kind of thing in 48-hour bucket n
 *
 * Chart and listing pages (chartstats, soundcharts, Apple's chart feeds and
 * the like) are cited by many unrelated stories, so they never identify an
 * event: they get no `url|` key and never make two stories "the same".
 */
export const EVENT_BUCKET_MS=48*3600_000;
const TRACKING=/^(?:utm_.+|fbclid|gclid|dclid|msclkid)$/i;
const APPLE_HOST='music.apple.com';
/** Hosts whose pages list many songs or stories; a shared citation of one says nothing about the event. */
const LISTING_HOSTS=new Set(['chartstats.com','soundcharts.com','kworb.net','rss.marketingtools.apple.com','rss.applemarketingtools.com']);

export type NewsEventItem={headline:string;urls?:readonly string[];publishedAt?:string|number|null;newsCountry?:string};

/** Lower-case host without www., bbc.co.uk as bbc.com, https, sorted query without tracking parameters, no hash. '' for non-URLs. */
export function normalizeNewsUrl(value:string):string{
  let url:URL;
  try{url=new URL(String(value??'').trim())}catch{return ''}
  if(url.protocol!=='https:'&&url.protocol!=='http:')return '';
  let host=url.hostname.toLowerCase();
  if(!host)return '';
  if(host.startsWith('www.'))host=host.slice(4);
  if(host==='bbc.co.uk'||host.endsWith('.bbc.co.uk'))host=host.slice(0,-'bbc.co.uk'.length)+'bbc.com';
  const params=[...url.searchParams.entries()].filter(([key])=>!TRACKING.test(key)).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  const search=new URLSearchParams(params).toString();
  return 'https://'+host+(url.pathname||'/')+(search?'?'+search:'');
}

/** A chart or listing page: cited by many stories, so never an event identity. */
export function isListingUrl(normalized:string):boolean{
  if(!normalized)return true;
  let url:URL;try{url=new URL(normalized)}catch{return true}
  if(LISTING_HOSTS.has(url.hostname))return true;
  // An Apple Music page that names no song or album (a chart, playlist or artist page).
  if(url.hostname===APPLE_HOST){const ids=appleIds([normalized]);return !ids.tracks.length&&!ids.albums.length}
  return false;
}

/** Apple Music track and album ids cited by a story. A URL naming a track (?i= or /song/) counts as the track only. */
export function appleIds(urls:readonly string[]|undefined):{tracks:string[];albums:string[]}{
  const tracks:string[]=[],albums:string[]=[];
  for(const value of urls??[]){
    let url:URL;try{url=new URL(String(value))}catch{continue}
    if(url.hostname.toLowerCase()!==APPLE_HOST)continue;
    const segments=url.pathname.split('/').filter(Boolean);
    const kind=segments.length>=3?segments[1]:'',last=segments.at(-1)??'';
    let track=[...url.searchParams.entries()].find(([key,item])=>key==='i'&&/^\d+$/.test(item))?.[1];
    if(kind==='song'&&/^\d+$/.test(last))track=track??last;
    if(track){if(!tracks.includes(track))tracks.push(track)}
    else if(kind==='album'&&/^\d+$/.test(last)&&!albums.includes(last))albums.push(last);
  }
  return {tracks,albums};
}

function millis(value:NewsEventItem['publishedAt']):number|null{
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  if(typeof value!=='string'||!value.trim())return null;
  const time=Date.parse(value);
  return Number.isFinite(time)?time:null;
}
export const eventBucket=(time:number)=>Math.floor(time/EVENT_BUCKET_MS);

function eventUrls(urls:readonly string[]|undefined):string[]{
  const out:string[]=[];
  for(const value of urls??[]){const normalized=normalizeNewsUrl(value);if(normalized&&!isListingUrl(normalized)&&!out.includes(normalized))out.push(normalized)}
  return out;
}

/** Every key an item answers to, strongest first (chart, album, url, entity). `newsCountry` is accepted for callers; keys are market-free. */
export function eventKeys(item:NewsEventItem):string[]{
  const ids=appleIds(item.urls);
  const keys=[...ids.tracks.map(track=>'chart|'+track),...ids.albums.map(album=>'album|'+album)];
  for(const url of eventUrls(item.urls))if(!keys.includes('url|'+url))keys.push('url|'+url);
  const time=millis(item.publishedAt);
  if(time!==null){
    const bucket=String(eventBucket(time));
    const kinds=[...headlineKinds(item.headline??'')];
    for(const entity of namedEntities(item.headline??'')){
      const name=normalizeTitle(entity);
      if(name.length<=3)continue;
      for(const kind of kinds.length?kinds:['news']){const key=['ent',name,kind,bucket].join('|');if(!keys.includes(key))keys.push(key)}
    }
  }
  return keys;
}

/** Keys that identify one event on their own (a song, an album or one article). */
export function strongEventKeys(keys:readonly string[]):string[]{
  return keys.filter(key=>key.startsWith('chart|')||key.startsWith('album|')||key.startsWith('url|'));
}

/**
 * Two items describe one event when they share an Apple track or album, cite
 * the same article, or (inside one 48-hour bucket, and not about different
 * songs or albums, see differentWorks) read alike: whole-title Jaccard >= 0.5,
 * or the same named subject with the rest of the wording at Jaccard >= 0.35.
 */
export function sameNewsEvent(a:NewsEventItem,b:NewsEventItem):boolean{
  return samePreparedEvent(prepareNewsEvent(a),prepareNewsEvent(b));
}

/** An item's identity, computed once so lists can compare many pairs cheaply. */
export type PreparedNewsEvent={strong:string[];tracks:string[];albums:string[];bucket:number|null;tokens:Set<string>;names:string[]};
export function prepareNewsEvent(item:NewsEventItem):PreparedNewsEvent{
  const ids=appleIds(item.urls),time=millis(item.publishedAt);
  return {
    strong:[...ids.tracks.map(id=>'chart|'+id),...ids.albums.map(id=>'album|'+id),...eventUrls(item.urls).map(url=>'url|'+url)],
    tracks:ids.tracks,albums:ids.albums,
    bucket:time===null?null:eventBucket(time),
    tokens:titleTokens(item.headline??''),
    names:namedEntities(item.headline??'').map(normalizeTitle).filter(name=>name.length>3),
  };
}
export function samePreparedEvent(a:PreparedNewsEvent,b:PreparedNewsEvent):boolean{
  if(a.strong.some(key=>b.strong.includes(key)))return true;
  return a.bucket!==null&&a.bucket===b.bucket&&similarWording(a,b);
}
/**
 * Two items about different songs (both cite Apple tracks, none shared) or
 * different albums are different events, however alike their templated
 * headlines read ("X’s “A” ranks No. 3 …" vs "Y’s “B” ranks No. 4 …").
 */
export function differentWorks(a:Pick<PreparedNewsEvent,'tracks'|'albums'>,b:Pick<PreparedNewsEvent,'tracks'|'albums'>):boolean{
  if(a.tracks.length&&b.tracks.length)return !a.tracks.some(id=>b.tracks.includes(id));
  if(a.albums.length&&b.albums.length&&!a.tracks.length&&!b.tracks.length)return !a.albums.some(id=>b.albums.includes(id));
  return false;
}
/** The wording rule alone (callers have already matched the 48-hour bucket). */
export function similarWording(a:PreparedNewsEvent,b:PreparedNewsEvent):boolean{
  if(differentWorks(a,b))return false;
  if(jaccard(a.tokens,b.tokens)>=0.5)return true;
  const shared=a.names.filter(name=>b.names.some(other=>sameEntity(name,other)));
  if(!shared.length)return false;
  const nameTokens=new Set(shared.flatMap(name=>[...titleTokens(name)]));
  const rest=(tokens:Set<string>)=>new Set([...tokens].filter(token=>!nameTokens.has(token)));
  return jaccard(rest(a.tokens),rest(b.tokens))>=0.35;
}

/**
 * Collapse items that describe one event, keeping one per event (`prefer`
 * picks the survivor; by default the first in input order). Strong keys are
 * joined in linear time; wording is only compared inside one 48-hour bucket.
 * `onCollapse(kept, dropped)` is called for every removed item.
 */
export function collapseNewsEvents<T>(items:readonly T[],toEvent:(item:T)=>NewsEventItem,prefer:(a:T,b:T)=>number=()=>0,onCollapse?:(kept:T,dropped:T)=>void):T[]{
  const prepared=items.map(item=>prepareNewsEvent(toEvent(item)));
  const parent=items.map((_,index)=>index);
  const find=(i:number):number=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
  const union=(a:number,b:number)=>{const x=find(a),y=find(b);if(x!==y)parent[Math.max(x,y)]=Math.min(x,y)};
  const owner=new Map<string,number>(),buckets=new Map<number,number[]>();
  prepared.forEach((event,index)=>{
    for(const key of event.strong){const first=owner.get(key);if(first===undefined)owner.set(key,index);else union(first,index)}
    if(event.bucket!==null)buckets.set(event.bucket,[...(buckets.get(event.bucket)??[]),index]);
  });
  for(const members of buckets.values())for(let i=0;i<members.length;i++)for(let j=i+1;j<members.length;j++){
    const a=members[i],b=members[j];
    if(find(a)!==find(b)&&similarWording(prepared[a],prepared[b]))union(a,b);
  }
  const groups=new Map<number,number[]>();
  items.forEach((_,index)=>{const root=find(index);groups.set(root,[...(groups.get(root)??[]),index])});
  const keep=new Set<number>();
  for(const members of groups.values()){
    const best=members.reduce((winner,index)=>prefer(items[index],items[winner])<0?index:winner,members[0]);
    keep.add(best);
    if(onCollapse)for(const index of members)if(index!==best)onCollapse(items[best],items[index]);
  }
  return items.filter((_,index)=>keep.has(index));
}
