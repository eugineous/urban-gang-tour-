import { NextResponse } from 'next/server';
import { cronSecretMatches } from '@/lib/server/cron-auth';
import { contentAutomationEnabled, dispatchDueArticleAnnouncements } from '@/lib/server/content-automation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sameSecret(given: string, expected: string): boolean {
  return cronSecretMatches(given, expected);
}

// Internal-only endpoint called by the Worker scheduled handler. It is not a
// public publishing API and stays inert until a Cloudflare secret is present.
// It never sends a web push: a scheduler is not a host, and a public alert
// (breaking or event drop) needs one-tap host approval via lib/server/push.ts.
export async function POST(req: Request) {
  const secret = process.env.UGT_CRON_SECRET || '';
  if (!secret) return NextResponse.json({ error: 'automation_not_configured' }, { status: 503 });
  if (!sameSecret(req.headers.get('x-ugt-cron') || '', secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  // Credentials for the scheduler are not permission to publish. Keep the
  // endpoint inert until the owner enables the separate automation switch.
  if (!contentAutomationEnabled()) {
    return NextResponse.json({ error: 'automation_disabled' }, { status: 503 });
  }
  try {
    const outcome = await dispatchDueArticleAnnouncements();
    return NextResponse.json({ ok: true, ...outcome });
  } catch (error: any) {
    return NextResponse.json({ error: String(error?.message || error).slice(0, 200) }, { status: 500 });
  }
}
