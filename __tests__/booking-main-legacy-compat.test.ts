import {expect,it,vi,beforeEach} from 'vitest';
const state=vi.hoisted(()=>({read:vi.fn(),schema:vi.fn(),notify:vi.fn(),configured:true}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:state.read}));
vi.mock('@/lib/server/session',()=>({sessionSecretConfigured:()=>state.configured,signToken:()=> 'synthetic-status-token'}));
vi.mock('@/lib/server/bookings-schema',()=>({ensureBookingsSchema:state.schema}));
vi.mock('@/lib/server/notify',()=>({notifyNewBooking:state.notify}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'fixture-ip'}));
vi.mock('next/server',async original=>({...await original<typeof import('next/server')>(),after:(fn:()=>unknown)=>{void fn()}}));
import {POST} from '@/app/api/bookings/route';
const origin='https://urbangangtour.co.ke';
const legacy={name:'Synthetic MC',email:'HOST@example.invalid',org:'Fixture Institution',type:'Host Booking',message:'Synthetic request only',requestId:'abcd1234abcd1234',eventBrief:'Hosting',venue:' Sample Hall ',county:'muranga',budget:'50k-150k'};
const id='B-ABCD1234ABCD1234';
const req=(body:unknown,privateReceipt=false)=>new Request(origin+'/api/bookings',{method:'POST',headers:{origin,'Content-Type':'application/json',...(privateReceipt?{'X-Booking-Receipt':'private'}:{})},body:JSON.stringify(body)});
beforeEach(()=>{vi.clearAllMocks();state.configured=true;state.read.mockReset().mockResolvedValue([{id}])});
it('keeps real retained legacy host/DJ types, exact county, budget and venue columns, composed brief and token receipt',async()=>{
 const brief="Hosting\nVenue: Sample Hall\nCounty: Murang'a\nBudget: KES 50,000 - 150,000";
 const first=await POST(req(legacy));
 expect(await first.json()).toMatchObject({ok:true,id,statusToken:'synthetic-status-token'});
 expect(first.headers.get('set-cookie')).toBeNull();
 expect(state.read.mock.calls[0][0]).toContain('venue, county, budget_range, source');
 expect(state.read.mock.calls[0][1]).toEqual([id,'Synthetic MC','Fixture Institution','host@example.invalid','','Host Booking','Synthetic request only',null,null,brief,'Sample Hall','muranga','50k-150k']);
 expect(state.notify).toHaveBeenCalledWith(expect.objectContaining({message:'Synthetic request only\n\nEvent brief: '+brief}));
 expect((await POST(req({...legacy,type:'DJ Booking',requestId:'eeee1234abcd1234'}))).status).toBe(200);
});
it('uses exact retained duplicate comparison and never notifies twice',async()=>{
 state.read.mockReset().mockResolvedValueOnce([{id}]).mockResolvedValueOnce([]).mockResolvedValueOnce([{id}]);
 await POST(req(legacy));const retry=await POST(req(legacy));
 expect(await retry.json()).toMatchObject({ok:true,id,duplicate:true,statusToken:'synthetic-status-token'});
 expect(state.read.mock.calls[2][0]).toContain('preferred_date IS NOT DISTINCT FROM $8::date AND expected_attendance IS NOT DISTINCT FROM $9::integer AND event_brief=$10');
 expect(state.read.mock.calls[2][1][9]).toContain("County: Murang'a");
 expect(state.notify).toHaveBeenCalledTimes(1);
});
it('legacy invalid county/budget/venue, unsupported type and explicit denied consent never reach persistence',async()=>{
 for(const [override,error] of [[{county:'Murang\'a'},'invalid_county'],[{county:'Nairobi'},'invalid_county'],[{county:null},'invalid_county'],[{budget:'50k'},'invalid_budget'],[{venue:'a\u0001b'},'invalid_venue'],[{type:'Unknown'},'invalid_type'],[{privacyAccepted:false},'privacy_confirmation_required']] as const){
  const res=await POST(req({...legacy,...override}));expect(res.status).toBe(400);expect((await res.json()).error).toBe(error);
 }
 expect(state.read).not.toHaveBeenCalled();expect(state.notify).not.toHaveBeenCalled();
});
it('private v2 remains strict about supported request fields, consent, adult confirmation and UUID',async()=>{
 const v2={name:'Test Teacher',email:'teacher@example.invalid',org:'Fixture',type:'School Booking',message:'Synthetic teacher enquiry',requestId:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',schoolContactConfirmed:true};
 for(const [body,error] of [[v2,'privacy_confirmation_required'],[{...v2,privacyAccepted:true,schoolContactConfirmed:false},'school_contact_confirmation_required'],[{...v2,privacyAccepted:true,requestId:'abcd1234abcd1234'},'invalid_request_id'],[{...v2,privacyAccepted:true,county:'nairobi'},'unexpected_field:county']] as const){
  const res=await POST(req(body,true));expect(res.status).toBe(400);expect((await res.json()).error).toBe(error);
 }
 expect(state.read).not.toHaveBeenCalled();expect(state.notify).not.toHaveBeenCalled();
});
it('different normalized details, failed persistence and invalid input never create another notification',async()=>{
 state.read.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([]);
 const conflict=await POST(req({...legacy,venue:'Changed hall'}));
 expect(conflict.status).toBe(409);expect((await conflict.json()).error).toBe('request_details_changed');
 state.read.mockRejectedValueOnce(Error('synthetic provider unavailable'));
 const unavailable=await POST(req(legacy));
 expect(unavailable.status).toBe(503);expect((await unavailable.json()).error).toBe('booking_unavailable');
 expect(state.notify).not.toHaveBeenCalled();
});
