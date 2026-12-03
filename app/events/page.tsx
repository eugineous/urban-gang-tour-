import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { eventsFromDb, breadcrumbFor } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { redirect } from 'next/navigation';
import {EventDiscovery} from '@/ui/components/EventDiscovery';
import {readPublicEvents} from '@/lib/server/public-events';
import {requestTime} from '@/lib/server/request-time';
import {loadSponsorTile} from '@/lib/server/ad-inventory';

export const revalidate = 0;
export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return metadataForPathDynamic('/events');
}
type Query=Record<string,string|string[]|undefined>;
const first=(value:Query[string])=>Array.isArray(value)?value[0]:value;
export default async function EventsPage({searchParams}:{searchParams:Promise<Query>}) {
  const query=await searchParams;
  const event=first(query.event);
  if(event)redirect('/checkout?event='+encodeURIComponent(event));
  // Server-render the requested filters so /events?period=all is not an empty
  // "upcoming" list for crawlers, previews and no-JS clients.
  // EventDiscovery validates each value against its allowed lists.
  const initialFilters=Object.fromEntries(['q','period','kind','eventCategory','layout'].flatMap(key=>{const value=first(query[key]);return value===undefined?[]:[[key,value.slice(0,200)]]}));
  // The Sponsor tile shows the top paid campaign targeting /events, or nothing.
  const [events, catalogue, sponsor] = await Promise.all([eventsFromDb(), readPublicEvents().catch(() => null), loadSponsorTile('/events').catch(() => null)]);
  return <>
    <JsonLd data={[events, breadcrumbFor('/events')].filter(Boolean)} />
    <div className="public-page"><EventDiscovery events={catalogue ?? []} initialCurrent={catalogue !== null} initialNow={requestTime()} initialFilters={initialFilters} sponsor={sponsor}/></div>
  </>;
}
