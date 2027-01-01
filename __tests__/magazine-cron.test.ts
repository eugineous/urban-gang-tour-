import {beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({issues:new Map<string,any>(),claims:0,emails:vi.fn(async()=>({sent:0,failed:0}))}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:vi.fn(async()=>[]),qSchema:vi.fn(),db:()=>null}));
vi.mock('@/lib/server/magazine/access',()=>({deliverPendingMagazineEmails:state.emails}));
vi.mock('@/lib/server/magazine/store',()=>({
 getIssue:async(id:string)=>state.issues.get(id)??null,
 claimIssueBuild:async(id:string)=>{if(state.issues.has(id))return null;state.claims++;state.issues.set(id,{id,status:'building'});return 'token-'+state.claims},
 saveBuiltIssue:async(id:string,_t:string,content:any)=>{const issue={id,status:'built',revision:2,...content};state.issues.set(id,issue);return issue},
 abandonIssueBuild:async(id:string)=>{state.issues.delete(id)},
}));
import {runMagazineCron} from '@/lib/server/magazine/cron';
import {POST} from '@/app/api/internal/cron/magazine/route';
import type {IssueSources} from '@/lib/server/magazine/build';

const sources=async():Promise<IssueSources>=>({charts:[],events:[],stories:['one','two','three'].map((slug,i)=>({slug,headline:'Story '+slug,dek:'Dek for story '+slug,body:[],section:'music',image:'',imageAlt:null,imageRights:'none',country:'KE',author:null,publishedAt:'2026-11-1'+i+'T10:00:00.000Z',urbanNews:true,reads:i}))});
const FIRST=Date.parse('2026-12-01T00:20:00+03:00');
beforeEach(()=>{state.issues.clear();state.claims=0;state.emails.mockClear()});

describe('magazine cron',()=>{
 it('retries paid order emails without building an issue by default',async()=>{
  const dispatch=vi.fn(),load=vi.fn(sources);
  expect(await runMagazineCron(FIRST,{dispatch,sources:load})).toMatchObject({due:null,build:'not_due'});
  expect(dispatch).not.toHaveBeenCalled();expect(load).not.toHaveBeenCalled();
  expect(state.emails).toHaveBeenCalledWith(10);
 });
 it('builds the previous month once on the 1st and is idempotent on every later tick',async()=>{
  const dispatch=vi.fn(async()=>'dispatched');const load=vi.fn(sources);
  const first=await runMagazineCron(FIRST,{createIssue:true,sources:load,writer:async()=>null,dispatch});
  expect(first).toMatchObject({ok:true,due:'2026-11',build:'built',render:'dispatched'});
  expect(state.issues.get('2026-11')).toMatchObject({status:'built',copySource:'template'});
  for(let tick=1;tick<=4;tick++){
   const again=await runMagazineCron(FIRST+tick*15*60_000,{createIssue:true,sources:load,writer:async()=>null,dispatch});
   expect(again).toMatchObject({due:'2026-11',build:'issue_exists'});
  }
  expect(state.claims).toBe(1);expect(dispatch).toHaveBeenCalledOnce();expect(load).toHaveBeenCalledOnce();
  expect(state.emails).toHaveBeenCalledTimes(5);
 });
 it('does nothing but email recovery on other days',async()=>{
  const load=vi.fn(sources);
  expect(await runMagazineCron(Date.parse('2026-12-02T09:00:00+03:00'),{createIssue:true,sources:load})).toMatchObject({due:null,build:'not_due'});
  // 23:59 on 30 November in Nairobi is still not the 1st (UTC is 20:59).
  expect(await runMagazineCron(Date.parse('2026-11-30T23:59:00+03:00'),{createIssue:true,sources:load})).toMatchObject({due:null});
  expect(load).not.toHaveBeenCalled();expect(state.claims).toBe(0);
 });
 it('refuses a thin month instead of publishing an empty issue',async()=>{
  const thin=async():Promise<IssueSources>=>({...(await sources()),stories:(await sources()).stories.slice(0,2)});
  expect(await runMagazineCron(FIRST,{createIssue:true,sources:thin,writer:async()=>null})).toMatchObject({build:'insufficient_stories'});
  expect(state.issues.size).toBe(0);
 });
 it('lets only one of two overlapping builders claim the month',async()=>{
  const slow=async()=>{await new Promise(r=>setTimeout(r,5));return sources()};
  const [a,b]=await Promise.all([runMagazineCron(FIRST,{createIssue:true,sources:slow,writer:async()=>null,dispatch:async()=>'x'}),runMagazineCron(FIRST,{createIssue:true,sources:slow,writer:async()=>null,dispatch:async()=>'x'})]);
  expect([a.build,b.build].sort()).toEqual(['build_in_progress','built']);
  expect(state.claims).toBe(1);
 });
});

describe('POST /api/internal/cron/magazine',()=>{
 const req=(secret?:string)=>new Request('https://urbangangtour.co.ke/api/internal/cron/magazine',{method:'POST',headers:secret?{'x-ugt-cron':secret}:{}});
 it('requires the scheduler secret (constant-time compare) and never runs without it',async()=>{
  vi.stubEnv('UGT_CRON_SECRET','');expect((await POST(req('x'))).status).toBe(503);
  vi.stubEnv('UGT_CRON_SECRET','fixture-secret-not-real');
  expect((await POST(req())).status).toBe(401);expect((await POST(req('wrong'))).status).toBe(401);
  expect(state.emails).not.toHaveBeenCalled();
  const ok=await POST(req('fixture-secret-not-real'));
  expect(ok.status).toBe(200);expect(ok.headers.get('Cache-Control')).toContain('no-store');
  expect(await ok.json()).toMatchObject({ok:true});
  vi.stubEnv('UGT_MAGAZINE_ENABLED','false');
  expect(await (await POST(req('fixture-secret-not-real'))).json()).toEqual({error:'magazine_disabled'});
  vi.unstubAllEnvs();
 });
});

describe('honest scheduled magazine delivery state',()=>{
 it('does not convert an unreadable paid-delivery queue into zero successful counts',async()=>{
  state.emails.mockRejectedValueOnce(Error('private_purchase_detail'));
  const dispatch=vi.fn(),load=vi.fn(sources);
  const result=await runMagazineCron(FIRST,{dispatch,sources:load});
  expect(result).toEqual({ok:false,error:'magazine_delivery_unavailable',due:null,build:'not_due',emails:null});
  expect(dispatch).not.toHaveBeenCalled();expect(load).not.toHaveBeenCalled();expect(state.emails).toHaveBeenCalledOnce();
 });
 it('retains verified counts while making any failed delivery observable',async()=>{
  state.emails.mockResolvedValueOnce({sent:2,failed:1});
  expect(await runMagazineCron(FIRST)).toEqual({ok:false,error:'magazine_delivery_failed',due:null,build:'not_due',emails:{sent:2,failed:1}});
 });
 it('reports 503 with no-store and a safe code on delivery queue failure',async()=>{
  vi.stubEnv('UGT_CRON_SECRET','fixture-secret-not-real');vi.stubEnv('UGT_MAGAZINE_ENABLED','true');
  try{
   state.emails.mockRejectedValueOnce(Error('private_purchase_detail'));
   const request=new Request('https://urbangangtour.co.ke/api/internal/cron/magazine',{method:'POST',headers:{'x-ugt-cron':'fixture-secret-not-real'}});
   const response=await POST(request);
   expect(response.status).toBe(503);expect(response.headers.get('Cache-Control')).toContain('no-store');
   expect(await response.json()).toEqual({ok:false,error:'magazine_delivery_unavailable',due:null,build:'not_due',emails:null});
   expect(state.issues.size).toBe(0);
  }finally{vi.unstubAllEnvs()}
 });
});
