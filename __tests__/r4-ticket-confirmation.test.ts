// Release 4 task 5: confirmation, add-to-calendar, share and wallet.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {buildEventIcs,googleCalendarUrl,parseStartTime,whatsappShareUrl,foldIcsLine,type CalendarEventFacts} from '@/app/api/calendar/event-calendar';
import {buildTicketConfirmation,maskEmail,orderTicketLines} from '@/app/pay/success/ticket-confirmation';
import PaymentResultScreen from '@/app/pay/success/PaymentResultScreen';
import {emailStatusLine} from '@/app/pay/success/TicketConfirmationScreen';
import {alreadyScannedMessage,scanTimeLabel} from '@/lib/server/ticket-entitlement';

const facts:CalendarEventFacts={id:'nairobi-finale',name:'Urban Gang Tour; Nairobi, Finale',isoDate:'2026-12-16',time:'7:00 PM - Late',venue:'KICC Grounds',city:'Nairobi',url:'https://urbangangtour.co.ke/events/nairobi-finale'};
const NOW=new Date('2026-12-03T08:00:00Z');

describe('RFC 5545 calendar file',()=>{
 it('uses CRLF lines, a Nairobi TZID start and a matching VTIMEZONE',()=>{
  const ics=buildEventIcs(facts,NOW)!;
  expect(ics.endsWith('\r\n')).toBe(true);
  expect(ics.replace(/\r\n/g,'')).not.toMatch(/[\r\n]/);
  const lines=ics.split('\r\n').slice(0,-1);
  expect(lines[0]).toBe('BEGIN:VCALENDAR');expect(lines.at(-1)).toBe('END:VCALENDAR');
  expect(lines).toContain('VERSION:2.0');expect(lines.some(l=>l.startsWith('PRODID:'))).toBe(true);
  expect(lines).toContain('DTSTART;TZID=Africa/Nairobi:20261216T190000');
  expect(lines).toContain('TZID:Africa/Nairobi');expect(lines).toContain('TZOFFSETTO:+0300');
  expect(lines).toContain('DTSTAMP:20261203T080000Z');
  expect(ics).toContain('SUMMARY:Urban Gang Tour\\; Nairobi\\, Finale');
  expect(ics).toContain('LOCATION:KICC Grounds\\, Nairobi');
  for(const line of lines)expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  // Each BEGIN has a matching END.
  for(const part of ['VCALENDAR','VTIMEZONE','STANDARD','VEVENT'])expect(lines.filter(l=>l==='BEGIN:'+part)).toHaveLength(lines.filter(l=>l==='END:'+part).length);
 });
 it('becomes an all-day event instead of guessing an hour when the time is unclear',()=>{
  const ics=buildEventIcs({...facts,time:'Evening'},NOW)!;
  expect(ics).toContain('DTSTART;VALUE=DATE:20261216\r\n');expect(ics).toContain('DTEND;VALUE=DATE:20261217\r\n');expect(ics).not.toContain('VTIMEZONE');
  expect(buildEventIcs({...facts,isoDate:null},NOW)).toBeNull();expect(buildEventIcs({...facts,isoDate:'2026-02-30'},NOW)).toBeNull();
 });
 it('parses common admin time formats and refuses ambiguous ones',()=>{
  expect(parseStartTime('19:00')).toEqual({hour:19,minute:0});expect(parseStartTime('7pm')).toEqual({hour:19,minute:0});
  expect(parseStartTime('6.30 p.m.')).toEqual({hour:18,minute:30});expect(parseStartTime('12 AM')).toEqual({hour:0,minute:0});
  expect(parseStartTime('12pm')).toEqual({hour:12,minute:0});
  for(const bad of ['7','25:00','13pm','TBA','','19:75'])expect(parseStartTime(bad)).toBeNull();
 });
 it('folds long lines at 75 octets without splitting a multi-byte character',()=>{
  const folded=foldIcsLine('DESCRIPTION:'+'é'.repeat(80));
  for(const line of folded.split('\r\n'))expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(folded.replace(/\r\n /g,'')).toBe('DESCRIPTION:'+'é'.repeat(80));
 });
 it('builds a Google Calendar link in the Nairobi zone',()=>{
  const url=new URL(googleCalendarUrl(facts)!);
  expect(url.origin+url.pathname).toBe('https://calendar.google.com/calendar/render');
  expect(url.searchParams.get('action')).toBe('TEMPLATE');expect(url.searchParams.get('dates')).toBe('20261216T190000/20261216T190000');
  expect(url.searchParams.get('ctz')).toBe('Africa/Nairobi');expect(url.searchParams.get('text')).toBe(facts.name);
 });
 it('shares only public event facts on WhatsApp',()=>{
  const url=new URL(whatsappShareUrl({name:facts.name,url:facts.url,dateLabel:'Wed 16 Dec 2026'}));
  expect(url.origin).toBe('https://wa.me');const text=url.searchParams.get('text')!;
  expect(text).toContain(facts.url);expect(text).toContain('Wed 16 Dec 2026');expect(text).not.toMatch(/ORD-|TKT-|@/);
 });
});

describe('confirmation facts',()=>{
 const order={email:'jane.doe@gmail.com',phone:'254700000000',items:JSON.stringify([{id:'ticket:nairobi-finale:0',qty:2,name:'Finale - Regular'},{id:'ticket:nairobi-finale:1',qty:1,name:'Finale - VIP'},{id:'tee-black',qty:1,name:'Tee'}])};
 it('masks the email and never carries the phone',()=>{
  expect(maskEmail('jane.doe@gmail.com')).toBe('j•••@gmail.com');
  for(const bad of ['','none','@x.com','a@b','a@@b.com',null])expect(maskEmail(bad)).toBeNull();
  const c=buildTicketConfirmation(order,facts)!;
  expect(c.emailHint).toBe('j•••@gmail.com');expect(JSON.stringify(c)).not.toContain('jane.doe');expect(JSON.stringify(c)).not.toContain('254700000000');
  expect(c.ticketCount).toBe(3);expect(c.lines).toEqual([{name:'Regular',qty:2},{name:'VIP',qty:1}]);
  expect(c.icsUrl).toBe('/api/calendar/nairobi-finale');expect(c.googleCalendarUrl).toContain('calendar.google.com');
 });
 it('ignores merchandise and malformed lines, and returns nothing for a non-ticket order',()=>{
  expect(orderTicketLines('not json')).toEqual([]);expect(orderTicketLines([{id:'ticket:x:abc',qty:1},{id:'ticket:x:0',qty:0}])).toEqual([]);
  expect(buildTicketConfirmation({items:[{id:'tee',qty:1}]},facts)).toBeNull();
  expect(buildTicketConfirmation({items:order.items,email:''},facts)!.emailHint).toBeNull();
 });
});

describe('success screen',()=>{
 const ticket=buildTicketConfirmation({email:'jane.doe@gmail.com',items:[{id:'ticket:nairobi-finale:0',qty:2,name:'Finale - Regular'}]},facts)!;
 const render=(over:Record<string,unknown>={})=>renderToStaticMarkup(createElement(PaymentResultScreen,{orderId:'ORD-M1234567890ABCDEF123456789',status:'paid',delivery:{tickets:'ready',email:'accepted'},total:3000,method:'paystack',remainingTickets:false,offline:false,error:false,stopped:false,checking:false,onCheck:()=>{},ticket,...over} as never));
 it('confirms a paid ticket order with a summary, calendar, share and wallet actions',()=>{
  const html=render();
  expect(html).toContain('Order Successful!');expect(html).toContain('Tickets sent to j•••@gmail.com');expect(html).toContain('What happens next');
  expect(html).toMatch(/<dl>.*KES[\s ]3,000.*<\/dl>/s);expect(html).toContain('2 × Regular');
  expect(html).toContain('href="/tickets/ORD-M1234567890ABCDEF123456789"');expect(html).toContain('href="/api/calendar/nairobi-finale" download=""');
  expect(html).toContain('https://calendar.google.com/calendar/render?');expect(html).toContain('href="https://wa.me/?text=');expect(html).toContain('href="/events"');
  expect(html).toContain('View My Tickets');expect(html).toContain('Add to Calendar');expect(html).toContain('Share to WhatsApp');expect(html).toContain('View More Events');
  expect(html).toContain('data-payment-state="success"');expect(html).not.toContain('jane.doe');
 });
 it('says RSVP Confirmed for a free order and only names an email once delivery started',()=>{
  const html=render({total:0,delivery:{tickets:'ready',email:'not_requested'}});
  expect(html).toContain('RSVP Confirmed!');expect(html).toContain('Free');expect(html).not.toContain('Tickets sent to');
  expect(emailStatusLine('j•••@gmail.com','queued')).toBe('Sending your tickets to j•••@gmail.com');
  expect(emailStatusLine(null,'accepted')).toBeNull();expect(emailStatusLine('j•••@gmail.com','review')).toBeNull();
 });
 it('holds the wallet link while tickets are being prepared',()=>{
  const html=render({delivery:{tickets:'preparing',email:'queued'}});
  expect(html).toContain('Preparing your tickets');expect(html).not.toContain('href="/tickets/');
 });
 it('never shows the confirmation before the server reports payment, or during refund review',()=>{
  for(const status of ['pending','declined','unknown'])expect(render({status})).not.toContain('Order Successful!');
  expect(render({refundReview:true,delivery:{tickets:'review',email:'not_requested'}})).not.toContain('Order Successful!');
 });
});

describe('repeat scan wording',()=>{
 it('reports the Nairobi gate time',()=>{
  expect(scanTimeLabel('2026-12-16T16:42:00Z')).toBe('19:42 EAT, 16 Dec 2026');
  expect(alreadyScannedMessage('2026-12-16T16:42:00Z')).toBe('Already scanned at 19:42 EAT, 16 Dec 2026');
  expect(alreadyScannedMessage(null)).toBe('Already scanned');expect(scanTimeLabel('nope')).toBe('');
 });
});
