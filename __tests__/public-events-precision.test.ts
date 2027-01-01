import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {EventDiscovery} from '@/ui/components/EventDiscovery';
import {EventPosterCard} from '@/ui/components/EventPosterCard';

const now=Date.parse('2027-01-01T12:00:00+03:00');
const event={id:'event',kind:'ticketed',slug:'test-event',name:'Fixture event',status:'published',eventDate:'2027-03-06',image:'/uploads/event.jpg',venue:'Pavilion Grounds',city:'Nairobi',priority:0,sellable:true,onlineCheckoutAvailable:true,tiers:[{name:'Entry',price:750,sellable:true}]};
const past={...event,id:'past',slug:'past-event',name:'Past fixture event',status:'completed',eventDate:'2026-06-01'};
const undated={...past,id:'undated',slug:'undated-event',name:'Undated past event',eventDate:null};

it('keeps search a native GET form and period links available before hydration',()=>{
 const html=renderToStaticMarkup(createElement(EventDiscovery,{events:[event,past],initialNow:now,initialFilters:{q:'fixture',period:'past',kind:'ticketed',layout:'list'}}));
 expect(html).toContain('action="/events"');expect(html).toContain('method="get"');
 expect(html).toMatch(/type="search"[^>]*name="q"/);
 expect(html).toContain('type="hidden" name="period" value="past"');
 expect(html).toContain('type="hidden" name="kind" value="ticketed"');
 expect(html).toContain('type="hidden" name="layout" value="list"');
 expect(html).toContain('aria-label="Event dates"');
 expect(html).toContain('period=all');expect(html).toContain('period=past');
 expect(html).not.toContain('data-directory="true"');
});
it('groups only archived rows by actual confirmed years and labels undated affairs honestly',()=>{
 const html=renderToStaticMarkup(createElement(EventDiscovery,{events:[past,undated],initialNow:now,initialFilters:{period:'past'}}));
 expect(html).toContain('data-event-year="2026"');expect(html).toContain('data-event-year="undated"');
 expect(html).toContain('Date not listed');expect(html).not.toContain('Date to follow');expect(html).not.toContain('from KES');
 expect(html.match(/href="\/events\/past-event"/g)).toHaveLength(1);
 expect(html.match(/href="\/events\/undated-event"/g)).toHaveLength(1);
 expect(html).toContain('data-directory="true"');
});
it('uses editorial styling only for directory grid; other card consumers are unaltered',()=>{
 expect(renderToStaticMarkup(createElement(EventPosterCard,{event,now}))).not.toContain('data-directory="true"');
 expect(renderToStaticMarkup(createElement(EventPosterCard,{event,now,directory:true}))).toContain('data-directory="true"');
});
