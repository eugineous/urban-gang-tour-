import {NextResponse} from 'next/server';
import {cronSecretMatches} from '@/lib/server/cron-auth';
import {pingIndexNow} from '@/lib/server/indexnow';
import {SITE_SITEMAPS, submitSitemapsToSearchConsole} from '@/lib/server/search-console';
export const dynamic = 'force-dynamic';
const reply = (data: unknown, status = 200) => NextResponse.json(data, {status, headers: {'Cache-Control': 'private, no-store'}});

/**
 * POST /api/internal/cron/search-console - scheduler only (scheduler.mjs SITE_JOBS).
 * Roles: none. Auth: x-ugt-cron must equal UGT_CRON_SECRET (constant-time) -> 401 otherwise.
 * Every 6 hours (the first 15-minute slot of 00, 06, 12 and 18 UTC) it resubmits every
 * sitemap to Google Search Console and pings IndexNow (Bing and others) with them; other
 * ticks answer {ok:true,state:'not_due'}. 200 {ok,state,google:{state,submitted},indexnow:'sent'|'failed'}.
 */
export async function POST(req: Request) {
  const secret = process.env.UGT_CRON_SECRET || '';
  if (!secret) return reply({error: 'search_console_not_configured'}, 503);
  if (!cronSecretMatches(req.headers.get('x-ugt-cron'), secret)) return reply({error: 'unauthorized'}, 401);
  const now = new Date();
  const force = new URL(req.url).searchParams.get('force') === '1';
  if (!force && !(now.getUTCHours() % 6 === 0 && now.getUTCMinutes() < 15)) return reply({ok: true, state: 'not_due'});
  const google = await submitSitemapsToSearchConsole();
  const indexnow = await pingIndexNow([...SITE_SITEMAPS]).then(() => 'sent', () => 'failed');
  return reply({ok: true, state: 'ran', google, indexnow});
}
