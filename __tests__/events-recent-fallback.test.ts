import {expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
vi.mock('next/navigation',()=>({usePathname:()=>'/events',useRouter:()=>({push(){},replace(){},prefetch(){}}),useSearchParams:()=>new URLSearchParams()}));
import {EventDiscovery} from '@/ui/components/EventDiscovery';

const now=Date.parse('2026-12-03T09:00:00+03:00');
const past=[
 {id:'koinange',slug:'koinange',kind:'school',name:'Senior Chief Koinange Girls',status:'completed',eventDate:'2026-05-30'},
 {id:'satuk',slug:'satuk-award-gala-2026',kind:'partner',name:'SATUK Award Gala 2026',status:'completed',eventDate:'2026-11-08'},
];

it('shows recent events by default when nothing is upcoming',()=>{
 const html=renderToStaticMarkup(createElement(EventDiscovery,{events:past,initialNow:now}));
 expect(html).toContain('No upcoming events yet. Here are our recent events.');
 expect(html).toContain('SATUK Award Gala 2026');
 expect(html).toContain('Senior Chief Koinange Girls');
 expect(html).not.toContain('No upcoming events listed.');
 // Newest first.
 expect(html.indexOf('SATUK Award Gala 2026')).toBeLessThan(html.indexOf('Senior Chief Koinange Girls'));
});

it('keeps showing upcoming events only when there are some',()=>{
 const upcoming={id:'next',slug:'next-show',kind:'ticketed',name:'Next Show',status:'published',eventDate:'2026-12-20'};
 const html=renderToStaticMarkup(createElement(EventDiscovery,{events:[...past,upcoming],initialNow:now}));
 expect(html).toContain('Next Show');
 expect(html).not.toContain('Here are our recent events');
 // Past events stay out of the upcoming grid, in a collapsed section below it.
 const pastAt=html.indexOf('data-past-events');
 expect(pastAt).toBeGreaterThan(html.indexOf('Next Show'));
 expect(html.indexOf('Senior Chief Koinange Girls')).toBeGreaterThan(pastAt);
 expect(html).toMatch(/<details class="[^"]*" data-past-events=""/);
});

it('never says "No events match" above past events that do match a chip',()=>{
 const html=renderToStaticMarkup(createElement(EventDiscovery,{events:past,initialNow:now,initialFilters:{kind:'school'}}));
 expect(html).not.toContain('No events match your search.');
 expect(html).toContain('No upcoming events yet. Here are our recent events.');
 expect(html).toContain('Senior Chief Koinange Girls');
 expect(html).toMatch(/<details class="[^"]*" open="" data-past-events=""/);
});

it('does not replace an explicit search that finds nothing',()=>{
 const html=renderToStaticMarkup(createElement(EventDiscovery,{events:past,initialNow:now,initialFilters:{q:'zzz'}}));
 expect(html).not.toContain('Here are our recent events');
});


it('pairs only the documented school visits with their published videos and keeps the event links',async()=>{
 const {libraryVideos}=await import('@/lib/shared/video-library');
 const {ownedEventPresentation}=await import('@/ui/lib/owned-event-presentation');
 const {default:timeline}=await import('@/ui/data/tour-timeline.json');
 const stops=timeline.entries.filter(stop=>['loreto','koinange'].includes(stop.id)).map(stop=>({...stop,kind:'school',slug:stop.id,eventDate:stop.date}));
 const html=renderToStaticMarkup(createElement(EventDiscovery,{events:stops,initialNow:now}));
 expect(stops).toHaveLength(2);
 for(const stop of stops){
   const video=libraryVideos().find(video=>video.category==='Tour episodes'&&video.title.includes(stop.name));
   expect(video).toBeDefined();
   expect(html).toContain('href="/events/'+stop.id+'"');
   expect(html).toContain('href="/gallery?type=videos#video-'+video?.id+'"');
   expect(html).toContain('Watch recap — '+stop.name);
   for(const override of [{eventDate:'2026-12-01'},{kind:'partner'},{status:'draft'},{status:'postponed'}]){
     expect(ownedEventPresentation({...stop,...override},now).recapHref).toBeUndefined();
   }
 }
});
