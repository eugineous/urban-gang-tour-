// Release 4 task 5: public .ics route, ticket wallet statuses/QR, /verify repeat scan.
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {beforeEach,describe,expect,it,vi} from 'vitest';
const f=vi.hoisted(()=>({facts:vi.fn(),limit:vi.fn(()=>true),order:vi.fn(),mint:vi.fn(),ticket:vi.fn()}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:f.limit,clientIp:()=>'fixture',PUBLIC_READ_NETWORK_LIMIT:60000}));
vi.mock('@/lib/server/tickets',()=>({ticketEventFacts:f.facts,ensureTickets:f.mint,ticketsForOrder:vi.fn(async()=>[]),getEventMeta:async()=>({date:'Wed 16 Dec 2026',time:'7PM',venue:'KICC',city:'Nairobi',accent:''}),getEventName:async()=>'Finale',codeAuthentic:()=>true,getTicket:f.ticket}));
vi.mock('@/lib/server/receipt-access',()=>({accessibleReceiptOrder:f.order}));
vi.mock('next/headers',()=>({cookies:async()=>({toString:()=>''})}));
vi.mock('next/navigation',()=>({usePathname:()=>'/tickets',notFound:()=>{throw Error('not_found')}}));
vi.mock('@/app/_components/LanguageChooser',()=>({default:()=>null}));
import {GET} from '@/app/api/calendar/[eventId]/route';
import WalletPage from '@/app/tickets/[orderId]/page';
import VerifyTicketPage from '@/app/verify/ticket/[code]/page';
import {LanguageProvider} from '@/ui/i18n/LanguageProvider';

const facts={id:'nairobi-finale',name:'Finale',isoDate:'2026-12-16',time:'19:00',venue:'KICC',city:'Nairobi',url:'https://urbangangtour.co.ke/events/nairobi-finale'};
const call=(id:string,query='')=>GET(new Request('https://urbangangtour.co.ke/api/calendar/'+id+query),{params:Promise.resolve({eventId:id})});
const html=(node:React.ReactNode)=>renderToStaticMarkup(React.createElement(LanguageProvider,null,node));
beforeEach(()=>{vi.clearAllMocks();f.limit.mockReturnValue(true);});

describe('GET /api/calendar/[eventId]',()=>{
 it('downloads an RFC 5545 file for a public event',async()=>{
  f.facts.mockResolvedValue(facts);const res=await call('nairobi-finale');
  expect(res.status).toBe(200);expect(res.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
  expect(res.headers.get('content-disposition')).toBe('attachment; filename="urban-gang-tour-nairobi-finale.ics"');
  const body=await res.text();expect(body).toContain('\r\nDTSTART;TZID=Africa/Nairobi:20261216T190000\r\n');
  expect(f.limit).toHaveBeenCalledWith('calendar:fixture',30,60000,expect.any(Request),60000);
  expect(f.facts).toHaveBeenCalledWith('nairobi-finale',null);
 });
 it('routes marketplace ids to the marketplace lookup and accepts a .ics suffix',async()=>{
  f.facts.mockResolvedValue({...facts,id:'mkt-show'});await call('mkt-show.ics');expect(f.facts).toHaveBeenCalledWith('mkt-show','mkt-show');
 });
 it('rejects unknown parameters, bad ids, hidden events and floods',async()=>{
  expect((await call('nairobi-finale','?ref=ORD-1')).status).toBe(400);
  expect((await call('../etc')).status).toBe(400);
  f.facts.mockResolvedValue(null);expect((await call('draft-event')).status).toBe(404);
  f.facts.mockResolvedValue({...facts,isoDate:null});expect((await call('undated')).status).toBe(404);
  f.facts.mockRejectedValue(Error('db down'));expect((await call('nairobi-finale')).status).toBe(503);
  f.limit.mockReturnValue(false);expect((await call('nairobi-finale')).status).toBe(429);
 });
});

describe('ticket wallet',()=>{
 const id='ORD-M1234567890ABCDEF123456789';
 const row=(position:number,used_at:string|null)=>({code:'TKT-ABCDEFGHJKLMNPQRSTUVWX-ABCDEFGHJKL'+position,order_id:id,event_id:'nairobi-finale',tier_name:'Regular',holder:'',position,of_count:2,used_at,used_by:'',created_at:'2026-12-01T00:00:00Z',marketplace_event_id:null});
 it('shows a QR, Valid or Scanned status and a PDF download per ticket',async()=>{
  f.order.mockResolvedValue({id,status:'paid',items:[{id:'ticket:nairobi-finale:0',qty:2}]});
  f.mint.mockResolvedValue([row(1,null),row(2,'2026-12-16T16:42:00Z')]);
  const markup=html(await WalletPage({params:Promise.resolve({orderId:id})}));
  expect(markup.match(/<svg/g)?.length).toBe(2);
  expect(markup).toContain('data-ticket-status="valid"');expect(markup).toContain('data-ticket-status="scanned"');
  expect(markup).toContain('>Valid<');expect(markup).toContain('Scanned at 19:42 EAT, 16 Dec 2026');
  expect(markup).toContain('/api/tickets/TKT-ABCDEFGHJKLMNPQRSTUVWX-ABCDEFGHJKL1/pdf');expect(markup).toContain('href="/t/TKT-ABCDEFGHJKLMNPQRSTUVWX-ABCDEFGHJKL2"');
 });
});

describe('/verify/ticket/[code]',()=>{
 it('shows Already scanned at <time> for a repeat check',async()=>{
  f.ticket.mockResolvedValue({code:'TKT-ABCDEFGHJK-ABCD',order_id:'ORD-X',event_id:'nairobi-finale',tier_name:'Regular',holder:'',position:1,of_count:1,used_at:'2026-12-16T16:42:00Z',used_by:'gate',created_at:'2026-12-01T00:00:00Z',marketplace_event_id:null,order_status:'paid',pay_method:'paystack'});
  const markup=html(await VerifyTicketPage({params:Promise.resolve({code:'TKT-ABCDEFGHJK-ABCD'})}));
  expect(markup).toContain('Already scanned at 19:42 EAT, 16 Dec 2026');
 });
});
