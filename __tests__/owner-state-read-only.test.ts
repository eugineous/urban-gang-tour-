import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock=vi.hoisted(()=>({ hasDb:vi.fn(), db:vi.fn(), q:vi.fn(), qSchema:vi.fn(), verify:vi.fn(), superAdmin:vi.fn(), list:vi.fn(), update:vi.fn(), remove:vi.fn(), passwordRead:vi.fn(), passwordWrite:vi.fn(), gmailRead:vi.fn(), revoke:vi.fn() }));
vi.mock('@/lib/server/db',()=>({hasDb:mock.hasDb,db:mock.db,q:mock.q,qSchema:mock.qSchema}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:mock.verify,isSuperAdmin:mock.superAdmin,hashPassword:vi.fn(),adminActor:vi.fn(),signedAdminSessionId:vi.fn(),clearCookie:vi.fn()}));
vi.mock('@/lib/server/admin-password',()=>({adminPasswordHash:mock.passwordRead,setAdminPasswordHash:mock.passwordWrite}));
vi.mock('@/lib/server/gmail',()=>({gmailConnection:mock.gmailRead}));
vi.mock('@/lib/server/admin-sessions',()=>({revokePasswordSessions:mock.revoke}));
vi.mock('@/lib/server/admin-accounts',()=>({listAdminAccounts:mock.list,upsertAdminAccount:mock.update,removeAdminAccount:mock.remove,MODULE_KEYS:['events','bookings'],isModuleKey:(k:unknown)=>k==='events'||k==='bookings'}));
import { GET as security } from '@/app/api/admin/security/route';
import { GET as accounts } from '@/app/api/admin/accounts/route';
const req=new Request('https://urbangangtour.co.ke/api/admin/fixture');
const sec={password_row:false,custom_password_set:false,gmail_connected:false,gmail_email:null,gmail_updated_at:null,row_filter_active:false};
const admin={email:'fixture@example.invalid',role:'crew_admin',perms:['events'],added_at:'2027-01-01'};
beforeEach(()=>{vi.resetAllMocks();mock.verify.mockResolvedValue(true);mock.superAdmin.mockReturnValue(true);mock.hasDb.mockReturnValue(true);mock.db.mockReturnValue({});});
describe('read-only owner state',()=>{
 for(const [name,run,unauth,error] of [['security',security,403,'security_unavailable'],['accounts',accounts,401,'admin_directory_unavailable']] as const){
  it(name+' denies unauthenticated and crew without state DB reads',async()=>{
   mock.verify.mockResolvedValue(false);expect((await run(req)).status).toBe(unauth);
   mock.verify.mockResolvedValue(true);mock.superAdmin.mockReturnValue(false);expect((await run(req)).status).toBe(unauth);
   expect(mock.hasDb).not.toHaveBeenCalled();expect(mock.q).not.toHaveBeenCalled();
  });
  it(name+' fails closed with no connection or failed/malformed read',async()=>{
   mock.hasDb.mockReturnValue(false);const unavailable=await run(req);expect(unavailable.status).toBe(503);expect(await unavailable.json()).toEqual({error});expect(mock.q).not.toHaveBeenCalled();
   mock.hasDb.mockReturnValue(true);mock.q.mockRejectedValueOnce(Error('private provider diagnostic'));const failed=await run(req);expect(failed.status).toBe(503);expect(await failed.json()).toEqual({error});expect(failed.headers.get('cache-control')).toContain('no-store');
   for(const result of [null,[],[{}],[{row_filter_active:true,rows:[]}],[{row_filter_active:false,rows:null}]]){
    mock.q.mockResolvedValueOnce(result);expect((await run(req)).status).toBe(503);
   }
  });
 }
 it('Security verifies one metadata-only SELECT, true and verified absent',async()=>{
   mock.q.mockResolvedValueOnce([sec]);const absent=await security(req);expect(absent.status).toBe(200);expect(await absent.json()).toMatchObject({ok:true,customPasswordSet:false,gmail:{connected:false}});
   mock.q.mockResolvedValueOnce([{...sec,password_row:true,custom_password_set:true,gmail_connected:true,gmail_email:'fixture@example.invalid',gmail_updated_at:'fixture'}]);const connected=await security(req);expect(connected.status).toBe(200);expect(await connected.json()).toMatchObject({ok:true,customPasswordSet:true,gmail:{connected:true,email:'fixture@example.invalid'}});
   for(const row of [{...sec,row_filter_active:true},{...sec,password_row:true},{...sec,gmail_connected:true,gmail_email:''}]){
    mock.q.mockResolvedValueOnce([row]);expect((await security(req)).status).toBe(503);
   }
   expect(mock.q.mock.calls[0][0]).toMatch(/^SELECT EXISTS/);expect(mock.q.mock.calls[0][0]).not.toMatch(/SELECT password_hash|SELECT secret|CREATE|ALTER|INSERT|DELETE|UPDATE /);
   expect(mock.passwordRead).not.toHaveBeenCalled();expect(mock.gmailRead).not.toHaveBeenCalled();expect(mock.passwordWrite).not.toHaveBeenCalled();expect(mock.revoke).not.toHaveBeenCalled();
 });
 it('Accounts verifies one read-only SELECT and refuses malformed access records',async()=>{
   mock.q.mockResolvedValueOnce([{row_filter_active:false,rows:[]}]);const empty=await accounts(req);expect(empty.status).toBe(200);expect(await empty.json()).toEqual({ok:true,rows:[],moduleKeys:['events','bookings']});
   mock.q.mockResolvedValueOnce([{row_filter_active:false,rows:JSON.stringify([admin])}]);const actual=await accounts(req);expect(actual.status).toBe(200);expect(await actual.json()).toMatchObject({ok:true,rows:[admin]});
   for(const rows of [[{...admin,role:'invalid'}],[{...admin,perms:['unknown']}],[{...admin,perms:{}}],[admin,admin],[{...admin,email:'bad'}]]){
    mock.q.mockResolvedValueOnce([{row_filter_active:false,rows}]);expect((await accounts(req)).status).toBe(503);
   }
   expect(mock.q.mock.calls[0][0]).toMatch(/^SELECT pg_catalog.row_security_active/);expect(mock.q.mock.calls[0][0]).not.toMatch(/CREATE|ALTER|INSERT|DELETE|UPDATE /);
   expect(mock.list).not.toHaveBeenCalled();expect(mock.update).not.toHaveBeenCalled();expect(mock.remove).not.toHaveBeenCalled();expect(mock.qSchema).not.toHaveBeenCalled();
 });
});
