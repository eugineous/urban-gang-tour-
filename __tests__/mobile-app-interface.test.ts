import {it,expect,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MobileAppNavigation} from '@/app/_components/MobileAppNavigation';
import {MobileEventDate} from '@/app/_components/MobileEventDate';
import {MobileAppHero} from '@/ui/components/MobileAppHero';
vi.mock('next/navigation',()=>({usePathname:vi.fn()}));
import {usePathname} from 'next/navigation';
import {AppShell} from '@/app/_components/AppShell';
it('centres Home in the public dock and keeps contact and shop reachable',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppNavigation,{path:'/shop'}));
 expect([...html.matchAll(/<a[^>]+href="([^"]+)"/g)].map(match=>match[1])).toEqual(['/events','/gallery','/','/shop','/book']);
 expect(html).toContain('href="/" data-home="true"');
 expect(html).toContain('href="/shop" aria-current="page"');
});
it.each(['/cart','/my-tickets','/account','/account/preferences','/orders/track'])('keeps the public dock out of retained account/order journeys while preserving ticket and account utilities (%s)',path=>{
 expect(renderToStaticMarkup(createElement(MobileAppNavigation,{path}))).toBe('');
 vi.mocked(usePathname).mockReturnValue(path);
 const html=renderToStaticMarkup(createElement(AppShell,null,'Fixture'));
 const utility=html.slice(html.indexOf('class="menu-account-links"'),html.indexOf('<details class="menu-more">'));
 for(const href of ['/my-tickets','/orders/track','/account'])expect(utility).toContain('href="'+href+'"');
 expect(html).toContain('class="tickets-link" href="/my-tickets"');
 const current=path==='/account/preferences'?'/account':path;
 if(current!=='/cart')expect(utility).toMatch(new RegExp('href="'+current+'"[^>]*aria-current="'+(path==='/account/preferences'?'true':'page')+'"'));
});
it('marks Contact active on its alias without adding retired destinations',()=>{
 const html=renderToStaticMarkup(createElement(MobileAppNavigation,{path:'/contact-us'}));
 expect(html).not.toContain('href="/apply"');expect(html).not.toContain('href="/contact-us"');
 expect(html).toContain('href="/book" aria-current="page"');
 expect(html.match(/aria-current="page"/g)).toHaveLength(1);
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
