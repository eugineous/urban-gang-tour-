import { NextResponse } from 'next/server';
import {optionalReportingAllowedOn} from '@/lib/client/consent';
import { q, hasDb } from '@/lib/server/db';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { sameOrigin } from '@/lib/server/origin';
import { readJsonObject } from '@/lib/server/json-body';

// Lightweight first-party page-view counter (fed by consented beacon).
// sameOrigin() tolerates the missing Origin header sendBeacon can produce.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403 });
  if (!rateLimit('trk:' + clientIp(req), 60, 60_000)) return NextResponse.json({ ok: false }, { status: 429 });
  if (!hasDb()) return NextResponse.json({ ok: false });
  try {
    const parsed = await readJsonObject(req, 512);
    if (!parsed.ok) return NextResponse.json({ ok: false }, { status: parsed.status });
    const { path } = parsed.value;
    if (typeof path === 'string' && /^\/[a-zA-Z0-9-]+(?:\/[a-zA-Z0-9-]+)*\/?$|^\/$/.test(path)
        && path.length < 200 && optionalReportingAllowedOn(path)) {
      await q(
        `INSERT INTO traffic (day, path, hits) VALUES ((now() AT TIME ZONE 'Africa/Nairobi')::date, $1, 1)
         ON CONFLICT (day, path) DO UPDATE SET hits = traffic.hits + 1`,
        [path]
      );
    }
  } catch { /* never block the page on analytics */ }
  return NextResponse.json({ ok: true });
}
