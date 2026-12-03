import type { ExtraCollection } from '@/ui/components/GalleryCollections';
import { instagramCatalog } from '@/lib/instagram-archive';
import { readPublicInstagramArchive } from '@/lib/server/instagram-archive';

/**
 * How long the /gallery render waits for the GitHub-hosted Instagram index.
 * The owned collections never depend on it: a slow or failed fetch only drops
 * the Instagram cards for this request, and the fetch keeps filling cached()
 * in the background so the next visitor gets them.
 */
export const INSTAGRAM_WAIT_MS = 1200;
const TIMED_OUT = Symbol('instagram-timeout');

/** Published Instagram imports keep their /gallery/instagram-* collections listed. */
export async function instagramCollections(waitMs = INSTAGRAM_WAIT_MS): Promise<ExtraCollection[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), waitMs); });
  try {
    const fetching = readPublicInstagramArchive();
    fetching.catch(() => undefined); // a late rejection after the timeout must not go unhandled
    const archive = await Promise.race([fetching, timeout]);
    if (archive === TIMED_OUT) return [];
    const { media, collections } = instagramCatalog(archive);
    return collections.flatMap(collection => {
      const cover = media.find(item => item.id === collection.coverId);
      const items = media.filter(item => item.collection === collection.slug);
      if (!cover) return [];
      const src = cover.kind === 'video' ? cover.poster || '/assets/ugt-logo.png' : cover.src;
      return [{
        slug: collection.slug, title: collection.title, category: collection.category,
        photos: items.filter(item => item.kind !== 'video').length, films: items.filter(item => item.kind === 'video').length,
        cover: { id: cover.id, src, display: src, srcSet: '', width: cover.width, height: cover.height, alt: collection.title, caption: collection.title, kind: 'photograph', objectPosition: '50% 50%' },
      }];
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
