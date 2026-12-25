import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import HomeFront from '@/app/_components/HomeFront';


const PATH = '/';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return metadataForPathDynamic(PATH);
}


export default async function Page() {
  return (
    <>
      <JsonLd data={structuredDataForPath(PATH)} />
      <HomeFront />
    </>
  );
}
