import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';
import {appleIds,EVENT_BUCKET_MS,eventKeys,normalizeNewsUrl as c1NormalizeNewsUrl} from '@/lib/shared/news-event-key';
import {entityKey} from './text';

/**
 * Engine side of the shared event identity. URL and Apple keys come straight
 * from C1 (`lib/shared/news-event-key.ts`), so a brief, a chart story and an
 * engine story citing one article or song share the same key:
 *   `chart|<appleTrackId>`  `album|<appleAlbumId>`  `url|<normalized url>`
 *   `ent|<entity>|<kind>|<48h bucket>`  (bucket = floor(epoch ms / 48 h))
 * The engine's own `ent|` key uses the cluster's agreed subject and kind.
 */
export {appleIds,EVENT_BUCKET_MS};

/** C1 normalization (no `www.`, `bbc.co.uk` = `bbc.com`, https, no tracking, no hash); null for non-URLs. */
export function normalizeNewsUrl(value:string):string|null{
 return c1NormalizeNewsUrl(value)||null;
}

export const eventBucket=(at:number|string)=>Math.floor((typeof at==='number'?at:Date.parse(at))/EVENT_BUCKET_MS);
/** `ent|<entity>|<kind>|<bucket>`, or null when the entity is too short to identify anyone. */
export function entityEventKey(entity:string,kind:string,bucket:number):string|null{
 const name=entityKey(entity).replace(/\|/g,' ').trim();
 if(name.length<4||!Number.isFinite(bucket))return null;
 return 'ent|'+name+'|'+(kind.replace(/[^a-z]/g,'')||'news')+'|'+bucket;
}

/** Source keys for a set of URLs (C1): Apple track/album ids and every normalized article URL (chart and listing pages excluded). */
export function sourceEventKeys(urls:readonly string[]):string[]{
 return eventKeys({headline:'',urls});
}

const time=(item:EngineHeadline)=>Date.parse(item.publishedAt||item.observedAt);
/**
 * A cluster's stable key: its subject, the kind of event its headlines agree
 * on and the 48-hour bucket of its earliest report. Adding later coverage never
 * changes it (unlike a hash of the alphabetically first URL). Clusters with no
 * usable subject fall back to the earliest report's normalized URL.
 */
export function clusterEventKey(subject:string|undefined,kind:string,items:readonly EngineHeadline[]):string{
 const first=[...items].sort((a,b)=>time(a)-time(b)||a.url.localeCompare(b.url))[0];
 const key=subject?entityEventKey(subject,kind,eventBucket(time(first))):null;
 return key??'url|'+(normalizeNewsUrl(first.url)??first.url);
}

/** Every key to look the cluster's event up by: its own key, the neighbouring buckets, and its sources. */
type KeyedCluster={eventKey?:string;items:readonly EngineHeadline[]};
const ownKey=(cluster:KeyedCluster)=>cluster.eventKey??clusterEventKey(undefined,'news',cluster.items);
export function clusterLookupKeys(cluster:KeyedCluster):string[]{
 const own=ownKey(cluster),keys=new Set<string>([own]);
 const match=/^(ent\|.+\|[a-z]+\|)(-?\d+)$/.exec(own);
 if(match){const bucket=Number(match[2]);keys.add(match[1]+(bucket-1));keys.add(match[1]+(bucket+1))}
 for(const key of sourceEventKeys(cluster.items.map(item=>item.url)))keys.add(key);
 return [...keys];
}
/** Keys a published or held cluster claims: its own key and its sources (never the neighbouring buckets). */
export function clusterClaimKeys(cluster:KeyedCluster):string[]{
 return [...new Set([ownKey(cluster),...sourceEventKeys(cluster.items.map(item=>item.url))])];
}
