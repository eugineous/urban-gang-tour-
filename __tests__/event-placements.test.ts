import {describe,it,expect,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {recentEventPlacements} from '@/lib/event-placements';
import {EventPlacements,PLACEMENT_HIDDEN_PATHS} from '@/ui/components/EventPlacements';
const now=Date.parse('2026-10-22T12:00:00+03:00');
const event=(slug:string,extra:Record<string,unknown>={})=>({id:slug,slug,name:slug,kind:'school',status:'published',eventDate:'2026-11-06',image:'/assets/gal/loreto.jpg',...extra});
describe('public recent-event placements',()=>{
 it('prioritises upcoming real events and then the most recent completed work',()=>{
  const rows=[event('old',{status:'completed',eventDate:'2026-06-01'}),event('future-later',{eventDate:'2026-12-01'}),event('latest-work',{status:'completed',eventDate:'2026-09-25'}),event('future-soon')];
  expect(recentEventPlacements(rows,now).map(e=>e.id)).toEqual(['future-soon','future-later','latest-work']);
 });
 it('never promotes hidden, cancelled, postponed, elapsed-but-unconfirmed or invalid records',()=>{
  const rows=['draft','pending_review','cancelled','archived','postponed'].map(status=>event(status,{status}));
  rows.push(event('elapsed',{eventDate:'2026-01-01'}),event('bad/slug'),event(''));
  expect(recentEventPlacements(rows,now)).toEqual([]);
 });
 it('preserves announcements without invented dates or ticket-sale assertions',()=>{
  const [item]=recentEventPlacements([event('announcement',{status:'announced',eventDate:null})],now);
  expect(item.date).toBe('Date to be confirmed');expect(item.dateTime).toBeUndefined();expect(item.label).toBe('Just announced');expect(item.href).toBe('/events/announcement');
 });
 it('does not link an event detail page back to itself',()=>{
  expect(recentEventPlacements([event('current'),event('next')],now,'/events/current/').map(e=>e.id)).toEqual(['next']);
 });
 it('uses only safe artwork and the owned logo when an image is absent',()=>{
  const items=recentEventPlacements([event('missing',{image:''}),event('unsafe',{image:'javascript:alert(1)'})],now);
  expect(items.every(e=>e.image==='/assets/ugt-logo.png')).toBe(true);
 });
});
// The full icon barrel is what made rendering this component slow (and time out
// on a cold cache); the strip's behaviour does not depend on the icon.
vi.mock('@phosphor-icons/react',()=>({ArrowUpRight:()=>null}));
describe('EventPlacements on the directory itself',()=>{
 it('hides the strip only on /events (trailing slash included)',()=>{
  expect(PLACEMENT_HIDDEN_PATHS.has('/events')).toBe(true);
  expect(PLACEMENT_HIDDEN_PATHS.has('/events/future-soon')).toBe(false);
  expect(PLACEMENT_HIDDEN_PATHS.has('/about-us')).toBe(false);
 });
 it('does not repeat the "On the calendar" strip on /events, which already lists every event',()=>{
  const rows=[event('future-soon')];
  expect(renderToStaticMarkup(createElement(EventPlacements,{events:rows,initialNow:now,path:'/events'}))).toBe('');
  expect(renderToStaticMarkup(createElement(EventPlacements,{events:rows,initialNow:now,path:'/events/'}))).toBe('');
  expect(renderToStaticMarkup(createElement(EventPlacements,{events:rows,initialNow:now,path:'/about-us'}))).toContain('href="/events/future-soon"');
 });
});
