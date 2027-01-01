import type { ExtraCollection } from '@/ui/components/GalleryCollections';
import { instagramCatalog } from '@/lib/instagram-archive';
import { publishedInstagramAssets } from '@/lib/instagram-public.mjs';
import { readPublicInstagramArchive } from '@/lib/server/instagram-archive';
import {galleryRelease,privateGalleryProjection} from '@/lib/server/gallery-renderer-projection';
import type { LibraryVideo } from '@/lib/shared/video-library';

/**
 * How long the /gallery render waits for the GitHub-hosted Instagram index.
 * The owned collections never depend on it: a slow or failed fetch only drops
 * the Instagram cards for this request, and the fetch keeps filling cached()
 * in the background so the next visitor gets them.
 */
export const INSTAGRAM_WAIT_MS = 1200;
const TIMED_OUT = Symbol('instagram-timeout');

export type InstagramGallery = { collections: ExtraCollection[]; videos: LibraryVideo[] };
const EMPTY: InstagramGallery = { collections: [], videos: [] };

/** The owned urban_newsgang archive as gallery collections plus playable reels. */
export async function instagramGallery(waitMs = INSTAGRAM_WAIT_MS): Promise<InstagramGallery> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), waitMs); });
  try {
    const fetching = galleryRelease?Promise.resolve(privateGalleryProjection().instagram):readPublicInstagramArchive();
    fetching.catch(() => undefined); // a late rejection after the timeout must not go unhandled
    const archive = await Promise.race([fetching, timeout]);
    if (archive === TIMED_OUT || !archive) return EMPTY;
    const { media, collections } = instagramCatalog(archive);
    const extra = collections.flatMap(collection => {
      const cover = media.find(item => item.id === collection.coverId);
      const items = media.filter(item => item.collection === collection.slug);
      if (!cover) return [];
      const src = cover.kind === 'video' ? cover.poster || '/assets/ugt-logo.png' : cover.src;
      return [{
        slug: collection.slug, title: collection.title, category: collection.category,
        images:items.filter(item=>item.kind==='photograph').map(item=>({id:item.id,src:item.src,display:item.src,srcSet:'',width:item.width,height:item.height,alt:item.title||collection.title,caption:item.title||collection.title,kind:'photograph' as const,objectPosition:'50% 50%'})),
        photos: items.filter(item => item.kind !== 'video').length, films: items.filter(item => item.kind === 'video').length,
        cover: { id: cover.id, src, display: src, srcSet: '', width: cover.width, height: cover.height, alt: collection.title, caption: collection.title, kind: 'photograph' as const, objectPosition: '50% 50%' },
      }];
    });
    // Only published, general-audience videos that have their own poster.
    const videos = publishedInstagramAssets(archive).flatMap((asset): LibraryVideo[] => {
      if (asset.kind !== 'video' || !asset.poster) return [];
      const date = typeof asset.timestamp === 'string' && /^\d{4}-\d{2}-\d{2}/.test(asset.timestamp) ? asset.timestamp.slice(0, 10) : null;
      if (!date) return [];
      const title = asset.caption.split('\n')[0].trim().slice(0, 120) || 'Urban Gang Tour on Instagram';
      return [{
        id: asset.id, title, description: asset.caption.slice(0, 300), date,
        source: { type: 'instagram', src: '/instagram-media/' + asset.id, permalink: asset.permalink },
        poster: '/instagram-media/' + asset.poster.id, width: asset.width, height: asset.height,
        duration: typeof asset.duration === 'number' ? asset.duration : null, category: 'Instagram', origin: 'instagram-archive',
        collection: 'instagram-' + asset.postId,
      }];
    });
    return { collections: extra, videos };
  } catch {
    return EMPTY;
  } finally {
    clearTimeout(timer);
  }
}

/** Published Instagram imports keep their /gallery/instagram-* collections listed. */
export async function instagramCollections(waitMs = INSTAGRAM_WAIT_MS): Promise<ExtraCollection[]> {
  return (await instagramGallery(waitMs)).collections;
}
