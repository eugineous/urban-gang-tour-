import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ admin: false, perm: true, rows: [] as any[], organizer: null as any, queryFailure: false, downloadAllowed:false }));
vi.mock('../lib/server/session', () => ({ verifyAdminSession: async () => mocks.admin, hasPerm: () => mocks.perm }));
vi.mock('../lib/server/organizer-session', () => ({ currentApprovedOrganizer: async () => ({ organizer: mocks.organizer }) }));
vi.mock('../lib/server/db', () => ({ hasDb: () => true, db:()=>null,qSchema:async()=>{}, q: async (sql:string) => { if (mocks.queryFailure) throw new Error('unavailable'); return sql.includes('gallery_engagement_policy')?(mocks.downloadAllowed?[{id:5,url:'/media/gallery/'+ 'a'.repeat(64)+'/image.png',downloadable:true,albumSlug:'school-lari',downloadTitle:'School event',creatorCredit:'Photographer',copyrightHolder:'Rights Holder'}]:[]):mocks.rows; } }));
vi.mock('../lib/server/microcache', () => ({ cached: (_key: string, _ttl: number, fn: () => unknown) => fn() }));
vi.mock('../lib/server/ratelimit', () => ({ rateLimit: () => true, clientIp: () => 'local' }));
vi.mock('../lib/server/media', async original => ({ ...await original<any>(), mediaGet: async () => ({ value: new Uint8Array([1, 2, 3]).buffer, metadata: { contentType: 'image/png', size: 3 } }) }));
import { GET, HEAD } from '../app/media/[...path]/route';
const hash = 'a'.repeat(64);
const request = (scope: string, headers: Record<string, string> = {}) => {
  const path = `${scope}/${hash}/image.png`;
  return [new Request('https://urbangangtour.co.ke/media/' + path, { headers }), { params: Promise.resolve({ path: path.split('/') }) }] as const;
};
beforeEach(() => { mocks.admin = false; mocks.perm = true; mocks.rows = []; mocks.organizer = null; mocks.queryFailure = false; mocks.downloadAllowed=false; });
it.each(['admin-events','admin-products','admin-campaigns'])('keeps unpublished %s assets private for GET and HEAD',async scope=>{
 expect((await GET(...request(scope))).status).toBe(404);expect((await HEAD(...request(scope))).status).toBe(404);
 mocks.admin=true;const response=await GET(...request(scope));expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toContain('private');
});
it('serves bounded byte ranges and rejects malformed or unsatisfiable ranges',async()=>{
 const response=await GET(...request('promo-hero',{range:'bytes=1-2'}));expect(response.status).toBe(206);expect(response.headers.get('content-range')).toBe('bytes 1-2/3');expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([2,3]);
 expect((await GET(...request('promo-hero',{range:'bytes=3-'}))).status).toBe(416);
 expect((await GET(...request('promo-hero',{range:'bytes=0-1,2-2'}))).status).toBe(416);
});
it('fails closed for anonymous images when publication cannot be verified', async () => {
  mocks.rows = [{}]; mocks.queryFailure = true;
  expect((await GET(...request('gallery'))).status).toBe(404);
  expect((await GET(...request('organizer-events/owner'))).status).toBe(404);
});
it('keeps private documents behind the existing documents permission', async () => {
  expect((await GET(...request('documents'))).status).toBe(401);
  mocks.admin = true; mocks.perm = false;
  expect((await GET(...request('documents'))).status).toBe(401);
  mocks.perm = true;
  const response = await GET(...request('documents'));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});
it('allows published gallery photos and authenticated preparation, never anonymous drafts', async () => {
  expect((await GET(...request('gallery'))).status).toBe(404);
  mocks.admin = true; expect((await GET(...request('gallery'))).status).toBe(200);
  mocks.admin = false; mocks.rows = [{}];
  const response = await GET(...request('gallery'));
  expect(await response.arrayBuffer()).toEqual(new Uint8Array([1, 2, 3]).buffer);
  expect(response.headers.get('content-type')).toBe('image/png');
});
it('checks draft event image ownership without changing published event images', async () => {
  mocks.organizer = { id: 'someone-else' };
  expect((await GET(...request('organizer-events/owner'))).status).toBe(404);
  mocks.organizer = { id: 'owner' };
  expect((await GET(...request('organizer-events/owner'))).status).toBe(200);
  mocks.organizer = null; mocks.rows = [{}];
  expect((await GET(...request('organizer-events/owner'))).status).toBe(200);
});
it('supports HEAD and conditional requests without disclosing private files', async () => {
  const response = await HEAD(...request('promo-hero'));
  expect(response.status).toBe(200); expect(await response.text()).toBe('');
  expect((await GET(...request('promo-hero', { 'if-none-match': '"' + hash + '"' }))).status).toBe(304);
  expect((await GET(...request('documents', { 'if-none-match': '"' + hash + '"' }))).status).toBe(401);
});
it('keeps story/website draft uploads private, even for conditional requests',async()=>{
 expect((await GET(...request('admin-stories'))).status).toBe(404);
 expect((await HEAD(...request('admin-stories',{'if-none-match':'"'+hash+'"'}))).status).toBe(404);
 mocks.admin=true; mocks.perm=false;
 expect((await GET(...request('admin-stories'))).status).toBe(404);
 mocks.perm=true;
 expect((await GET(...request('admin-stories'))).headers.get('cache-control')).toBe('private, no-store');
 mocks.admin=false;mocks.rows=[{}];
 expect((await GET(...request('admin-stories'))).status).toBe(200);
 mocks.queryFailure=true;
 expect((await GET(...request('admin-stories'))).status).toBe(404);
});

it('rechecks withdrawn gallery assets before GET, HEAD, ETag and video ranges', async () => {
  mocks.rows = [{}];
  const published = await GET(...request('gallery'));
  expect(published.headers.get('cache-control')).toBe('private, no-store');
  const conditional = {'if-none-match': published.headers.get('etag')!};
  const range = {range:'bytes=0-1'};
  expect((await GET(...request('gallery',range))).status).toBe(206);
  expect((await GET(...request('gallery',conditional))).status).toBe(304);
  mocks.rows = [];
  for (const read of [GET, HEAD]) {
    for (const headers of [{}, conditional, range]) {
      const result = await read(...request('gallery',headers));
      expect(result.status).toBe(404);
      expect(result.headers.get('cache-control')).toBe('private, no-store');
      expect(result.headers.has('etag')).toBe(false);
    }
  }
  mocks.queryFailure = true;
  expect((await GET(...request('gallery'))).status).toBe(404);
  mocks.admin = true;
  mocks.perm = false;
  expect((await GET(...request('gallery'))).status).toBe(404);
  mocks.perm = true;
  expect((await HEAD(...request('gallery'))).status).toBe(200);
});

it('requires separate public attachment rights, preserves staff downloads and public inline previews',async()=>{
 mocks.rows=[{}];
 const [req,context]=request('gallery');
 const attachment=()=>new Request(req.url+'?download=1');
 expect((await GET(req,context)).status).toBe(200);
 expect((await GET(attachment(),context)).status).toBe(404);
 mocks.downloadAllowed=true;
 const allowed=await GET(attachment(),context);expect(allowed.status).toBe(422);expect(allowed.headers.get('Content-Disposition')).toBeNull();
 mocks.downloadAllowed=false;mocks.admin=true;
 expect((await GET(attachment(),context)).status).toBe(200);
 mocks.admin=false;mocks.queryFailure=true;
 expect((await GET(attachment(),context)).status).toBe(503);
});
