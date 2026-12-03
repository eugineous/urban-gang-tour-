import {blockedNewsMaterial,cleanNewsText} from '@/lib/shared/urban-news-editing';
import {SITE} from '@/lib/site';

/**
 * The one CMS-driven breaking flag. It is stored as JSON in the existing
 * `settings` table under BREAKING_SETTING_KEY (written by the admin desk):
 *   {id, headline, url, expiresAt, startsAt?, active?}
 * Only this public shape ever leaves the server.
 */
export const BREAKING_SETTING_KEY='urban-news:breaking';
export const BREAKING_DEFAULT_HOURS=4;
/** A flag can never stay up longer than this, whatever expiry was saved. */
const MAX_LIFETIME_MS=48*3600_000;

export type PublicBreaking={id:string;headline:string;url:string;expiresAt:string};

const instant=(value:unknown)=>{
  if(typeof value!=='string'&&!(value instanceof Date))return NaN;
  return new Date(value).getTime();
};

/** Same-site story links only: /news/... paths or this site's absolute URL, never another host. */
export function breakingStoryUrl(value:unknown):string|null{
  if(typeof value!=='string'||value.length>500)return null;
  const raw=value.trim();
  try{
    const site=new URL(SITE.domain);
    const url=new URL(raw,site);
    if(url.origin!==site.origin||url.username||url.password)return null;
    if(!/^\/news(?:\/|$)/.test(url.pathname))return null;
    return url.pathname+url.search+url.hash;
  }catch{return null}
}

/** Validates a stored flag; anything inactive, expired, not yet started, unsafe or off-policy is null. */
export function publicBreaking(value:unknown,now=Date.now()):PublicBreaking|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const flag=value as Record<string,unknown>;
  if(flag.active===false)return null;
  const id=typeof flag.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(flag.id)?flag.id:null;
  const headline=cleanNewsText(flag.headline).slice(0,180);
  const url=breakingStoryUrl(flag.url);
  if(!id||headline.length<4||!url||blockedNewsMaterial(headline))return null;
  const starts=flag.startsAt===undefined||flag.startsAt===null?NaN:instant(flag.startsAt);
  if(Number.isFinite(starts)&&starts>now)return null;
  const begin=Number.isFinite(starts)?starts:now;
  let expires=instant(flag.expiresAt);
  if(!Number.isFinite(expires))expires=Number.isFinite(starts)?starts+BREAKING_DEFAULT_HOURS*3600_000:NaN;
  if(!Number.isFinite(expires)||expires<=now||expires-begin>MAX_LIFETIME_MS)return null;
  return {id,headline,url,expiresAt:new Date(expires).toISOString()};
}

/**
 * Safety net for a flag whose story has gone away: a flag pointing at one
 * story (/news/<slug>) is only returned while that post is published, and an
 * engine-raised flag only while readers can see its live snapshot. That is
 * deliberately not the editorial stage: editing or holding a live story moves
 * it out of stage 'live' while /news/<slug> keeps serving it, and the banner
 * stays with it. Edition and brief pages are not stories and pass through.
 * One query. to_jsonb(p) keeps it parseable before the news columns exist.
 */
const BREAKING_READ=`SELECT s.value FROM settings s
 CROSS JOIN LATERAL (SELECT substring(s.value->>'url' from '^(?:https?://[^/?#]+)?/news/([^/?#]+)/?(?:[?#].*)?$') AS slug) story
 WHERE s.key=$1 AND (story.slug IS NULL OR story.slug IN ('east-africa','global','brief')
  OR EXISTS(SELECT 1 FROM posts p WHERE p.slug=story.slug AND p.published
   AND (s.value->>'source' IS DISTINCT FROM 'news-engine'
    OR to_jsonb(p)->'urban_news_public'->>'live'='true')))`;
export async function readBreakingSetting():Promise<unknown>{
  const {hasDb,q}=await import('@/lib/server/db');
  if(!hasDb())return null;
  const rows=await q<{value:unknown}>(BREAKING_READ,[BREAKING_SETTING_KEY]);
  return rows[0]?.value??null;
}

/**
 * The live flag for a server render, so the bar is in the first paint instead
 * of pushing the page down after hydration. Shares the API's 15 s coalesced
 * read; a slow or failed read gives null (the client poll still picks it up),
 * and it never holds a page render for more than SERVER_READ_BUDGET_MS.
 */
const SERVER_READ_BUDGET_MS=400;
export async function readLiveBreaking(now=Date.now()):Promise<PublicBreaking|null>{
  const {urbanNewsEnabled}=await import('@/lib/server/urban-news-mode');
  if(!urbanNewsEnabled())return null;
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    const {cached}=await import('@/lib/server/microcache');
    const stored=await Promise.race([
      // Its own key: a render that gives up at the budget ends its request and
      // Workers cancels the read, so the API must never coalesce onto it.
      cached('urban-news:breaking:render',15_000,readBreakingSetting,false),
      new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),SERVER_READ_BUDGET_MS)}),
    ]);
    return publicBreaking(stored,now);
  }catch{return null}
  finally{if(timer)clearTimeout(timer)}
}
