import {NextResponse} from 'next/server';
import {cronSecretMatches} from '@/lib/server/cron-auth';
import {sendIndexNow} from '@/lib/server/indexnow';
import {SITE_SITEMAPS, submitSitemapsToSearchConsole} from '@/lib/server/search-console';
export const dynamic = 'force-dynamic';
const reply = (data: unknown, status = 200) => NextResponse.json(data, {status, headers: {'Cache-Control': 'private, no-store'}});

/**
 * POST /api/internal/cron/search-console - scheduler only (scheduler.mjs SITE_JOBS).
 * Roles: none. Auth: x-ugt-cron must equal UGT_CRON_SECRET (constant-time) -> 401 otherwise.
 * Every 6 hours (the first 15-minute slot of 00, 06, 12 and 18 UTC) it resubmits every
 * sitemap to Google Search Console and pings IndexNow (Bing and others) with them; other
 * ticks answer {ok:true,state:'not_due'}. Provider outcomes remain independent;
 * an actual failure is a 503, not a successful submission claim. Missing Google
 * credentials are explicitly not_configured while IndexNow can still succeed.
 */
export async function POST(req: Request) {
  const secret = process.env.UGT_CRON_SECRET || '';
  if (!secret) return reply({error: 'search_console_not_configured'}, 503);
  if (!cronSecretMatches(req.headers.get('x-ugt-cron'), secret)) return reply({error: 'unauthorized'}, 401);
  const now = new Date();
  const force = new URL(req.url).searchParams.get('force') === '1';
  if (!force && !(now.getUTCHours() % 6 === 0 && now.getUTCMinutes() < 15)) return reply({ok: true, state: 'not_due'});
  const google = await submitSitemapsToSearchConsole().catch(()=>({state:'failed' as const,submitted:[]}));
  // The old nonfatal hook swallowed provider errors; its resolved promise was
  // not delivery evidence. Keep one request and use the explicit outcome.
  const indexnow = await sendIndexNow([...SITE_SITEMAPS]).catch(()=> 'failed' as const);
  const error=google.state==='failed'||google.state==='not_owner'?'search_console_failed':indexnow!=='sent'?'indexnow_failed':null;
  return reply({ok: !error, state:'ran',google,indexnow,...(error?{error}:{})},error?503:200);
}
