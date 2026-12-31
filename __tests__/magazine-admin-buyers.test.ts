import {beforeEach,expect,it,vi} from 'vitest';
const f=vi.hoisted(()=>({rows:[] as any[],countMode:'failed',authorized:true,permitted:true,sql:[] as string[]}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,qSchema:async()=>{},q:async(sql:string)=>{f.sql.push(sql);if(sql.startsWith('SELECT count(*)::text AS n')){if(f.countMode==='failed')throw Error('unavailable');if(f.countMode==='missing')return [];return [{n:f.countMode}]}if(sql.startsWith('SELECT')&&sql.includes('FROM magazine_issues'))return f.rows;throw Error('Unexpected fixture SQL')}}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>f.authorized,hasPerm:()=>f.permitted,isSuperAdmin:()=>true,adminActor:()=> 'fixture'}));
vi.mock('@/lib/server/origin',()=>({requireOrigin:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'fixture'}));
vi.mock('@/lib/server/microcache',()=>({invalidate:()=>{}}));
vi.mock('@/lib/server/magazine/build',()=>({buildMagazineIssue:async()=>{throw Error('Unexpected mutation')}}));
vi.mock('@/lib/server/magazine/storage',()=>({deleteMagazineObjects:async()=>{throw Error('Unexpected mutation')},magazineStorageConfigured:()=>true}));
vi.mock('@/lib/server/magazine/dispatch',()=>({dispatchMagazineRender:async()=>{throw Error('Unexpected mutation')}}));
vi.mock('@/lib/server/magazine/instagram',()=>({instagramAutopostConfigured:()=>false,postIssueCarousel:async()=>{throw Error('Unexpected mutation')}}));
vi.mock('@/lib/server/magazine/layout',()=>({slideHtml:()=>[]}));
import {GET} from '@/app/api/admin/magazine/route';
const request=()=>new Request('https://urbangangtour.co.ke/api/admin/magazine');
beforeEach(()=>{f.sql=[];f.authorized=true;f.permitted=true;f.rows=[{id:'2026-12',title:'Fixture',status:'building',price_kes:350,slides:[],created_at:'2027-01-01',updated_at:'2027-01-01',revision:1}]});
it.each([['failed',null],['missing',null],['nope',null],['9007199254740992',null],['0',0],['3',3]])('real admin GET keeps count %s as %s',async(mode,expected)=>{
 f.countMode=mode as string;const r=await GET(request());expect(r.status).toBe(200);expect(r.headers.get('Cache-Control')).toBe('private, no-store');const d=await r.json();expect(d.issues[0].buyers).toBe(expected);expect(d.buyerCountsVersion).toBe(1);expect(f.sql.every(sql=>sql.startsWith('SELECT'))).toBe(true);
});
it('rejects unauthenticated or unpermitted access without reading records',async()=>{f.authorized=false;expect((await GET(request())).status).toBe(401);f.authorized=true;f.permitted=false;expect((await GET(request())).status).toBe(403);expect(f.sql).toEqual([])});
