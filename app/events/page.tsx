import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { eventsFromDb, breadcrumbFor } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { redirect } from 'next/navigation';
import {EventDiscovery} from '@/ui/components/EventDiscovery';
import {readPublicEvents} from '@/lib/server/public-events';
import {requestTime} from '@/lib/server/request-time';

export const revalidate = 0;
export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return metadataForPathDynamic('/events');
}
export default async function EventsPage({searchParams}:{searchParams:Promise<{event?:string}>}) {
  const query=await searchParams;
  if(query.event)redirect('/checkout?event='+encodeURIComponent(query.event));
  const [events, catalogue] = await Promise.all([eventsFromDb(), readPublicEvents().catch(() => null)]);
  return <>
    <JsonLd data={[events, breadcrumbFor('/events')].filter(Boolean)} />
    <div className="public-page"><EventDiscovery events={catalogue ?? []} initialCurrent={catalogue !== null} initialNow={requestTime()}/></div>
  </>;
}
