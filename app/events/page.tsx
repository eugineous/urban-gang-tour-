import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { eventsFromDb, eventsCatalogJsonLd, breadcrumbFor } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { redirect } from 'next/navigation';
import {EventDiscovery} from '@/ui/components/EventDiscovery';
import {readPublicEvents} from '@/lib/server/public-events';
import {requestTime} from '@/lib/server/request-time';
import {loadSponsorTile} from '@/lib/server/ad-inventory';

import {publicEventCategories, type OwnedEvent} from '@/ui/lib/owned-event-presentation';
import {SITE} from '@/lib/site';

export const revalidate = 0;
export const dynamic = 'force-dynamic';
type Query=Record<string,string|string[]|undefined>;
const first=(value:Query[string])=>Array.isArray(value)?value[0]:value;
// The category chips on /events (EventDiscovery's eventCategoryChips) link to
// ?kind= and ?eventCategory=. Each valid chip gets its own title, description
// and self-canonical so it is not a duplicate of /events.
const KIND_PAGES:Record<string,{name:string;description:string}>={
  ticketed:{name:'Ticketed events',description:'Ticketed Urban Gang Tour events in Kenya, with dates, venues and ticket options.'},
  partner:{name:'Partner events',description:'Urban Gang Tour partner events in Kenya, with dates, venues and how to attend.'},
  school:{name:'School tour events',description:'Urban Gang Tour school tour stops, with dates and venues.'},
  past:{name:'Previous clients',description:'Events Urban Gang Tour has produced for previous clients.'},
};
async function eventCategoryPage(query:Query):Promise<{name:string;description:string;path:string}|null>{
  const categoryId=first(query.eventCategory)?.slice(0,200);
  if(categoryId && categoryId!=='all'){
    const catalogue=await readPublicEvents().catch(() => null);
    const category=catalogue ? publicEventCategories(catalogue as OwnedEvent[], requestTime()).find(item => item.id===categoryId) : undefined;
    if(category)return {name:`${category.name} events`, description:`Urban Gang Tour ${category.name} events in Kenya, with dates, venues and ticket options.`, path:'/events?eventCategory='+encodeURIComponent(category.id)};
    return null;
  }
  const kind=first(query.kind);
  if(kind && Object.hasOwn(KIND_PAGES, kind))return {...KIND_PAGES[kind], path:'/events?kind='+kind};
  return null;
}
export async function generateMetadata({searchParams}:{searchParams:Promise<Query>}): Promise<Metadata> {
  const base=await metadataForPathDynamic('/events');
  const page=await eventCategoryPage(await searchParams);
  if(!page)return base;
  const title=`${page.name} | ${SITE.name}`, url=SITE.domain+page.path;
  return {
    ...base,
    title, description:page.description,
    alternates:{...base.alternates, canonical:url},
    openGraph:{...base.openGraph, title, description:page.description, url},
    twitter:{...base.twitter, title, description:page.description},
  };
}
export default async function EventsPage({searchParams}:{searchParams:Promise<Query>}) {
  const query=await searchParams;
  const event=first(query.event);
  if(event)redirect('/checkout?event='+encodeURIComponent(event));
  // Server-render the requested filters so /events?period=all is not an empty
  // "upcoming" list for crawlers, previews and no-JS clients.
  // EventDiscovery validates each value against its allowed lists.
  const initialFilters=Object.fromEntries(['q','period','kind','eventCategory','layout'].flatMap(key=>{const value=first(query[key]);return value===undefined?[]:[[key,value.slice(0,200)]]}));
  // The Sponsor tile shows the top paid campaign targeting /events, or nothing.
  const [events, catalogue, sponsor, catalogLd] = await Promise.all([eventsFromDb(), readPublicEvents().catch(() => null), loadSponsorTile('/events').catch(() => null), eventsCatalogJsonLd()]);
  return <>
    <JsonLd data={[events, catalogLd, breadcrumbFor('/events')].filter(Boolean)} />
    <div className="public-page"><EventDiscovery events={catalogue ?? []} initialCurrent={catalogue !== null} initialNow={requestTime()} initialFilters={initialFilters} sponsor={sponsor}/></div>
  </>;
}
