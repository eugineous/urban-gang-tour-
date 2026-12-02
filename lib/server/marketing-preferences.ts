import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {q,qSchema} from './db';
import {ensureEngagementSchema,EVENT_INTERESTS} from './engagement';
import {escapeEmailHtml} from './email-letterhead';
export type EventInterest=typeof EVENT_INTERESTS[number];

// Newsletter consent is double opt-in: a public sign-up stays pending until the
// emailed confirmation link is used, so nobody can enrol a third party's address.
// Rows that existed before double opt-in keep the single opt-in consent they were
// collected under (backfilled once as confirmed; see API.md). An unsubscribed
// address is kept only as a suppression key, so no later broadcast reaches it.
let consentSchema:Promise<void>|undefined;
export function ensureSubscriberConsentSchema():Promise<void>{
 if(!consentSchema)consentSchema=qSchema([
  `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ DEFAULT now()`,
  `ALTER TABLE subscribers ALTER COLUMN confirmed_at DROP DEFAULT`,
  `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS confirm_token_hash TEXT`,
  `ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS confirm_sent_at TIMESTAMPTZ`,
  `CREATE UNIQUE INDEX IF NOT EXISTS subscribers_confirm_token_hash ON subscribers(confirm_token_hash) WHERE confirm_token_hash IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS marketing_suppressions (email TEXT PRIMARY KEY, source TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
 ]).catch(error=>{consentSchema=undefined;throw error});
 return consentSchema;
}

// A subscriber row needs a confirmed opt-in; a saved account opt-out overrides it;
// accounts without either consent source never receive marketing. A suppression
// (unsubscribe link or admin removal) wins over any consent recorded before it.
export const MARKETING_RECIPIENTS_SQL=`SELECT DISTINCT s.email FROM subscribers s LEFT JOIN users u ON lower(u.email)=lower(s.email) LEFT JOIN notification_preferences p ON p.user_id=u.id WHERE s.confirmed_at IS NOT NULL AND COALESCE(p.marketing_email,true)=true AND ($1::text IS NULL OR p.user_id IS NULL OR jsonb_array_length(p.event_interests)=0 OR p.event_interests ? $1) AND NOT EXISTS (SELECT 1 FROM marketing_suppressions x WHERE x.email=lower(s.email) AND x.created_at>=s.confirmed_at) UNION SELECT u.email FROM users u JOIN notification_preferences p ON p.user_id=u.id WHERE p.marketing_email=true AND u.email IS NOT NULL AND ($1::text IS NULL OR jsonb_array_length(p.event_interests)=0 OR p.event_interests ? $1) AND NOT EXISTS (SELECT 1 FROM marketing_suppressions x WHERE x.email=lower(u.email) AND x.created_at>=p.updated_at)`;
export async function marketingRecipients(interest:EventInterest|null=null){await ensureEngagementSchema();await ensureSubscriberConsentSchema();return q<{email:string}>(MARKETING_RECIPIENTS_SQL,[interest])}

const EMAIL_RE=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function siteUrl(){const configured=process.env.SITE_URL||'https://urbangangtour.co.ke';try{return new URL(configured.includes('://')?configured:`https://${configured}`).origin}catch{return 'https://urbangangtour.co.ke'}}

// Unsubscribe links are signed per address, so a link opts out only its own
// recipient. Domain-separated from session cookies when the shared secret is used.
function unsubscribeSecret(){return process.env.UNSUBSCRIBE_SECRET||process.env.SESSION_SECRET||(process.env.NODE_ENV==='production'?null:'dev-secret-change-me')}
export function unsubscribeConfigured(){return unsubscribeSecret()!==null}
function unsubscribeMac(email:string){const secret=unsubscribeSecret();if(!secret)throw new Error('unsubscribe_secret_not_configured');return createHmac('sha256',secret).update('ugt-unsubscribe-v1\0'+email).digest('base64url')}
/** Query string carrying the encoded address and its signature (no plaintext email in URLs or logs). */
export function unsubscribeQuery(email:string){const clean=email.trim().toLowerCase();return new URLSearchParams({u:Buffer.from(clean).toString('base64url'),t:unsubscribeMac(clean)}).toString()}
export function verifyUnsubscribe(u:unknown,t:unknown):string|null{
 if(typeof u!=='string'||typeof t!=='string'||u.length>400||!/^[A-Za-z0-9_-]+$/.test(u)||!/^[A-Za-z0-9_-]{43}$/.test(t)||!unsubscribeConfigured())return null;
 const email=Buffer.from(u,'base64url').toString('utf8');
 if(email.length>254||email!==email.trim().toLowerCase()||!EMAIL_RE.test(email))return null;
 const a=Buffer.from(unsubscribeMac(email)),b=Buffer.from(t);
 return a.length===b.length&&timingSafeEqual(a,b)?email:null;
}
/** One statement: account opt-out, subscriber removal and suppression land together. */
export async function unsubscribeMarketing(email:string,source:'link'|'one_click'|'admin'){
 await ensureEngagementSchema();await ensureSubscriberConsentSchema();
 const clean=email.trim().toLowerCase();
 await q(`WITH prefs AS (UPDATE notification_preferences SET marketing_email=false,updated_at=now() WHERE user_id IN (SELECT id FROM users WHERE lower(email)=$1) RETURNING user_id), removed AS (DELETE FROM subscribers WHERE lower(email)=$1 RETURNING email) INSERT INTO marketing_suppressions(email,source) VALUES($1,$2) ON CONFLICT(email) DO UPDATE SET source=EXCLUDED.source,created_at=now() RETURNING email`,[clean,source]);
}

const hashConfirmToken=(token:string)=>createHash('sha256').update('ugt-subscribe-confirm-v1\0'+token).digest('hex');
/** Store a pending opt-in and return a fresh token, or null when no email should be sent (already confirmed, or one was sent in the last 24h). */
export async function requestSubscription(email:string):Promise<string|null>{
 await ensureSubscriberConsentSchema();
 const token=randomBytes(32).toString('base64url');
 const rows=await q<{email:string}>(`INSERT INTO subscribers(email,confirmed_at,confirm_token_hash,confirm_sent_at) VALUES($1,NULL,$2,now()) ON CONFLICT(email) DO UPDATE SET confirm_token_hash=EXCLUDED.confirm_token_hash,confirm_sent_at=now() WHERE subscribers.confirmed_at IS NULL AND (subscribers.confirm_sent_at IS NULL OR subscribers.confirm_sent_at<now()-interval '24 hours') RETURNING email`,[email,hashConfirmToken(token)]);
 return rows.length?token:null;
}
/** Let a pending address ask again when its confirmation was never handed to the provider. */
export async function releaseSubscriptionRequest(email:string){await q(`UPDATE subscribers SET confirm_sent_at=NULL WHERE email=$1 AND confirmed_at IS NULL`,[email])}
/** Confirm a pending opt-in exactly once; an explicit re-subscription clears an earlier suppression. */
export async function confirmSubscription(token:unknown):Promise<string|null>{
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 await ensureSubscriberConsentSchema();
 const rows=await q<{email:string}>(`WITH c AS (UPDATE subscribers SET confirmed_at=now(),confirm_token_hash=NULL WHERE confirm_token_hash=$1 AND confirmed_at IS NULL AND confirm_sent_at>now()-interval '7 days' RETURNING email), cleared AS (DELETE FROM marketing_suppressions WHERE email IN (SELECT lower(email) FROM c)) SELECT email FROM c`,[hashConfirmToken(token)]);
 return rows[0]?.email||null;
}

/** Minimal no-script page for the confirm and unsubscribe links. GET never mutates; the button POSTs.
 * strict-origin, not no-referrer: a no-referrer document sends `Origin: null` on its form POST, which the
 * subscribe route's origin check rejects. strict-origin keeps the real Origin and still never leaks the token path. */
export function consentPage(title:string,bodyHtml:string,status=200){
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeEmailHtml(title)} - Urban Gang Tour</title><style>body{margin:0;background:#f4f1f3;color:#211b20;font:16px/1.6 system-ui,Arial,sans-serif}main{max-width:32rem;margin:3rem auto;padding:24px 16px}h1{font-size:1.6rem;line-height:1.25}button{background:#941358;color:#fff;border:0;border-radius:999px;padding:.75rem 1.4rem;font:inherit;cursor:pointer}a{color:#941358}</style></head><body><main><h1>${escapeEmailHtml(title)}</h1>${bodyHtml}<p><a href="/">Back to urbangangtour.co.ke</a></p></main></body></html>`,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'strict-origin','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}});
}
