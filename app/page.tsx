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

// Release 2 front: hosts + headline event, Urban News, events rail, merch,
// newsletter/app. Server-rendered so every section is in the first HTML.
export default async function Page() {
  return (
    <>
      <JsonLd data={structuredDataForPath(PATH)} />
      <HomeFront newsMode={urbanNewsEnabled()} />
    </>
  );
}
