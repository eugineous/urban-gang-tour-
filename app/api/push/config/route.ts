import { NextResponse } from 'next/server';
import { hasDb } from '@/lib/server/db';
import { vapidPublicKey } from '@/lib/server/push';
import { rateLimit, clientIp, PUBLIC_READ_NETWORK_LIMIT } from '@/lib/server/ratelimit';

export const dynamic = 'force-dynamic';

// Public role (anon), read-only. Contract:
//   GET /api/push/config -> 200 { enabled: true, publicKey } | { enabled: false }
// publicKey is the VAPID applicationServerKey (public half only). Push is
// disabled unless both VAPID secrets are valid and a database is configured,
// and the opt-in card stays hidden when disabled.
export async function GET(req: Request) {
  if (!rateLimit('pushcfg:' + clientIp(req), 30, 60_000, req, PUBLIC_READ_NETWORK_LIMIT)) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  const publicKey = hasDb() ? vapidPublicKey() : null;
  return NextResponse.json(publicKey ? { enabled: true, publicKey } : { enabled: false }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
