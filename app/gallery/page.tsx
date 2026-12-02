import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { SITE } from '@/lib/site';
import PublishedGallery from '@/app/_components/PublishedGallery';
import { GALLERY_COLLECTIONS } from '@/data/gallery-collections';
import { GalleryIndex } from '@/ui/components/GalleryCollections';
import { instagramCollections } from './instagram-collections';

const PATH = '/gallery';

export const revalidate = 0;

export async function generateMetadata(): Promise<Metadata> {
  return metadataForPathDynamic(PATH);
}

export default async function Page() {
  const extra = await instagramCollections();
  return (
    <>
      <JsonLd data={[
        ...structuredDataForPath(PATH),
        {
          '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Urban Gang Tour gallery', url: `${SITE.domain}${PATH}`,
          hasPart: GALLERY_COLLECTIONS.map(collection => ({
            '@type': 'ImageGallery', name: collection.title, url: `${SITE.domain}/gallery/${collection.slug}`,
            image: `${SITE.domain}${collection.cover.src}`,
          })),
        },
      ]} />
      <div className="public-page">
        <GalleryIndex extra={extra} />
        <PublishedGallery />
      </div>
    </>
  );
}
