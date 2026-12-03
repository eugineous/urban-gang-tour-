import {describe,expect,it,vi} from 'vitest';
import {AUTOPILOT_ACTOR,AUTOPILOT_BANNERS_PER_DAY,AUTOPILOT_MIN_GAP_MINUTES,autopilotEnabled,quietHours,runBreakingAutopilot,type AutopilotDeps} from '@/lib/server/news-engine/autopilot';
import {validApproverId,type BreakingProposal} from '@/lib/server/news-engine/breaking';
import {AUTOPILOT_PUSH_APPROVER,isPushApprover} from '@/lib/server/push';

// 3 Dec 2026 12:00 Nairobi (09:00 UTC): outside quiet hours.
const NOON=Date.UTC(2026,11,3,9,0,0);
const proposal=(n:number,extra:Partial<BreakingProposal>={}):BreakingProposal=>({id:`00000000-0000-4000-8000-00000000000${n}`,candidateId:`10000000-0000-4000-8000-00000000000${n}`,headline:'Story '+n,edition:'kenya',score:0.9,signals:{},status:'proposed',
 priority:false,expiresAt:new Date(NOON+3600_000).toISOString(),createdAt:new Date(NOON).toISOString(),decidedBy:null,decidedHost:null,decidedAt:null,story:{live:true,slug:'story-'+n,href:'/news/story-'+n},...extra});
const approved=(p:BreakingProposal)=>({ok:true as const,proposalId:p.id,flag:{id:'breaking-x',headline:p.headline,url:'/news/'+p.story.slug,expiresAt:new Date(NOON+4*3600_000).toISOString()},story:{id:p.candidateId,slug:p.story.slug!,title:p.headline,edition:p.edition}});
function deps(open:BreakingProposal[],extra:Partial<AutopilotDeps>={}){
 const approve=vi.fn(async(id:string)=>approved(open.find(p=>p.id===id)!));
 const send=vi.fn(async()=>({ok:true as const,topic:'ke' as const,delivered:3,removed:0,failed:0,done:true}));
 return {approve,send,all:{enabled:()=>true,proposals:async()=>open,usage:async()=>new Map(),approve:approve as never,send:send as never,pushConfigured:()=>true,now:()=>NOON,...extra} satisfies AutopilotDeps};
}

describe('breaking autopilot (owner decision, 3 Dec 2026: the site runs autonomously)',()=>{
 it('approves a live proposal as the autopilot and sends the alert under its own name',async()=>{
  const d=deps([proposal(1)]);
  const result=await runBreakingAutopilot(d.all);
  expect(result).toMatchObject({enabled:true,approved:1,pushed:1});
  expect(d.approve).toHaveBeenCalledWith(proposal(1).id,AUTOPILOT_ACTOR,null,NOON);
  expect(d.send).toHaveBeenCalledWith(expect.objectContaining({slug:'story-1',edition:'kenya',approvedBy:AUTOPILOT_PUSH_APPROVER}));
 });
 it('never approves a proposal whose story is not live',async()=>{
  const d=deps([proposal(1,{story:{live:false,slug:null,href:null}})]);
  expect(await runBreakingAutopilot(d.all)).toMatchObject({approved:0,skipped:{story_not_live:1}});
  expect(d.approve).not.toHaveBeenCalled();
 });
 it('keeps banners 90 minutes apart and at most three per edition per day',async()=>{
  const d=deps([proposal(1),proposal(2),proposal(3,{edition:'global'})]);
  const result=await runBreakingAutopilot(d.all);
  // Second Kenya proposal waits for the 90-minute gap; the Global one is a different edition.
  expect(result).toMatchObject({approved:2,skipped:{spacing:1}});
  const capped=deps([proposal(1)],{usage:async()=>new Map([['kenya',{today:AUTOPILOT_BANNERS_PER_DAY,lastAt:NOON-5*3600_000}]])});
  expect(await runBreakingAutopilot(capped.all)).toMatchObject({approved:0,skipped:{daily_cap:1}});
  const recent=deps([proposal(1)],{usage:async()=>new Map([['kenya',{today:1,lastAt:NOON-(AUTOPILOT_MIN_GAP_MINUTES-1)*60_000}]])});
  expect(await runBreakingAutopilot(recent.all)).toMatchObject({approved:0,skipped:{spacing:1}});
 });
 it('raises the banner but sends no alert during quiet hours or without push keys',async()=>{
  const night=Date.UTC(2026,11,3,20,30,0); // 23:30 Nairobi
  expect(quietHours(night)).toBe(true);
  expect(quietHours(NOON)).toBe(false);
  expect(quietHours(Date.UTC(2026,11,3,4,0,0))).toBe(false); // 07:00 Nairobi
  const quiet=deps([proposal(1)],{now:()=>night});
  expect(await runBreakingAutopilot(quiet.all)).toMatchObject({approved:1,pushed:0,skipped:{quiet_hours:1}});
  expect(quiet.send).not.toHaveBeenCalled();
  const noKeys=deps([proposal(1)],{pushConfigured:()=>false});
  expect(await runBreakingAutopilot(noKeys.all)).toMatchObject({approved:1,pushed:0,skipped:{push_not_configured:1}});
 });
 it('reports a refused approval or push without throwing',async()=>{
  const refused=deps([proposal(1)],{approve:(async()=>({ok:false,code:'banner_in_use'})) as never});
  expect(await runBreakingAutopilot(refused.all)).toMatchObject({approved:0,skipped:{banner_in_use:1}});
  const capped=deps([proposal(1)],{send:(async()=>({ok:false,reason:'daily_cap'})) as never});
  expect(await runBreakingAutopilot(capped.all)).toMatchObject({approved:1,pushed:0,skipped:{push_daily_cap:1}});
  const broken=deps([proposal(1)],{send:(async()=>{throw Error('network')}) as never});
  expect(await runBreakingAutopilot(broken.all)).toMatchObject({approved:1,pushed:0,skipped:{push_failed:1}});
 });
 it('does nothing when the owner switches it off',async()=>{
  expect(autopilotEnabled({})).toBe(true);
  for(const off of ['off','false','0','no','OFF'])expect(autopilotEnabled({URBAN_NEWS_AUTOPILOT:off})).toBe(false);
  const d=deps([proposal(1)],{enabled:()=>false});
  expect(await runBreakingAutopilot(d.all)).toEqual({enabled:false,approved:0,pushed:0,skipped:{}});
  expect(d.approve).not.toHaveBeenCalled();
 });
 it('is a recognised approver without ever impersonating a host',()=>{
  expect(validApproverId(AUTOPILOT_ACTOR)).toBe(true);
  expect(isPushApprover(AUTOPILOT_PUSH_APPROVER)).toBe(true);
  for(const bad of ['system','news-engine','Newsroom','cron'])expect(isPushApprover(bad)).toBe(false);
 });
});
