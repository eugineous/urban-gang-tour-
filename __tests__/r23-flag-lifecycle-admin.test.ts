import {beforeAll,beforeEach,expect,it,vi} from 'vitest';
const s=vi.hoisted(()=>({authed:true,content:true,owner:true,allow:true,clear:vi.fn()}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>s.authed,hasPerm:()=>s.content,isSuperAdmin:()=>s.owner,adminActor:()=> 'fixture-owner'}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>s.allow,clientIp:()=> 'fixture'}));
vi.mock('@/lib/server/urban-news-store',()=>({clearUrbanNewsBreaking:s.clear}));
const api=()=>import('@/app/api/admin/urban-news/route');
const req=(body:unknown,origin='https://urbangangtour.co.ke')=>new Request('https://urbangangtour.co.ke/api/admin/urban-news',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
// The route pulls in the whole newsroom graph; load it once outside the per-test timeout.
beforeAll(async()=>{await api()},60_000);
beforeEach(()=>{vi.clearAllMocks();s.authed=s.content=s.owner=s.allow=true;s.clear.mockResolvedValue({cleared:true})});

it('lets the owner clear the breaking banner, attributed to the server-side session actor',async()=>{
 const r=await(await api()).POST(req({action:'breaking.clear'}));
 expect(r.status).toBe(200);
 expect(await r.json()).toEqual({ok:true,cleared:true});
 expect(r.headers.get('cache-control')).toContain('no-store');
 expect(s.clear).toHaveBeenCalledWith('fixture-owner');
});

it('refuses crew, anonymous, cross-origin, rate-limited and padded requests before clearing',async()=>{
 const a=await api();
 s.owner=false;expect((await a.POST(req({action:'breaking.clear'}))).status).toBe(403);s.owner=true;
 s.authed=false;expect((await a.POST(req({action:'breaking.clear'}))).status).toBe(401);s.authed=true;
 s.content=false;expect((await a.POST(req({action:'breaking.clear'}))).status).toBe(403);s.content=true;
 expect((await a.POST(req({action:'breaking.clear'},'https://attacker.example'))).status).toBe(403);
 s.allow=false;expect((await a.POST(req({action:'breaking.clear'}))).status).toBe(429);s.allow=true;
 expect((await a.POST(req({action:'breaking.clear',actor:'someone-else'}))).status).toBe(400);
 expect((await a.POST(req({action:'breaking.set',headline:'x',url:'/news/x'}))).status).toBe(400);
 expect(s.clear).not.toHaveBeenCalled();
});

it('maps a storage failure to the private newsroom error',async()=>{
 s.clear.mockRejectedValueOnce(Error('postgres://private'));
 const r=await(await api()).POST(req({action:'breaking.clear'}));
 expect(r.status).toBe(503);expect(await r.json()).toEqual({error:'newsroom_unavailable'});
});
