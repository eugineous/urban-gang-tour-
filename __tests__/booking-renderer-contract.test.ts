import {expect,it,vi,beforeEach} from 'vitest';
import {readFileSync} from 'node:fs';
const state=vi.hoisted(()=>({configured:true,read:vi.fn(),schema:vi.fn(),notify:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:state.read}));
vi.mock('@/lib/server/session',()=>({sessionSecretConfigured:()=>state.configured,signToken:()=> 'synthetic-fixture-token'}));
vi.mock('@/lib/server/bookings-schema',()=>({ensureBookingsSchema:state.schema}));
vi.mock('@/lib/server/notify',()=>({notifyNewBooking:state.notify}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'fixture-ip'}));
vi.mock('next/server',async original=>({...await original<typeof import('next/server')>(),after:(fn:()=>unknown)=>{void fn()}}));
import {GET as capability} from '@/app/api/bookings/capabilities/route';
import {POST} from '@/app/api/bookings/route';
import {supportsPrivateBookingReceipt,confirmedPrivateBookingReceipt} from '@/lib/shared/booking-contract';
const origin='https://urbangangtour.co.ke';
const requestId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const id='B-AAAAAAAABBBB4CCC8DDDEEEEEEEEEEEE';
const body={name:'Test Teacher',email:'teacher@example.invalid',org:'Fixture School',type:'School Booking',message:'Synthetic booking only',schoolContactConfirmed:true,privacyAccepted:true,requestId};
const request=(data=body)=> new Request(origin+'/api/bookings',{method:'POST',headers:{origin,'X-Booking-Receipt':'private','Content-Type':'application/json'},body:JSON.stringify(data)});
beforeEach(()=>{vi.clearAllMocks();state.configured=true;state.read.mockResolvedValue([{id}])});
it('capability read performs no booking, notification or schema work, and fails closed when private signer is absent',async()=>{
 const res=capability();
 expect(res.status).toBe(200);expect(supportsPrivateBookingReceipt(res.status,await res.json())).toBe(true);
 expect(res.headers.get('Cache-Control')).toContain('no-store');
 state.configured=false;
 const unavailable=capability();
 expect(unavailable.status).toBe(503);expect(supportsPrivateBookingReceipt(unavailable.status,await unavailable.json())).toBe(false);
 expect(supportsPrivateBookingReceipt(404,{})).toBe(false);expect(supportsPrivateBookingReceipt(200,{ok:true,privateStatus:true})).toBe(false);
 expect(state.read).not.toHaveBeenCalled();expect(state.schema).not.toHaveBeenCalled();expect(state.notify).not.toHaveBeenCalled();
});
it('private requests cannot write without a configured receipt signer or a genuine UUID identity',async()=>{
 state.configured=false;
 expect((await POST(request())).status).toBe(503);
 state.configured=true;
 expect((await POST(request({...body,requestId:'invalid'}))).status).toBe(400);
 expect(state.read).not.toHaveBeenCalled();expect(state.schema).not.toHaveBeenCalled();expect(state.notify).not.toHaveBeenCalled();
});
it('private request uses exact UUID and signed cookie only, with duplicate acknowledgement',async()=>{
 state.read.mockReset().mockResolvedValueOnce([{id}]).mockResolvedValueOnce([]).mockResolvedValueOnce([{id}]);
 for(const duplicate of [false,true]){
  const res=await POST(request());
  const data=await res.json();
  expect(data).toMatchObject({ok:true,id,privateStatus:true,...(duplicate?{duplicate:true}:{})});
  expect(data).not.toHaveProperty('statusToken');
  expect(confirmedPrivateBookingReceipt(data)).toBe(true);
  const cookie=res.headers.get('set-cookie')||'';
  for(const part of ['tour_booking_'+id+'=','HttpOnly','Secure','SameSite=strict','Path=/book/status','Max-Age=1800'])expect(cookie).toContain(part);
 }
 expect(state.notify).toHaveBeenCalledTimes(1);
 expect(state.read.mock.calls[0][1][0]).toBe(id);
 expect(confirmedPrivateBookingReceipt({ok:true,id,statusToken:'legacy-fixture-token'})).toBe(false);
});
it('new client checks capability before sharing form contents and never builds a bearer-token URL',()=>{
 const source=readFileSync('app/_components/BookingForm.tsx','utf8');
 const preflight=source.indexOf("fetchWithTimeout('/api/bookings/capabilities'");
 const createAttempt=source.indexOf('await prepareBookingAttempt');
 const submit=source.indexOf("fetchWithTimeout('/api/bookings'");
 expect(preflight).toBeGreaterThan(0);expect(preflight).toBeLessThan(createAttempt);expect(createAttempt).toBeLessThan(submit);
 expect(source).not.toContain('d.statusToken');expect(source).not.toContain('/book/status?token=');
 expect(source).toContain('/book/status?ref=');
});
