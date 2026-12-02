import {beforeEach,describe,expect,it,vi} from 'vitest';

// #44: organizer figures count only live tickets, keep partially refunded
// orders net of refunds, and bucket days in Nairobi time.
const state=vi.hoisted(()=>({q:vi.fn(),ensure:vi.fn(async()=>undefined)}));
vi.mock('@/lib/server/refunds',()=>({ensureRefundSchema:state.ensure}));
vi.mock('@/lib/server/db',()=>({q:state.q}));
vi.mock('@/lib/server/organizer-session',()=>({currentApprovedOrganizer:vi.fn(async()=>({organizer:{id:'org'}}))}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=>'fixture'}));
import {GET} from '@/app/api/organizer/events/[id]/stats/route';

let sql:string[]=[];
beforeEach(()=>{sql=[];state.ensure.mockClear();state.q.mockReset();state.q.mockImplementation(async(s:string)=>{sql.push(String(s));return String(s).startsWith('SELECT id FROM marketplace_events')?[{id:'mkt-show'}]:[]})});
const load=()=>GET(new Request('https://urbangangtour.co.ke/api/organizer/events/mkt-show/stats'),{params:Promise.resolve({id:'mkt-show'})});
const find=(needle:RegExp)=>sql.filter(s=>needle.test(s));

describe('organizer event stats',()=>{
 it('tier and attendance counts exclude voided tickets and unpaid orders',async()=>{
  expect((await load()).status).toBe(200);
  const ticketQueries=find(/FROM tickets t/);expect(ticketQueries).toHaveLength(2);
  for(const s of ticketQueries){
   expect(s).toContain('JOIN orders o ON o.id=t.order_id');expect(s).toContain('t.voided_at IS NULL');
   expect(s).toMatch(/o\.status IN \('paid','fulfilled'\) OR \(o\.status='partially_refunded' AND to_jsonb\(o\)->>'ticket_refund_policy'='allocated'\)/);
  }
 });
 it('money includes partially refunded orders net of recorded refunds',async()=>{
  await load();const [money]=find(/AS gross/);
  expect(money).toContain("o.status IN ('paid','fulfilled','partially_refunded')");
  expect(money).toMatch(/LEFT JOIN \(SELECT order_id, SUM\(amount\) AS amt FROM refunds GROUP BY order_id\) r/);
  expect(money).toContain('GREATEST(0, o.total - COALESCE(r.amt,0))');
  expect(money).toMatch(/organizer_amount,0\)::numeric \* GREATEST\(0, o\.total - COALESCE\(r\.amt,0\)\) \/ o\.total/);
 });
 it('daily sales are Nairobi days, net of refunds',async()=>{
  await load();const [daily]=find(/AS day/);
  expect(daily).toContain("to_char(o.created_at AT TIME ZONE 'Africa/Nairobi','YYYY-MM-DD')");
  expect(daily).toContain("::timestamp AT TIME ZONE 'Africa/Nairobi'");
  expect(daily).toContain('partially_refunded');expect(daily).toContain('COALESCE(r.amt,0)');
 });
 it('creates the refunds schema before reading money figures',async()=>{
  await load();expect(state.ensure).toHaveBeenCalledTimes(1);
 });
 it('falls back to the orders ledger when the refunds join fails',async()=>{
  state.ensure.mockRejectedValueOnce(new Error('no ddl'));
  state.q.mockImplementation(async(s:string)=>{s=String(s);sql.push(s);
   if(s.startsWith('SELECT id FROM marketplace_events'))return [{id:'mkt-show'}];
   if(s.includes('FROM refunds'))throw new Error('relation "refunds" does not exist');
   if(s.includes('AS gross'))return [{gross:3000,net:2700,sold:2}];
   if(s.includes('AS day'))return [{day:'2026-12-01',n:2,revenue:3000}];
   return [];
  });
  const body=await (await load()).json();
  expect(body.money).toEqual({gross:3000,net:2700,sold:2});
  expect(body.daily).toEqual([{day:'2026-12-01',n:2,revenue:3000}]);
  const [fallback]=find(/AS gross/).filter(x=>!x.includes('FROM refunds'));
  expect(fallback).toContain("o.status IN ('paid','fulfilled','partially_refunded')");
 });
});
