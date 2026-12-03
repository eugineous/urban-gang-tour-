// Release 6: publishing or correcting an Urban News story from the Control
// Room fires IndexNow (in after()) once the story is live now. A story
// scheduled for later is pinged by the automation run that releases it.
import {beforeEach,expect,it,vi} from 'vitest';
const s=vi.hoisted(()=>({publish:vi.fn(),ping:vi.fn(),after:vi.fn()}));
vi.mock('next/server',async original=>({...await original<typeof import('next/server')>(),after:s.after}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>true,hasPerm:()=>true,isSuperAdmin:()=>true,adminActor:()=>'fixture-admin'}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=>'fixture'}));
vi.mock('@/lib/server/urban-news-store',()=>({publishUrbanNews:s.publish}));
vi.mock('@/lib/server/urban-news-automation',()=>({}));
vi.mock('@/lib/server/urban-news-secrets',()=>({}));
vi.mock('@/lib/server/indexnow',()=>({pingNewsStories:s.ping}));

const publication={id:'n-fixture',expectedRevision:3,expectedLiveRevision:null,approvedHash:'a'.repeat(64),scheduledAt:null,correctionNote:null,checks:{facts:true,rights:true,attribution:true,sensitiveNotes:''}};
const req=(body:unknown)=>new Request('https://urbangangtour.co.ke/api/admin/urban-news',{method:'POST',headers:{origin:'https://urbangangtour.co.ke','content-type':'application/json'},body:JSON.stringify(body)});
const item=(publishedAt:string|null,slug:string|null='fixture-story')=>({id:'n-fixture',revision:3,liveRevision:3,stage:'live',slug,publishedAt});
async function publish(){const {POST}=await import('@/app/api/admin/urban-news/route');return POST(req({action:'publish',publication}))}

beforeEach(()=>{vi.clearAllMocks();s.ping.mockResolvedValue(undefined);s.after.mockImplementation((task:()=>unknown)=>{void task()})});

it('pings IndexNow for a story that is live now, after the response',async()=>{
  s.publish.mockResolvedValue(item(new Date(Date.now()-1000).toISOString()));
  const response=await publish();
  expect(response.status).toBe(200);
  expect(s.after).toHaveBeenCalledTimes(1);
  expect(s.ping).toHaveBeenCalledWith(['fixture-story']);
});

it('does not ping a story scheduled for later, or one without a slug',async()=>{
  s.publish.mockResolvedValue(item(new Date(Date.now()+3600_000).toISOString()));
  expect((await publish()).status).toBe(200);
  s.publish.mockResolvedValue(item(null,null));
  expect((await publish()).status).toBe(200);
  expect(s.after).not.toHaveBeenCalled();
  expect(s.ping).not.toHaveBeenCalled();
});
