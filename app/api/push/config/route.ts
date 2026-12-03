import { NextResponse } from 'next/server';
import { hasDb } from '@/lib/server/db';
import { pushConfigState, vapidPublicKey } from '@/lib/server/push';
import { rateLimit, clientIp, PUBLIC_READ_NETWORK_LIMIT } from '@/lib/server/ratelimit';

export const dynamic = 'force-dynamic';

// Public role (anon), read-only, rate-limited per device with a network backstop. Contract:
//   GET /api/push/config
//   -> 200 { enabled: true, publicKey, topics }
//    | 200 { enabled: false, reason: 'push_not_configured' | 'push_storage_unavailable' }
// publicKey is the VAPID applicationServerKey (public half only). Push stays
// dormant ('push_not_configured') until the owner installs both VAPID secrets,
// and needs a database too; the opt-in card stays hidden while disabled.
// topics lists the alert topics that have a host-approved sender, and the
// client offers a toggle for each one only.

/**
 * Topics with a sender today: the three Breaking News editions (a host
 * approves each alert in the Control Room). 'events' is accepted by
 * /api/push/subscribe but deliberately NOT offered until an admin action calls
 * sendEventDropPush with a host approver; add it here (and in API.md) then.
 */
const OFFERED_PUSH_TOPICS = ['ke', 'ea', 'global'] as const;

export async function GET(req: Request) {
  if (!rateLimit('pushcfg:' + clientIp(req), 30, 60_000, req, PUBLIC_READ_NETWORK_LIMIT)) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  const state = pushConfigState(hasDb());
  const publicKey = state === 'ready' ? vapidPublicKey() : null;
  return NextResponse.json(publicKey ? { enabled: true, publicKey, topics: [...OFFERED_PUSH_TOPICS] } : { enabled: false, reason: state === 'ready' ? 'push_not_configured' : state }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
