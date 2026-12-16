import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import GuestTicketAccess from '@/app/my-tickets/GuestTicketAccess';
import {navigationMessageKey,shellMessages} from '@/ui/i18n/catalogues/shell';
import {formatMessage} from '@/lib/i18n/messages';
it('keeps the new shared ticket destination localized rather than falling back to the English label',()=>{
 const key=navigationMessageKey('/my-tickets');expect(key).toBe('nav.tickets');
 expect(formatMessage(shellMessages,'sw',key!).fallback).toBe(false);
 expect(formatMessage(shellMessages,'sw',key!).text).toBe('Tiketi zangu');
});
it('offers guest ticket access before optional sign-in without requesting credentials or claiming a ticket exists',()=>{
 const html=renderToStaticMarkup(createElement(GuestTicketAccess));
 expect(html).toContain('No account needed');expect(html).toContain('Ticket link or order reference');
 expect(html).toContain('Open tickets');expect(html).toContain('href="/account?mode=signup"');expect(html).toContain('href="/account"');
 expect(html).toMatch(/<input[^>]*disabled/);expect(html).toMatch(/<button[^>]*disabled/);
 expect(html.indexOf('Open tickets')).toBeLessThan(html.indexOf('href="/account"'));
 expect(html).not.toContain('type="password"');expect(html).not.toContain('Payment confirmed');expect(html).not.toContain('name="reference"');
});

it('keeps gate and refund help beside a correctly shaped sample, before optional accounts',async()=>{
 const {guestTicketDestination}=await import('@/lib/client/guest-ticket-destination');
 const html=renderToStaticMarkup(createElement(GuestTicketAccess));
 const sample=html.match(/<code[^>]*>(ORD-[A-Z0-9]+)<\/code>/)?.[1];
 expect(sample).toMatch(/^ORD-[A-F0-9]{32}$/);
 expect(guestTicketDestination(sample!)).toBe('/tickets/'+sample);
 expect(html).toContain('without a paid membership');
 expect(html).not.toContain('/contact-us');
 for(const link of ['/support#gate','/refund-policy','/ticket-terms']){
  expect(html.split('href="/account"')[0]).toContain('href="'+link+'"');
 }
});
it('provides direct support without a booking form or private data in links',async()=>{
 const {default:Support,metadata}=await import('@/app/support/page');
 const html=renderToStaticMarkup(createElement(Support));
 expect(metadata.alternates?.canonical).toBe('https://urbangangtour.co.ke/support');
 for(const token of ['id="gate"','id="merch"','/orders/track','/my-tickets','mailto:admin@urbangangtour.co.ke?subject=','https://wa.me/254799886247?text=','/refund-policy'])expect(html).toContain(token);
 expect(html).not.toMatch(/<form|contact-us|ORD-/);
});
