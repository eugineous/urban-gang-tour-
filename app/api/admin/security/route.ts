import { NextResponse } from 'next/server';
import { setAdminPasswordHash } from '@/lib/server/admin-password';
import { hashPassword, isSuperAdmin, verifyAdminSession } from '@/lib/server/session';
import { requireOrigin } from '@/lib/server/origin';
import { adminActor } from '@/lib/server/session';
import { hasDb, q } from '@/lib/server/db';
import { readJsonObject } from '@/lib/server/json-body';
import { signedAdminSessionId, clearCookie } from '@/lib/server/session';
import { revokePasswordSessions } from '@/lib/server/admin-sessions';

export async function GET(req: Request) {
  if (!(await verifyAdminSession(req)) || !isSuperAdmin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!hasDb()) return NextResponse.json({ error: 'security_unavailable' }, { status: 503, headers });
  try {
    // One metadata-only snapshot. Missing tables/errors/row filtering are
    // unavailable, not truthful absence. Neither credential values nor Gmail
    // secrets leave the database; do not run schema maintenance on a GET.
    const rows = await q(`SELECT EXISTS (SELECT 1 FROM admin_credentials WHERE id='primary') AS password_row, EXISTS (SELECT 1 FROM admin_credentials WHERE id='primary' AND password_hash IS NOT NULL AND length(password_hash)>0) AS custom_password_set, EXISTS (SELECT 1 FROM admin_integrations WHERE id='gmail') AS gmail_connected, (SELECT meta->>'email' FROM admin_integrations WHERE id='gmail') AS gmail_email, (SELECT updated_at::text FROM admin_integrations WHERE id='gmail') AS gmail_updated_at, (pg_catalog.row_security_active('admin_credentials'::regclass) OR pg_catalog.row_security_active('admin_integrations'::regclass)) AS row_filter_active`);
    const row = rows?.[0];
    if (!Array.isArray(rows) || rows.length !== 1 || !row ||
      row.row_filter_active !== false ||
      typeof row.password_row !== 'boolean' || typeof row.custom_password_set !== 'boolean' ||
      row.password_row !== row.custom_password_set || typeof row.gmail_connected !== 'boolean' ||
      (row.gmail_connected && (typeof row.gmail_email !== 'string' || !row.gmail_email.includes('@')))) {
      throw new Error('security_state_unverified');
    }
    const gmail = row.gmail_connected
      ? { connected: true, email: row.gmail_email, updatedAt: row.gmail_updated_at }
      : { connected: false };
    return NextResponse.json({
      ok: true,
      customPasswordSet: row.custom_password_set,
      envBackupSet: !!process.env.ADMIN_ACCESS_CODE,
      googleLoginConfigured: !!(process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID),
      gmail,
    }, { headers });
  } catch {
    return NextResponse.json({ error: 'security_unavailable' }, { status: 503, headers });
  }
}

export async function POST(req: Request) {
  if (!(await verifyAdminSession(req)) || !isSuperAdmin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (!requireOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  const parsed = await readJsonObject(req);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const body = parsed.value;
  if (Object.keys(body).some((key) => key !== 'password')) {
    return NextResponse.json({ error: 'unexpected_fields' }, { status: 400 });
  }
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 12 || password.length > 128) {
    return NextResponse.json({ error: 'password_length', hint: 'Use 12 to 128 characters.' }, { status: 400 });
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return NextResponse.json({ error: 'password_strength', hint: 'Include at least one letter and one number.' }, { status: 400 });
  }
  try {
    await setAdminPasswordHash(hashPassword(password));
    const sid = signedAdminSessionId(req);
    await revokePasswordSessions(sid);
    if (hasDb()) {
      await q(
        `INSERT INTO audit_log (actor, action, detail) VALUES ($1,'change_admin_password','{}'::jsonb)`,
        [adminActor(req)],
      );
    }
    const response = NextResponse.json({ ok: true, reauthenticate: !sid });
    if (!sid) response.headers.set('Set-Cookie', clearCookie('ugt_admin'));
    return response;
  } catch (error: any) {
    return NextResponse.json({ error: String(error?.message || error).slice(0, 120) }, { status: 500 });
  }
}

