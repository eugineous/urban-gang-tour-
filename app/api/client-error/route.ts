import { NextRequest, NextResponse } from 'next/server';
import { insertClientError, redactClientError } from '@/lib/server/client-errors';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { sameOrigin } from '@/lib/server/origin';
import { readTextBounded } from '@/lib/server/json-body';

// Client-side error beacon. Browsers (especially iOS Safari, where we can't
// attach a debugger to a visitor's phone) POST their runtime errors here so
// they show up in the Worker logs, AND (best-effort) into the client_errors
// table so an admin can see them in the Control Room without digging through
// logs - see lib/server/client-errors.ts and the isSuperAdmin-gated
// 'clientErrors' view in app/api/admin/ops/route.ts.
// Private ticket/order/receipt paths and TKT-/ORD- references are redacted
// before anything is logged or stored. Per device with an IP backstop, so a
// third party cannot flood the table and push out real reports.
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  // Pages served with Referrer-Policy: no-referrer (/tickets, /receipt, /my-tickets,
  // /verify, /search) send `Origin: null` on beacons; accept those, reject a real foreign Origin.
  if (req.headers.get('origin') !== 'null' && !sameOrigin(req)) return new NextResponse(null, { status: 403 });
  if (!rateLimit('client-error:' + clientIp(req), 20, 60_000, req)) return new NextResponse(null, { status: 429 });
  const raw = await readTextBounded(req, 4096);
  if (!raw.ok) return new NextResponse(null, { status: raw.status });
  try {
    const b = JSON.parse(raw.value);
    const errRow = redactClientError({
      msg: String(b.msg || '').slice(0, 500),
      src: String(b.src || '').slice(0, 200),
      line: Number(b.line) || 0,
      page: String(b.page || '').slice(0, 200),
      ua: String(b.ua || '').slice(0, 200),
    });
    console.error('[client-error]', JSON.stringify(errRow));
    // Best-effort persistence — never let a DB hiccup fail the beacon (the
    // console.error above already covers the "at least see it somewhere"
    // requirement even if DATABASE_URL is unset or the insert fails).
    insertClientError(errRow).catch((e) => console.error('[client-error] store failed:', e?.message));
  } catch {
    // malformed beacon — ignore
  }
  return new NextResponse(null, { status: 204 });
}
