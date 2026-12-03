import {it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MobileAppNavigation} from '@/app/_components/MobileAppNavigation';
import {MobileEventDate} from '@/app/_components/MobileEventDate';
import {MobileAppHero} from '@/ui/components/MobileAppHero';
it('gives the dock to events, tickets, shop and More; Home is the header logo',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppNavigation,{path:'/cart'}));
 expect([...html.matchAll(/<a[^>]+href="([^"]+)"/g)].map(match=>match[1])).toEqual(['/gallery','/events','/my-tickets','/shop']);
 expect(html).not.toContain('href="/"');
 expect(html).toContain('href="/shop" aria-current="page"');
 expect(html).toMatch(/<button type="button"[^>]*aria-haspopup="dialog"[^>]*aria-controls="site-menu"/);
});
it.each(['/my-tickets','/account','/account/preferences'])('keeps ticket access active for guest and account journeys (%s)',path=>{
 const html=renderToStaticMarkup(createElement(MobileAppNavigation,{path}));expect(html).toContain('href="/my-tickets" aria-current="page"');
});
it('reaches contact through More instead of a dock slot',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppNavigation,{path:'/contact-us'}));
 expect(html).not.toContain('href="/apply"');expect(html).not.toContain('aria-current="page"');
 expect(html).toContain('aria-controls="site-menu"');
});
it('renders the brand headline without a decorative dot',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppHero));
 const heading=html.match(/<h2[^>]*data-mobile-title[^>]*>(.*?)<\/h2>/)?.[1]?.replace(/<[^>]+>/g,'');
 expect(html).toContain('aria-level="1"');
 expect(heading).toBe('URBANGANGTOUR');
});
it.each(['/checkout','/pay/success','/admin','/organizer/dashboard','/receipt/abc','/reels'])('keeps bottom navigation out of the focused flow at %s',path=>{
 expect(renderToStaticMarkup(createElement(MobileAppNavigation,{path}))).toBe('');
});
it('uses real host booking and discovery destinations in the mobile hero',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppHero));expect(html).toContain('href="/book"');expect(html).toContain('href="/events"');expect(html).toContain('hosts-welcome-clean.webp');
});
it('presents both named hosts in the hero while keeping the booking card artwork',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppHero));
 expect(html).toContain('srcSet="/assets/mobile/hosts-printed-mono.webp"');
 expect(html).toContain('alt="Illustrated portrait of Eugine Micah and Lucy Ogunde in black T-shirts"');
 expect(html).toContain('/assets/mobile/hosts-welcome-clean.webp');
 expect([...html.matchAll(/data-exact-shirt-logo/g)]).toHaveLength(2);
});
it('presents three semantic service points, booking hosts and a video after the cards',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppHero));
 expect(html).toMatch(/<ul[^>]*data-mobile-services/);
 for(const label of ['School Shows','Campus Concerts','Live Hosting'])expect(html).toContain(label);
 expect(html).toContain('Eugine &amp; Lucy');expect(html).toContain('TV &amp; event hosts');
 expect(html).toContain('data-mobile-booking-video');
 expect(html.indexOf('data-mobile-booking-video')).toBeGreaterThan(html.indexOf('data-mobile-event-card'));
});
it('shows the record date without manufacturing a date for an undated event',()=>{
 expect(renderToStaticMarkup(createElement(MobileEventDate,{date:null}))).toBe('');
 expect(renderToStaticMarkup(createElement(MobileEventDate,{date:'2026-02-30'}))).toBe('');
 const html=renderToStaticMarkup(createElement(MobileEventDate,{date:'2026-11-06'}));expect(html).toContain('>6</strong>');expect(html).toMatch(/Nov/i);
});
