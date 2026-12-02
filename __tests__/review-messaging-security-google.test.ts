import { beforeEach, afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ account: vi.fn(), fetch: vi.fn(), failed: vi.fn() }));
vi.mock('next/server', async original => ({ ...await original<typeof import('next/server')>(), after: (fn: () => unknown) => { fn(); } }));
vi.mock('@/lib/server/db', () => ({ hasDb: () => true }));
vi.mock('@/lib/server/admin-accounts', () => ({ getAdminAccount: state.account, findAdminAccount: vi.fn() }));
vi.mock('@/lib/server/admin-sessions', () => ({ registerAdminSession: async () => 'fixture-sid', adminSessionActive: async () => true, legacyAdminSessionAllowed: () => false, recoveryStamp: () => '' }));
vi.mock('@/lib/server/ratelimit', () => ({ rateLimit: () => true, clientIp: () => 'fixture' }));
vi.mock('@/lib/server/notify', () => ({ notifyAdminLogin: vi.fn(), notifyFailedAdminLogin: state.failed }));
import { POST as googleLogin } from '@/app/api/admin/google/route';
const req = () => new Request('https://urbangangtour.co.ke/api/admin/google', { method: 'POST', headers: { origin: 'https://urbangangtour.co.ke' }, body: JSON.stringify({ credential: 'x'.repeat(20) }) });
const token = (extra: Record<string, unknown>) => new Response(JSON.stringify({ aud: 'fixture-client', iss: 'https://accounts.google.com', exp: Math.floor(Date.now() / 1000) + 600, email_verified: true, sub: 'fixture-subject', ...extra }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('SESSION_SECRET', 'fixture-only-signing-key');
  vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', 'fixture-client');
  vi.stubEnv('ADMIN_GOOGLE_EMAILS', 'owner@gmail.com,owner@lapsed.example,owner@workspace.example');
  vi.stubGlobal('fetch', state.fetch);
  state.account.mockResolvedValue(null);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it('refuses an allowlisted non-Google mailbox whose token has no matching hosted domain (#45)', async () => {
  state.fetch.mockResolvedValue(token({ email: 'owner@lapsed.example' }));
  const response = await googleLogin(req());
  expect(response.status).toBe(401);
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(state.account).not.toHaveBeenCalled();
  expect(state.failed).toHaveBeenCalledWith(expect.objectContaining({ reason: 'token_mismatch' }));
});
it('refuses a token without a Google subject (#45)', async () => {
  state.fetch.mockResolvedValue(token({ email: 'owner@gmail.com', sub: '' }));
  const response = await googleLogin(req());
  expect(response.status).toBe(401);
  expect(response.headers.get('set-cookie')).toBeNull();
});
it('refuses a hosted domain that does not match the email (#45)', async () => {
  state.fetch.mockResolvedValue(token({ email: 'owner@lapsed.example', hd: 'workspace.example' }));
  expect((await googleLogin(req())).status).toBe(401);
});
it.each([{ email: 'owner@gmail.com' }, { email: 'owner@workspace.example', hd: 'workspace.example' }])('still admits an authoritative allowlisted identity %o', async extra => {
  state.fetch.mockResolvedValue(token(extra));
  const response = await googleLogin(req());
  expect(response.status).toBe(200);
  expect(response.headers.get('set-cookie')).toMatch(/ugt_admin=/);
});
