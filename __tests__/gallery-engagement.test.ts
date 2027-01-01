import {beforeEach,afterEach,expect,it,vi} from 'vitest';
const f=vi.hoisted(()=>({media:vi.fn(),album:vi.fn(),state:vi.fn(),setLike:vi.fn(),submit:vi.fn(),policy:vi.fn(),init:vi.fn(),review:vi.fn(),pending:vi.fn(),moderate:vi.fn(),owner:false,session:false,db:true,rate:true}));
vi.mock('@/lib/server/media',()=>({mediaGet:f.media}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>f.db,db:()=>null,q:async()=>[],qSchema:async()=>{}}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>f.session,isSuperAdmin:()=>f.owner,adminActor:()=>f.owner?'owner@example.test':'crew@example.test'}));
vi.mock('@/lib/server/ratelimit',()=>({clientIp:()=> 'fixture',rateLimit:()=>f.rate}));
vi.mock('@/lib/server/gallery-engagement',async original=>({...await original<typeof import('@/lib/server/gallery-engagement')>(),album:f.album,state:f.state,setLike:f.setLike,submitComment:f.submit,policy:f.policy,initEngagement:f.init,reviewPolicy:f.review,pendingComments:f.pending,moderateComment:f.moderate}));
import {validId,validComment,mintVisitor,visitorCookie} from '@/lib/server/gallery-engagement';
import {GET,POST} from '@/app/api/site-data/gallery-engagement/route';
import {GET as OWNER_GET,POST as OWNER_POST} from '@/app/api/admin/gallery-engagement/route';
const secret='test-secret-only',origin='https://urbangangtour.co.ke';
const request=(path:string,body?:unknown,cookie?:string,site=origin)=>new Request(origin+path,{...(cookie?{headers:{Cookie:cookie}}:{}),...(body===undefined?{}:{method:'POST',headers:{Origin:site,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)})});
const publicPath='/api/site-data/gallery-engagement',ownerPath='/api/admin/gallery-engagement';
const cookie=()=>mintVisitor(secret).cookie.split(';')[0];
beforeEach(()=>{vi.stubEnv('SESSION_SECRET',secret);vi.stubEnv('CONTROL_ROOM_APPROVER','owner@example.test');vi.clearAllMocks();f.owner=false;f.session=false;f.db=true;f.rate=true;f.state.mockResolvedValue({ok:true,eligible:false,downloadable:false});f.policy.mockResolvedValue(null)});
afterEach(()=>vi.unstubAllEnvs());
it('signed anonymous cookie cannot be forged and stored visitor is not raw cookie identity',()=>{
 const minted=mintVisitor(secret);expect(visitorCookie(minted.cookie,secret)).toBe(minted.visitor);expect(minted.visitor).toMatch(/^[a-f0-9]{64}$/);expect(minted.cookie).not.toContain(minted.visitor);expect(visitorCookie(minted.cookie,'wrong')).toBeNull();expect(visitorCookie('ugt_gallery_vote=abc',secret)).toBeNull();
});
it('strict identifiers and text limits reject obvious personal details',()=>{
 for(const x of ['0','-1','3/2','3e2','2147483648'])expect(validId(x)).toBeNull();expect(validId('42')).toBe(42);
 for(const x of ['@user','call 0722000000','www.example.com','<script>','hello\nthere','my school','dm me','x'.repeat(161)])expect(validComment(x)).toBeNull();expect(validComment('Great production!')).toBe('Great production!');
});
it('ineligible and unavailable reads never publish fake counts, and GET never writes',async()=>{
 expect(await (await GET(request(publicPath+'?id=5'))).json()).toEqual({ok:true,eligible:false,downloadable:false});
 f.state.mockRejectedValueOnce(Error('quota'));const failed=await GET(request(publicPath+'?id=5'));expect(failed.status).toBe(503);expect(await failed.json()).toEqual({ok:false,error:'engagement_unavailable'});
 expect(f.init).not.toHaveBeenCalled();expect(f.setLike).not.toHaveBeenCalled();
});
it('eligible GET issues an HttpOnly signed cookie, no secret or visitor ID in JSON',async()=>{
 f.state.mockResolvedValueOnce({ok:true,eligible:true,downloadable:false,likes:2,liked:false,comments:[]});
 const r=await GET(request(publicPath+'?id=5'));expect(r.status).toBe(200);expect(r.headers.get('Set-Cookie')).toMatch(/HttpOnly; Secure; SameSite=Strict/);expect(await r.json()).toEqual({ok:true,eligible:true,downloadable:false,likes:2,liked:false,comments:[]});
});
it('rejects cross-origin, missing/forged cookies, arbitrary action and unsafe comment',async()=>{
 for(const [body,c,site,status] of [[{id:5,action:'like',liked:true},cookie(),'https://evil.test',403],[{id:5,action:'like',liked:true},undefined,origin,403],[{id:5,action:'like',liked:true},'ugt_gallery_vote=invalid',origin,403],[{id:5,action:'like',liked:true,visitor:'evil'},cookie(),origin,400],[{id:5,action:'comment',body:'Phone 123',confirmNoPersonalInfo:true},cookie(),origin,400]] as const)expect((await POST(request(publicPath,body,c,site))).status).toBe(status);
 expect(f.setLike).not.toHaveBeenCalled();expect(f.submit).not.toHaveBeenCalled();
});
it('exact approved API actions only, comments acknowledged as pending not public',async()=>{
 f.setLike.mockResolvedValue({ok:true,eligible:true,likes:1,liked:true,comments:[]});f.submit.mockResolvedValue({ok:true,status:'pending'});
 const c=cookie();expect((await POST(request(publicPath,{id:'5',action:'like',liked:true},c))).status).toBe(200);expect(f.setLike).toHaveBeenCalledWith(5,visitorCookie(c,secret),true);
 const res=await POST(request(publicPath,{id:5,action:'comment',body:'Great show!',confirmNoPersonalInfo:true},c));expect(res.status).toBe(202);expect(await res.json()).toEqual({ok:true,status:'pending'});
});
it('download copy fails closed for unapproved, provider source or unsupported local file',async()=>{
 const path=publicPath+'?id=5&download=1';expect((await GET(request(path))).status).toBe(404);
 f.policy.mockResolvedValueOnce({downloadable:true,url:'https://youtube.com/watch?v=fixture'});expect((await GET(request(path))).status).toBe(404);
 f.media.mockResolvedValueOnce({value:new Uint8Array([1,2,3]).buffer,metadata:{contentType:'image/webp'}});
 f.policy.mockResolvedValueOnce({id:5,downloadable:true,url:'/media/gallery/a/b.webp',albumSlug:'school-lari',downloadTitle:'School event',creatorCredit:'Photographer',copyrightHolder:'Rights Holder'});const r=await GET(request(path));expect(r.status).toBe(422);expect(r.headers.get('Content-Disposition')).toBeNull();
});
it('owner only schema and moderation; explicit initialize consent, no GET migrations',async()=>{
 expect((await OWNER_POST(request(ownerPath,{action:'initialize',confirm:true}))).status).toBe(401);
 f.session=true;expect((await OWNER_POST(request(ownerPath,{action:'initialize',confirm:true}))).status).toBe(403);
 f.owner=true;f.pending.mockResolvedValue([]);expect((await OWNER_GET(request(ownerPath))).status).toBe(200);expect(f.init).not.toHaveBeenCalled();
 expect((await OWNER_POST(request(ownerPath,{action:'initialize',confirm:false}))).status).toBe(400);expect(f.init).not.toHaveBeenCalled();
 expect((await OWNER_POST(request(ownerPath,{action:'initialize',confirm:true}))).status).toBe(200);expect(f.init).toHaveBeenCalledTimes(1);
 expect((await OWNER_POST(request(ownerPath,{action:'moderate',id:'a'.repeat(36),decision:'approve',safeReview:true},undefined,'https://evil.test'))).status).toBe(403);expect(f.moderate).not.toHaveBeenCalled();
});

it('only exact verified album and bounded cursor produce public projection, no invented records on failure',async()=>{
 f.album.mockResolvedValueOnce({ok:true,verified:true,photos:[{id:'6',url:'/media/gallery/e/hash/photo.webp',caption:'Approved event',altText:'Approved school photo',downloadable:true}],next:'6'});
 const r=await GET(request(publicPath+'?album=school-lari&after=5'));
 expect(r.status).toBe(200);expect(await r.json()).toMatchObject({verified:true,next:'6'});expect(f.album).toHaveBeenCalledWith('school-lari',5);
 for(const x of ['?album=school-invented','?album=school-lari&after=-1','?album=school-lari&id=5','?album=school-lari&album=school-loreto','?album=school-lari&after=1&after=2']){
  const z=await GET(request(publicPath+x));expect([400,404]).toContain(z.status);
 }
 f.album.mockRejectedValueOnce(Error('quota'));const z=await GET(request(publicPath+'?album=school-lari'));expect(z.status).toBe(503);expect(await z.json()).toEqual({ok:false,error:'engagement_unavailable'});
});
