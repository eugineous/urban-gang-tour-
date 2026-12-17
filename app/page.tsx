import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import HomeFront from '@/app/_components/HomeFront';

import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';

const PATH = '/';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return metadataForPathDynamic(PATH);
}

// The public front connects the programme hubs to existing news and commerce.

export default async function Page() {
  return (
    <>
      <JsonLd data={structuredDataForPath(PATH)} />
      <HomeFront newsMode={urbanNewsEnabled()} />
    </>
  );
}
