import {beforeEach,describe,expect,it,vi} from 'vitest';
const f=vi.hoisted(()=>({q:vi.fn(),getTicket:vi.fn(),after:vi.fn()}));
vi.mock('next/server',()=>({NextResponse:{json:(v:unknown,o?:ResponseInit)=>Response.json(v,o)},after:f.after}));
vi.mock('@/lib/server/session',()=>({adminActor:()=> 'fixture',signedAdminSessionId:()=> 'fixture',hasPerm:()=>true,verifyAdminSession:async()=>true}));
vi.mock('@/lib/server/origin',()=>({requireOrigin:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'fixture'}));
vi.mock('@/lib/server/db',()=>({q:f.q,hasDb:()=>true}));
vi.mock('@/lib/server/tickets',()=>({codeAuthentic:()=>true,getTicket:f.getTicket,getEventName:async()=> 'Fixture event',getEventMeta:async()=>null,ensureTicketSchema:async()=>{}}));
vi.mock('@/lib/server/notify',()=>({notifyTicketScan:async()=>{throw Error('must not notify')}}));
import {POST} from '@/app/api/tickets/verify/route';
const ticket={code:'TKT-FIXTURE',order_id:'ORD-FIXTURE',event_id:'event_1',marketplace_event_id:null,tier_name:'Regular',holder:'Fixture',position:1,of_count:1,used_at:null,voided_at:null,order_status:'paid',ticket_fulfillment_status:'refund_review'};
const request=()=>new Request('https://urbangangtour.co.ke/api/tickets/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:ticket.code,eventId:'event_1',eventKind:'tour'})});
beforeEach(()=>{f.q.mockReset();f.getTicket.mockReset();f.after.mockClear()});
describe('gate refund-review eligibility',()=>{
 it('blocks even an existing paid ticket atomically and reports review rather than used/valid',async()=>{
  const updates:string[]=[];f.getTicket.mockResolvedValue(ticket);
  f.q.mockImplementation(async(sql:string)=>{
   if(sql.startsWith('SELECT 1 FROM tour_events'))return [{}];
   if(sql.startsWith('UPDATE tickets')){updates.push(sql);return sql.includes("COALESCE(to_jsonb(o)->>'ticket_fulfillment_status','')<>'refund_review'")?[]:[{...ticket,used_at:'2027-01-01T00:00:00Z'}]}
   if(sql.includes('INSERT INTO audit_log'))return [];
   throw Error('unexpected SQL');
  });
  const r=await POST(request());expect(r.status).toBe(200);expect(await r.json()).toEqual({result:'invalid',reason:'ticket_review'});expect(updates).toHaveLength(1);expect(ticket.used_at).toBeNull();expect(f.after).not.toHaveBeenCalled();
 });
});
