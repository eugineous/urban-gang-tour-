import type { Metadata } from 'next';
import { ROUTES, SITE, routeByPath } from '@/lib/site';
import mediaLibrary from '@/ui/data/media-library.json';
import {isResizable} from '@/lib/img';
import {publicationInstant} from '@/lib/editorial-time';
import {publicImageUrl} from '@/lib/public-image-url';

/**
 * Site-wide robots directive (Google Discover and Top Stories). Rendered as a
 * raw <meta name="robots"> in the root layout, so it is present on every page
 * even where a page's own metadata sets or clears Next's `robots` field. A
 * noindex page still carries its own stricter tag; Google combines them.
 */
export const SITE_ROBOTS_CONTENT = 'max-image-preview:large';

/**
 * An instant as Nairobi wall time with an explicit +03:00 offset, for
 * NewsArticle datePublished/dateModified and the news sitemap. A legacy
 * day-only value is Nairobi midnight (the documented editorial fallback in
 * lib/editorial-time.ts); anything unparseable is returned unchanged rather
 * than replaced with an invented time.
 */
export function nairobiIso(value: string): string {
  let date: Date;
  try { date = publicationInstant(value); } catch {
    date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) return value;
  }
  return new Date(date.getTime() + 3 * 3600_000).toISOString().slice(0, 19) + '+03:00';
}

/** Google's three recommended article image aspect ratios, each 1200px wide. */
export const NEWS_IMAGE_CROPS = [
  { ratio: '16:9', width: 1200, height: 675 },
  { ratio: '4:3', width: 1200, height: 900 },
  { ratio: '1:1', width: 1200, height: 1200 },
] as const;

export type NewsImageCrop = { url: string; ratio?: (typeof NEWS_IMAGE_CROPS)[number]['ratio']; width?: number; height?: number };

/**
 * Crops of a story's own hero photo for NewsArticle `image` and og:image.
 * Same-origin uploads (/news/photos/, /media/admin-stories/) are cropped by
 * the Cloudflare edge resizer that already serves the site's images
 * (lib/img.ts, SITE.defaultOg): fit=cover with gravity=auto keeps the subject.
 * Stored heroes are 1600x900 (lib/server/story-artwork.ts), so the 1:1 crop
 * is enlarged slightly to reach 1200px. Anything the resizer cannot crop
 * (bundled /assets/ files, brief photo routes, other origins) returns the one
 * real image. No image returns [], never the site card: a story's image
 * metadata stays truthful.
 */
export function newsImageCrops(image: string | undefined): NewsImageCrop[] {
  const src = typeof image === 'string' ? image.trim() : '';
  if (!src) return [];
  if (isResizable(src) && !src.startsWith('/assets/') && !/[?#\s]/.test(src)) {
    const path = src.replace(/^\/+/, '');
    return NEWS_IMAGE_CROPS.map(({ ratio, width, height }) => ({
      url: `${SITE.domain}/cdn-cgi/image/width=${width},height=${height},fit=cover,gravity=auto,quality=82,format=jpeg/${path}`,
      ratio, width, height,
    }));
  }
  const url = discoveryImageUrl(src);
  return url ? [{ url }] : [];
}

/** og:image for a story: the 16:9 crop of its own hero, else its stored card, else the site card. */
export function storyOgImage(post: { image?: string; ogImage?: string }): { url: string; width?: number; height?: number } {
  const wide = newsImageCrops(post.image).find(crop => crop.ratio === '16:9');
  if (wide) return { url: wide.url, width: wide.width, height: wide.height };
  return { url: publicImageUrl(post.ogImage || post.image || '') };
}

/** Resolve actual public artwork without substituting a fabricated image. */
export function discoveryImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const url = new URL(raw.trim(), SITE.domain);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

// The same owned portraits appear on the presenter pages. A shared brand image
// remains an honest fallback elsewhere; unique URLs do not require fake images.
export const PRESENTER_DISCOVERY_IMAGES = Object.fromEntries([
  ['/author/eugine-micah', 'M230'], ['/author/lucy-ogunde', 'M228'],
].map(([path, id]) => [path, mediaLibrary.assets.find(asset => asset.id === id)?.src || SITE.defaultOg]));

// Build matching per-page titles, descriptions and canonical/social URLs from
// the central route table. Detail pages supply their own record-specific cards.
export function metadataForPath(path: string): Metadata {
  const r = routeByPath(path);
  if (!r) return {};
  const url = SITE.domain + (r.path === '/' ? '' : r.path);
  const og = discoveryImageUrl(r.og || PRESENTER_DISCOVERY_IMAGES[path]) || SITE.defaultOg;
  const noindex = r.path === '/admin';
  return {
    title: r.title,
    description: r.description,
    alternates: {
      canonical: url,
      // RSS autodiscovery on every page - feed readers and aggregators find
      // /feed.xml from any entry point, not just /news.
      types: { 'application/rss+xml': `${SITE.domain}/feed.xml` },
    },
    robots: noindex ? { index: false, follow: false } : undefined,
    openGraph: {
      type: 'website',
      siteName: SITE.name,
      title: r.title,
      description: r.description,
      url,
      images: [{ url: og, alt: r.title }],
      locale: 'en_KE',
    },
    twitter: {
      card: 'summary_large_image',
      title: r.title,
      description: r.description,
      images: [og],
    },
  };
}

export const ALL_PATHS = ROUTES.map((r) => r.path);

// Admin SEO overrides (settings key "seo:<path>") merged over the defaults.
export async function metadataForPathDynamic(path: string): Promise<Metadata> {
  const base = metadataForPath(path);
  try {
    const { q, hasDb } = await import('@/lib/server/db');
    const { cached } = await import('@/lib/server/microcache');
    if (hasDb()) {
      const rows = await cached('seo:' + path, 60_000, () => q(`SELECT value FROM settings WHERE key=$1`, ['seo:' + path]));
      const o = rows[0]?.value || {};
      // Settings are editable in the Control Room. Only accept strings here:
      // a malformed saved JSON value should never turn into an object in an
      // HTML metadata field, and every social card must describe the same
      // current page as its title and description.
      const title = typeof o.title === 'string' && o.title.trim() ? o.title.trim() : undefined;
      const description = typeof o.description === 'string' && o.description.trim() ? o.description.trim() : undefined;
      if (title || description) {
        return {
          ...base,
          title: title || base.title,
          description: description || base.description,
          openGraph: {
            ...(base.openGraph as any),
            title: title || (base.openGraph as any)?.title,
            description: description || (base.openGraph as any)?.description,
          },
          twitter: {
            ...(base.twitter as any),
            title: title || (base.twitter as any)?.title,
            description: description || (base.twitter as any)?.description,
          },
        };
      }
    }
  } catch { /* fall back to defaults */ }
  return base;
}
