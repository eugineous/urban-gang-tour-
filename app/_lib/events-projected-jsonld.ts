import {SITE} from '@/lib/site';
import type {PublicEvent} from '@/lib/server/public-events';
import {INDEXABLE_EVENT_STATUSES,eventSchemaStatus,isPubliclyVisible} from '@/lib/server/event-lifecycle';
import {partnerEventSchema} from '@/lib/partner-event-schema';
import {eventDiscoveryDate} from './jsonld';
import {discoveryImageUrl} from './seo';

function entity(row:PublicEvent){
 const url=SITE.domain+'/events/'+row.slug,startDate=eventDiscoveryDate(row.eventDate,row.eventTime),image=discoveryImageUrl(row.image);
 return {'@type':'Event','@id':url+'#event',name:row.name,url,...(startDate?{startDate}:{}),eventStatus:eventSchemaStatus(row.status),
  eventAttendanceMode:'https://schema.org/OfflineEventAttendanceMode',...(row.venue?{location:{'@type':'Place',name:row.venue,address:{'@type':'PostalAddress',addressLocality:row.city||undefined,addressCountry:'KE'}}}:{}),
  ...(image?{image:[image]}:{}),...(row.description?{description:String(row.description).slice(0,500)}:{}),organizer:{'@id':SITE.domain+'/#org'}};
}
/** Anonymous public rows only, with no inferred historic dates, offers or people. */
export function projectedEventsJsonLd(rows:PublicEvent[],now:number){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 const all=rows.filter(row=>isPubliclyVisible(row.status)&&/^[a-z0-9-]{1,80}$/.test(row.slug));
 const catalogue=all.slice().sort((a,b)=>String(b.eventDate||'').localeCompare(String(a.eventDate||''))||a.slug.localeCompare(b.slug)).slice(0,200).map((row,index)=>({'@type':'ListItem',position:index+1,url:SITE.domain+'/events/'+row.slug,item:entity(row)}));
 const upcoming=all.flatMap<Record<string,unknown>>(row=>{
  if(!['ticketed','partner'].includes(row.kind)||!INDEXABLE_EVENT_STATUSES.some(s=>s===row.status)||(!['postponed','rescheduled'].includes(row.status)&&(!row.eventDate||row.eventDate<today)))return [];
  if(row.kind==='partner'){
   const schema=partnerEventSchema({name:row.name,slug:row.slug,status:row.status,image:row.image,description:row.description,event_date:row.eventDate,event_time:row.eventTime,venue:row.venue,city:row.city,partner_details:row.partnerDetails});
   return schema?[Object.fromEntries(Object.entries(schema).filter(([key])=>key!=='@context'))]:[];
  }
  if(!row.eventDate||!row.venue)return [];
  const tiers=row.tiers.filter((t):t is {name:string;price:number;sellable:boolean}=>!!t&&typeof t==='object'&&typeof (t as Record<string,unknown>).name==='string'&&typeof (t as Record<string,unknown>).price==='number'&&(t as Record<string,unknown>).sellable===true);
  const offer=row.status==='published'&&row.eventDate>=today&&row.sellable&&row.onlineCheckoutAvailable&&tiers.length?{offers:tiers.map(t=>({'@type':'Offer',name:t.name,price:String(t.price),priceCurrency:'KES',availability:'https://schema.org/InStock',url:SITE.domain+'/events/'+row.slug}))}:{};
  return [{...entity(row),...offer}];
 });
 return {events:upcoming.length?{'@context':'https://schema.org','@graph':upcoming}:null,catalogue:catalogue.length?{'@context':'https://schema.org','@type':'ItemList',name:'Urban Gang Tour events',url:SITE.domain+'/events',numberOfItems:catalogue.length,itemListElement:catalogue}:null};
}
