import {createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {SCHOOL_ALBUMS,validSchoolAlbum} from '../shared/school-albums';
import type {PoolClient} from './db';
type Pool={connect():Promise<PoolClient>;end():Promise<void>};
export type StoreDeps={db:()=>Pool|null;q:<T=any>(sql:string,params?:any[])=>Promise<T[]>;qSchema:(sql:readonly string[])=>Promise<void>};

export const MAX_ASSETS=250, MAX_REACTIONS=25000, MAX_COMMENTS=5000, MAX_ASSET_REACTIONS=2000, MAX_ASSET_COMMENTS=100, MAX_DAILY_WRITES=5000;
export const schema=[
 `CREATE TABLE IF NOT EXISTS gallery_engagement_policy (
    asset_id integer PRIMARY KEY, asset_version integer NOT NULL, asset_url text NOT NULL,
    engagement boolean NOT NULL DEFAULT false, downloadable boolean NOT NULL DEFAULT false,
    evidence text NOT NULL CHECK(length(evidence) BETWEEN 8 AND 180),
    album_slug text CHECK(album_slug IS NULL OR album_slug IN (${SCHOOL_ALBUMS.map(a=>"'"+a.slug+"'").join(',')})), school_release_ref text, download_title text, creator_credit text, copyright_holder text, school_liaison_ref text, release_expires_at timestamptz,
    revised_at timestamptz NOT NULL DEFAULT now())`,
 `CREATE TABLE IF NOT EXISTS gallery_engagement_like (
    asset_id integer NOT NULL, asset_version integer NOT NULL, visitor char(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(asset_id,asset_version,visitor))`,
 `CREATE TABLE IF NOT EXISTS gallery_engagement_comment (
    id text PRIMARY KEY, asset_id integer NOT NULL, asset_version integer NOT NULL, visitor char(64) NOT NULL,
    body text NOT NULL CHECK(length(body)<=160), day date NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
    UNIQUE(asset_id,asset_version,visitor,day))`,
 `CREATE INDEX IF NOT EXISTS gallery_engagement_comment_status ON gallery_engagement_comment(status,asset_id,asset_version,created_at)`,
 `CREATE INDEX IF NOT EXISTS gallery_engagement_album_order ON gallery_engagement_policy(album_slug,asset_id) WHERE downloadable IS TRUE`,
 `CREATE TABLE IF NOT EXISTS gallery_engagement_budget (slot integer PRIMARY KEY CHECK(slot=1), day date NOT NULL, writes integer NOT NULL CHECK(writes>=0))`
];

export const validId=(x:unknown):number|null=>{
 const s=typeof x==='number'?String(x):x;
 return typeof s==='string'&&/^[1-9]\d{0,9}$/.test(s)&&Number(s)<=2147483647?Number(s):null;
};
export const validComment=(x:unknown):string|null=>{
 if(typeof x!=='string')return null;
 const s=x.trim().normalize('NFKC');
 // No URLs, handles, numbers, contact fields, HTML, control/bidi characters or line breaks.
 return s.length>=2&&s.length<=160&&!/[0-9@<>\p{Cc}\p{Cf}\p{Cs}]/u.test(s)&&!/(?:https?|www\.|\.com\b|\.co\.ke\b|phone|whatsapp|address|password|contact me|dm me|my school|class of)/i.test(s)?s:null;
};
export const validEventTitle=(x:unknown):x is string=>typeof x==='string'&&x===x.trim()&&x.length>=3&&x.length<=100&&/^[\p{L}\p{N} .,'’&()!\-]+$/u.test(x)&&!/(?:www\.|https?|@)/i.test(x);
const COOKIE='ugt_gallery_vote';
const hash=(secret:string,kind:string,value:string)=>createHmac('sha256',secret).update('gallery-engagement:'+kind+':'+value).digest('hex');
export function visitorCookie(raw:string|null,secret:string) {
 const item=raw?.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
 const match=/^([a-f0-9]{48})\.([a-f0-9]{64})$/.exec(item||'');
 if(!match||!timingSafeEqual(Buffer.from(match[2],'hex'),Buffer.from(hash(secret,'cookie',match[1]),'hex')))return null;
 return hash(secret,'visitor',match[1]);
}
export function mintVisitor(secret:string) {
 const id=randomBytes(24).toString('hex');
 return {visitor:hash(secret,'visitor',id),cookie:COOKIE+'='+id+'.'+hash(secret,'cookie',id)+'; Path=/api/site-data/gallery-engagement; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict'};
}
export type Policy={id:number;url:string;caption:string;category:string;version:number;engagement:boolean;downloadable:boolean;evidence:string|null;schoolPhoto:boolean;youth:boolean;albumSlug:string|null;schoolReleaseRef:string|null;downloadTitle:string|null;creatorCredit:string|null;copyrightHolder:string|null;schoolLiaisonRef:string|null;releaseExpiresAt:string|null};
const owned=`g.url ~ '^/media/gallery/[A-Za-z0-9/_.-]+$' AND strpos(g.url,'..')=0 AND coalesce(to_jsonb(g)->>'media_type','photograph') IN ('photograph','video')`;
const live=`g.published IS TRUE AND to_jsonb(g)->>'removed_at' IS NULL AND ${owned}`;
const youth=`(concat_ws(' ',g.category,g.caption) ~* '(school|student|minor|junior)' OR p.album_slug IS NOT NULL)`;
const schoolPhoto=`coalesce(to_jsonb(g)->>'media_type','photograph')='photograph'`;
const schoolSlugs=SCHOOL_ALBUMS.map(a=>"'"+a.slug+"'").join(',');
const knownAlbum=`p.album_slug IN (${schoolSlugs})`;
const engaging=`p.engagement IS TRUE AND NOT (${youth})`;
const downloading=`p.downloadable IS TRUE AND (${schoolPhoto}) AND ${knownAlbum} AND p.school_release_ref IS NOT NULL AND p.download_title IS NOT NULL AND p.creator_credit IS NOT NULL AND p.copyright_holder IS NOT NULL AND p.school_liaison_ref IS NOT NULL AND p.release_expires_at>now()`;
const match=`p.asset_id=g.id AND p.asset_version=g.version AND p.asset_url=g.url`;
const projection=`g.id,g.url,g.caption,g.category,g.version,coalesce((${engaging}),false) AS engagement,coalesce((${downloading}),false) AS downloadable,p.evidence,p.album_slug AS "albumSlug",(${schoolPhoto}) AS "schoolPhoto",(${youth}) AS youth,p.school_release_ref AS "schoolReleaseRef",p.download_title AS "downloadTitle",p.creator_credit AS "creatorCredit",p.copyright_holder AS "copyrightHolder",p.school_liaison_ref AS "schoolLiaisonRef",p.release_expires_at AS "releaseExpiresAt"`;
class EngagementError extends Error{constructor(public reason:string,public status:number){super(reason)}}
export function errorReply(e:unknown){return e instanceof EngagementError?{error:e.reason,status:e.status}:{error:'engagement_unavailable',status:503}}
const fail=(s:string,status:number):never=>{throw new EngagementError(s,status)};

export function createGalleryStore({db,q,qSchema}:StoreDeps){
async function policy(id:number):Promise<Policy|null>{
 const rows=await q<Policy>(`SELECT ${projection} FROM gallery_photos g LEFT JOIN gallery_engagement_policy p ON ${match} WHERE g.id=$1 AND ${live}`,[id]);return rows[0]||null;
}
async function state(id:number,visitor:string|null){
 const rows=await q<{engagement:boolean;downloadable:boolean;likes:number;liked:boolean;comments:{id:string;body:string;createdAt:string}[]}>(`
 SELECT (${engaging}) AS engagement,(${downloading}) AS downloadable,
 CASE WHEN ${engaging} THEN (SELECT count(*)::int FROM gallery_engagement_like l WHERE l.asset_id=g.id AND l.asset_version=g.version) ELSE NULL END AS likes,
 CASE WHEN ${engaging} AND $2::text IS NOT NULL THEN EXISTS(SELECT 1 FROM gallery_engagement_like l WHERE l.asset_id=g.id AND l.asset_version=g.version AND l.visitor=$2) ELSE false END AS liked,
 CASE WHEN ${engaging} THEN coalesce((SELECT json_agg(x) FROM (
   SELECT c.id,c.body,c.created_at AS "createdAt" FROM gallery_engagement_comment c WHERE c.asset_id=g.id AND c.asset_version=g.version AND c.status='approved' ORDER BY c.created_at,c.id LIMIT 50
 ) x),'[]'::json) ELSE '[]'::json END AS comments
 FROM gallery_photos g JOIN gallery_engagement_policy p ON ${match} WHERE g.id=$1 AND ${live}`,[id,visitor]);
 const row=rows[0];if(!row)return {ok:true,eligible:false,downloadable:false};
 return {ok:true,eligible:row.engagement===true,downloadable:row.downloadable===true,...(row.downloadable===true?{downloadUrl:'/api/site-data/gallery-engagement?id='+id+'&download=1'}:{}),...(row.engagement===true?{likes:row.likes,liked:row.liked,comments:row.comments}:{})};
}
async function initEngagement(){await qSchema(schema);}
async function locked<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{
 const pool=db();if(!pool)throw Error('db_not_configured');let c:PoolClient|undefined;
 try {c=await pool.connect();await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtext('ugt:gallery-engagement:v1'))");const result=await fn(c);await c.query('COMMIT');return result;}
 catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c?.release();await pool.end();}
}
async function readPolicy(c:PoolClient,id:number){
 const row=(await c.query<Policy>(`SELECT ${projection} FROM gallery_photos g LEFT JOIN gallery_engagement_policy p ON ${match} WHERE g.id=$1 AND ${live} FOR UPDATE OF g`,[id])).rows[0];if(!row)fail('asset_not_eligible',404);return row;
}
async function budget(c:PoolClient){
 const result=await c.query(`INSERT INTO gallery_engagement_budget(slot,day,writes) VALUES(1,(now() AT TIME ZONE 'UTC')::date,1)
 ON CONFLICT(slot) DO UPDATE SET day=excluded.day,writes=CASE WHEN gallery_engagement_budget.day=excluded.day THEN gallery_engagement_budget.writes+1 ELSE 1 END
 WHERE gallery_engagement_budget.day<>excluded.day OR gallery_engagement_budget.writes<$1 RETURNING writes`,[MAX_DAILY_WRITES]);
 if(!result.rowCount)fail('daily_capacity_reached',429);
}
async function capacity(c:PoolClient,table:'gallery_engagement_like'|'gallery_engagement_comment',id:number,version:number){
 const row=(await c.query<{total:number;asset:number}>(`SELECT count(*)::int AS total,count(*) FILTER(WHERE asset_id=$1 AND asset_version=$2)::int AS asset FROM ${table}`,[id,version])).rows[0];
 const likes=table==='gallery_engagement_like';if(row.total>=(likes?MAX_REACTIONS:MAX_COMMENTS)||row.asset>=(likes?MAX_ASSET_REACTIONS:MAX_ASSET_COMMENTS))fail('capacity_reached',429);
}
async function setLike(id:number,visitor:string,liked:boolean){
 await locked(async c=>{
  const p=await readPolicy(c,id);if(!p.engagement)fail('engagement_disabled',403);
  const key=[id,p.version,visitor];
  const exists=(await c.query('SELECT 1 FROM gallery_engagement_like WHERE asset_id=$1 AND asset_version=$2 AND visitor=$3',key)).rowCount;
  if(Boolean(exists)===liked)return;
  await budget(c);
  if(liked){await capacity(c,'gallery_engagement_like',id,p.version);await c.query('INSERT INTO gallery_engagement_like(asset_id,asset_version,visitor) VALUES($1,$2,$3)',key)}
  else await c.query('DELETE FROM gallery_engagement_like WHERE asset_id=$1 AND asset_version=$2 AND visitor=$3',key);
 });
 return state(id,visitor);
}
async function submitComment(id:number,visitor:string,body:string){
 if(validComment(body)!==body)fail('unsafe_comment',400);
 return locked(async c=>{
  const p=await readPolicy(c,id);if(!p.engagement)fail('engagement_disabled',403);
  const old=(await c.query<{body:string;status:string}>(`SELECT body,status FROM gallery_engagement_comment WHERE asset_id=$1 AND asset_version=$2 AND visitor=$3 AND day=(now() AT TIME ZONE 'UTC')::date`,[id,p.version,visitor])).rows[0];
  if(old){if(old.body===body&&old.status==='pending')return {ok:true,status:'pending' as const};fail('daily_comment_limit',429)}
  await budget(c);await capacity(c,'gallery_engagement_comment',id,p.version);
  await c.query(`INSERT INTO gallery_engagement_comment(id,asset_id,asset_version,visitor,body,day) VALUES($1,$2,$3,$4,$5,(now() AT TIME ZONE 'UTC')::date)`,[randomBytes(18).toString('hex'),id,p.version,visitor,body]);
  return {ok:true,status:'pending' as const};
 });
}
async function reviewPolicy(id:number,version:number,engagement:boolean,downloadable:boolean,evidence:string,ownership:boolean,noIdentifiableMinors:boolean,releaseRights:boolean,downloadRights:boolean,schoolReleaseReviewed=false,studentDistribution=false,schoolReleaseRef='',downloadTitle='',creatorCredit='',copyrightHolder='',schoolLiaisonRef='',releaseExpiresAt='',publicChannelApproved=false,albumSlug='',albumConfirmed=false){
 if(engagement&&(!ownership||!noIdentifiableMinors||!releaseRights||!/^[a-zA-Z0-9 ._:/-]{8,180}$/.test(evidence)))fail('review_evidence_required',400);
 if(downloadable&&(!ownership||!downloadRights||!schoolReleaseReviewed||!studentDistribution||!/^[a-zA-Z0-9 ._:/-]{8,180}$/.test(schoolReleaseRef)||!validEventTitle(downloadTitle)||!validEventTitle(creatorCredit)||!validEventTitle(copyrightHolder)||!/^[a-zA-Z0-9 ._:/-]{8,180}$/.test(schoolLiaisonRef)||!/^\d{4}-\d{2}-\d{2}$/.test(releaseExpiresAt)||!Number.isFinite(Date.parse(releaseExpiresAt))||new Date(Date.parse(releaseExpiresAt)).toISOString().slice(0,10)!==releaseExpiresAt||Date.parse(releaseExpiresAt+'T23:59:59Z')<=Date.now()||!publicChannelApproved||!validSchoolAlbum(albumSlug)||!albumConfirmed))fail('school_release_evidence_required',400);
 return locked(async c=>{
  const p=await readPolicy(c,id);if(p.version!==version)fail('asset_changed_refresh',409);
  if(engagement&&(p.youth||downloadable))fail('youth_engagement_disabled',403);
  if(downloadable&&!p.schoolPhoto)fail('download_school_photo_only',403);
  const existing=(await c.query('SELECT 1 FROM gallery_engagement_policy WHERE asset_id=$1',[id])).rowCount;
  if(!existing&&!engagement&&!downloadable)return {ok:true};
  if(!existing&&(await c.query<{n:number}>('SELECT count(*)::int AS n FROM gallery_engagement_policy')).rows[0].n>=MAX_ASSETS)fail('review_capacity_reached',429);
  await c.query(`INSERT INTO gallery_engagement_policy(asset_id,asset_version,asset_url,engagement,downloadable,evidence,school_release_ref,download_title,creator_credit,copyright_holder,school_liaison_ref,release_expires_at,album_slug)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::timestamptz,$13) ON CONFLICT(asset_id) DO UPDATE SET asset_version=excluded.asset_version,asset_url=excluded.asset_url,engagement=excluded.engagement,downloadable=excluded.downloadable,evidence=excluded.evidence,school_release_ref=excluded.school_release_ref,download_title=excluded.download_title,creator_credit=excluded.creator_credit,copyright_holder=excluded.copyright_holder,school_liaison_ref=excluded.school_liaison_ref,release_expires_at=excluded.release_expires_at,album_slug=coalesce(excluded.album_slug,gallery_engagement_policy.album_slug),revised_at=now()`,[id,version,p.url,engagement,downloadable,engagement?evidence:downloadable?'School download only':'Disabled by owner',downloadable?schoolReleaseRef:null,downloadable?downloadTitle:null,downloadable?creatorCredit:null,downloadable?copyrightHolder:null,downloadable?schoolLiaisonRef:null,downloadable?releaseExpiresAt+'T23:59:59Z':null,downloadable?albumSlug:null]);
  return {ok:true};
 });
}
async function pendingComments(status:'pending'|'approved'='pending'){
 return q<{id:string;asset_id:number;asset_version:number;body:string;caption:string;created_at:string}>(`
 SELECT c.id,c.asset_id,c.asset_version,c.body,g.caption,c.created_at FROM gallery_engagement_comment c
 JOIN gallery_photos g ON g.id=c.asset_id AND g.version=c.asset_version
 JOIN gallery_engagement_policy p ON ${match}
 WHERE c.status=$1 AND (${engaging}) AND ${live} ORDER BY c.created_at,c.id LIMIT 50`,[status]);
}
async function moderateComment(id:string,decision:'approve'|'reject',safeReview:boolean){
 if(!/^[a-f0-9]{36}$/.test(id)||decision==='approve'&&!safeReview)fail('moderation_confirmation_required',400);
 return locked(async c=>{
  const row=(await c.query<{asset_id:number;asset_version:number;body:string;status:string}>('SELECT asset_id,asset_version,body,status FROM gallery_engagement_comment WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!row)fail('not_found',404);
  if(row.status==='rejected'||row.status==='approved'&&decision==='approve')return {ok:true,status:row.status};
  if(decision==='approve'){const p=await readPolicy(c,row.asset_id);if(!p.engagement||p.version!==row.asset_version||validComment(row.body)!==row.body)fail('asset_or_comment_not_eligible',409)}
  const status=decision==='approve'?'approved':'rejected';
  // Rejected unsafe content is not retained; the moderation receipt and dedup key remain.
  await c.query('UPDATE gallery_engagement_comment SET status=$2,body=CASE WHEN $2=\'rejected\' THEN \'\' ELSE body END WHERE id=$1',[id,status]);
  return {ok:true,status};
 });
}

async function downloadEligibleByUrl(url:string) {
 const rows=await q<Policy>(`SELECT ${projection} FROM gallery_photos g JOIN gallery_engagement_policy p ON ${match} WHERE g.url=$1 AND ${live} AND (${downloading}) LIMIT 1`,[url]);return rows[0]||null;
}

async function album(slug:string,after:number|null){
 if(!validSchoolAlbum(slug))fail('unknown_school_album',404);
 if(after!==null&&validId(after)===null)fail('invalid_cursor',400);
 const rows=await q<{id:number;url:string;caption:string;width:number|null;height:number|null}>(`
  SELECT g.id,g.url,p.download_title AS caption,g.width,g.height
  FROM gallery_photos g JOIN gallery_engagement_policy p ON ${match}
  WHERE p.album_slug=$1 AND g.id>$2 AND ${live} AND (${downloading})
  ORDER BY g.id LIMIT 41`,[slug,after??0]);
 const photos=rows.slice(0,40).map(row=>({id:String(row.id),url:row.url,caption:row.caption,altText:'Approved Urban Gang Tour school event photograph',downloadable:true,...(Number.isSafeInteger(row.width)&&Number(row.width)>0&&Number.isSafeInteger(row.height)&&Number(row.height)>0?{width:row.width,height:row.height}:{})}));
 return {ok:true,verified:true,photos,next:rows.length>40?String(rows[39].id):null};
}
return {album,policy,state,initEngagement,setLike,submitComment,reviewPolicy,pendingComments,moderateComment,downloadEligibleByUrl};
}
