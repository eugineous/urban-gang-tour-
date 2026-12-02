import { NextResponse, after } from 'next/server';
import { hasDb } from '@/lib/server/db';
import { signToken, sessionCookie, sessionSecretConfigured } from '@/lib/server/session';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { requireOrigin } from '@/lib/server/origin';
import { getAdminAccount, type AdminAccount } from '@/lib/server/admin-accounts';
import { notifyAdminLogin, notifyFailedAdminLogin } from '@/lib/server/notify';
import { readJsonObject } from '@/lib/server/json-body';
import { registerAdminSession } from '@/lib/server/admin-sessions';
import { authoritativeGoogleIdentity } from '@/lib/server/google-identity';

// Google Sign-In for the Control Room. The client posts the Google Identity
// Services ID token; Google verifies its signature and expiry through the
// tokeninfo endpoint, then we independently enforce issuer, audience and the
// verified email allowlist before creating an admin session.
// be on the allowlist: the ADMIN_GOOGLE_EMAILS env var unioned with the
// admin_google_emails table, so accounts can be added without a redeploy.
// Same admin session cookie as the access-code login.

// True when the email is in the DB-backed allowlist, and (if so) that row's
// role/perms. Env-var emails have no row and are always treated as
// super_admin (they predate the accounts system - see ADMIN_GOOGLE_EMAILS
// below - and only the owner can edit Worker secrets anyway, so this is not
// a privilege-escalation path). A configured but unavailable directory must
// fail closed: falling back could promote a scoped account to owner access.
async function dbAccount(email: string): Promise<AdminAccount | null> {
  if (!hasDb()) return null;
  return getAdminAccount(email);
}
export async function POST(req: Request) {
  if (!requireOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  if (!sessionSecretConfigured()) return NextResponse.json({ error: 'session_not_configured' }, { status: 503 });
  if (!rateLimit('admg:' + clientIp(req), 5, 60_000)) {
    return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  }
  const parsed = await readJsonObject(req);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const body = parsed.value;
  for (const key of Object.keys(body)) {
    if (key !== 'credential') {
      return NextResponse.json({ error: `unexpected_field:${key}` }, { status: 400 });
    }
  }
  const { credential } = body;
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const allow = (process.env.ADMIN_GOOGLE_EMAILS || '')
    .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!clientId) {
    return NextResponse.json({ error: 'google_not_configured' }, { status: 503 });
  }

  let info: any;
  try {
    const verification = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { cache: 'no-store', signal: AbortSignal.timeout(8000) },
    );
    if (!verification.ok) {
      return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
    }
    info = await verification.json();
  } catch {
    return NextResponse.json({ error: 'verify_unavailable' }, { status: 502 });
  }

  // Same authoritative-domain proof as buyer and organizer sign-in: a
  // non-empty subject and either a Gmail address or a Workspace token whose
  // hosted domain matches the email. email_verified alone is not enough for a
  // mailbox Google does not host (a lapsed domain or an ex-staff address).
  const email = authoritativeGoogleIdentity(info, clientId);
  if (!email || !Number.isSafeInteger(Number(info?.exp))) {
    after(() => notifyFailedAdminLogin({ method: 'google', reason: 'token_mismatch', ip: clientIp(req) }));
    return NextResponse.json({ error: 'not_authorised' }, { status: 401 });
  }
  let account: AdminAccount | null;
  try { account = await dbAccount(email); }
  catch { return NextResponse.json({ error: 'accounts_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } }); }
  if (!allow.includes(email) && !account) {
    after(() => notifyFailedAdminLogin({ method: 'google', reason: 'not_on_allowlist', ip: clientIp(req), email }));
    return NextResponse.json({ error: 'not_authorised', email }, { status: 401 });
  }

  // Env-allowlist emails (no DB row) and DB rows with role='super_admin'
  // (the default - see admin-accounts.ts) get full access, exactly as
  // before this change. Only an explicit crew_admin row scopes the session.
  const scope: 'super_admin' | 'crew_admin' = account?.role === 'crew_admin' ? 'crew_admin' : 'super_admin';
  const perms = scope === 'crew_admin' ? account!.perms : [];

  after(() => notifyAdminLogin({ email, method: 'google', scope, ip: clientIp(req) }));
  const res = NextResponse.json({ ok: true, email, scope, perms });
  const authSource = account ? 'google_db' : 'google_env';
  let sid: string;
  try { sid = await registerAdminSession(email, authSource); }
  catch { return NextResponse.json({ error: 'sessions_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } }); }
  res.headers.set('Set-Cookie', sessionCookie('ugt_admin', signToken({ role: 'admin', email, scope, perms, authSource, sid }, 1), 1));
  return res;
}
