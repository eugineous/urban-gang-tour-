import {expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parsePlan} from '@/lib/shared/partnership';
import {planFromBooking,roles} from '@/lib/shared/opportunity';
import Partnerships from '@/app/partnerships/page';
import OurWork from '@/app/our-work/page';
const mock=vi.hoisted(()=>({q:vi.fn(),notify:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:mock.q}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'test-ip'}));
vi.mock('@/lib/server/notify',()=>({notifyNewBooking:mock.notify}));
vi.mock('@/lib/server/bookings-schema',()=>({ensureBookingsSchema:async()=>{}}));
vi.mock('next/server',async original=>({...await original<typeof import('next/server')>(),after:(fn:()=>unknown)=>{void fn()}}));
import {POST} from '@/app/api/bookings/route';

it('offers a valid intake path for every partner role and keeps prospects private',()=>{
 const html=renderToStaticMarkup(createElement(Partnerships));
 for(const [key] of roles)expect(html).toContain('role='+key+'#booking-enquiry');
 const work=renderToStaticMarkup(createElement(OurWork));
 for(const slug of ['school-loreto','school-gituamba','school-lari','school-koinange','tecno-uon','infinix-kicc'])expect(work).toContain('/gallery/'+slug);
 expect(work+html).not.toMatch(/Alliance (Boys|Girls)/i);
});
it('persists an agency booking once, acknowledges retries and limits the fields copied into a plan',async()=>{
 const origin='https://urbangangtour.co.ke';
 const body={privacyAccepted:true,type:'Partnership',org:'Fixture agency',name:'Test Producer',email:'office@example.org',message:'Private proposal for the event',eventBrief:'Agency production | Services — DJs and hype artists | Restricted document — https://example.org/private',requestId:'abcd1234abcd1234'};
 const request=()=>new Request(origin+'/api/bookings',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 mock.q.mockResolvedValueOnce([{id:'B-ABCD1234ABCD1234'}]).mockResolvedValueOnce([]).mockResolvedValueOnce([{id:'B-ABCD1234ABCD1234'}]);
 const first=await (await POST(request())).json();
 expect(first.ok).toBe(true);
 expect(mock.q.mock.calls[0][1][9]).toBe(body.eventBrief);
 expect(await (await POST(request())).json()).toMatchObject({duplicate:true,id:first.id});
 expect(mock.notify).toHaveBeenCalledTimes(1);
 const plan=planFromBooking({...body,id:first.id,event_brief:body.eventBrief});
 expect(parsePlan(plan.partnership)).toMatchObject({programme:'Agency production',related:first.id,milestone:'Lead identified'});
 expect(JSON.stringify(plan)).not.toContain('Private proposal');
 expect(JSON.stringify(plan)).not.toContain('example.org/private');
});
it('still requires an authorised adult before saving a school booking',async()=>{
 const origin='https://urbangangtour.co.ke';
 const result=await POST(new Request(origin+'/api/bookings',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({name:'Test Teacher',email:'teacher@example.org',org:'Test school',type:'School Booking',message:'Please send the school brief.'})}));
 expect(await result.json()).toMatchObject({error:'school_contact_confirmation_required'});
});

it('issues a short-lived private status cookie on both original and duplicate requests',async()=>{
 const origin='https://urbangangtour.co.ke';
 const id='B-AAAAAAAABBBB4CCC8DDDEEEEEEEEEEEE';
 mock.q.mockResolvedValueOnce([{id}]).mockResolvedValueOnce([]).mockResolvedValueOnce([{id}]);
 for(const duplicate of [false,true]){
  const res=await POST(new Request(origin+'/api/bookings',{method:'POST',headers:{origin,'X-Booking-Receipt':'private','Content-Type':'application/json'},body:JSON.stringify({name:'Sample Teacher',email:'teacher@example.test',org:'Sample campus',type:'School Booking',message:'School programme enquiry',schoolContactConfirmed:true,privacyAccepted:true,requestId:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'})}));
  expect(await res.json()).toEqual({id,ok:true,privateStatus:true,...(duplicate?{duplicate:true}:{})});
  const cookie=res.headers.get('set-cookie')||'';
  for(const flag of ['tour_booking_'+id+'=','HttpOnly','Secure','SameSite=strict','Max-Age=1800','Path=/book/status'])expect(cookie).toContain(flag);
  expect(res.headers.get('cache-control')).toContain('no-store');
 }
});
