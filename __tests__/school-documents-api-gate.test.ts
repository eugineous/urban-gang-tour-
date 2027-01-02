import {beforeEach,expect,it,vi} from 'vitest';
const f=vi.hoisted(()=>({auth:vi.fn(),actor:vi.fn(),pool:vi.fn()}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:f.auth,adminActor:f.actor}));
vi.mock('@/lib/server/db',()=>({db:f.pool}));
import {GET,POST} from '@/app/api/admin/school-documents/route';
const origin='https://urbangangtour.co.ke',path='/api/admin/school-documents';
beforeEach(()=>{vi.clearAllMocks();f.auth.mockResolvedValue(false);f.actor.mockReturnValue('admin')});
it('rejects anonymous and unidentifiable legacy sessions before any school draft pool',async()=>{
 const q=new Request(origin+path+'?action=list&eventId=fixture-a');
 expect((await GET(q)).status).toBe(401);
 f.auth.mockResolvedValue(true);expect((await GET(q)).status).toBe(401);expect(f.pool).not.toHaveBeenCalled();
});
it('source route is explicitly disabled even for a verified named administrator',async()=>{
 f.auth.mockResolvedValue(true);f.actor.mockReturnValue('fixture@example.invalid');
 const res=await GET(new Request(origin+path+'?action=list&eventId=fixture-a'));
 expect(res.status).toBe(503);expect(await res.json()).toEqual({error:'school_documents_drafts_disabled'});expect(res.headers.get('cache-control')).toContain('no-store');
 const post=await POST(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{"action":"create","input":{}}'}));
 expect(post.status).toBe(503);expect(f.pool).not.toHaveBeenCalled();
});
