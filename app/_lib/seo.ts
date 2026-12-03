import type { Metadata } from 'next';
import { ROUTES, SITE, routeByPath } from '@/lib/site';
import mediaLibrary from '@/ui/data/media-library.json';
import {isResizable} from '@/lib/img';
import {publicationInstant} from '@/lib/editorial-time';
import {publicImageUrl} from '@/lib/public-image-url';
import {editionFor} from '@/lib/shared/news-preferences';
import {isPlaceholderImage} from '@/lib/shared/urban-news-editing';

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
 * than replaced with an invented time. Fractional seconds are dropped (the
 * newsroom feed writes microseconds, e.g. 08:14:22.220618+03:00), which
 * Google's article dates do not need.
 */
export function nairobiIso(value: string): string {
  if (typeof value !== 'string') return value;
  // Microsecond precision is not part of ECMAScript's date format; keep ms.
  const input = value.trim().replace(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3})\d+/, '$1');
  let date: Date;
  try { date = publicationInstant(input); } catch {
    date = new Date(input);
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
  const src = storyOwnImage(image);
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

/**
 * A story's own image path, or '' when it has none. The site's brand art
 * (the portrait event poster, placeholders, the retired chart illustration)
 * is never a story's image: legacy reads fall back to /assets/poster.png.
 */
export function storyOwnImage(image: string | undefined): string {
  const src = typeof image === 'string' ? image.trim() : '';
  return src && !isPlaceholderImage(src.split(/[?#]/)[0]) ? src : '';
}

/**
 * Urban News story cards (public/news-cards/, made by
 * scripts/make-news-cards.mjs): first-party graphics with the Urban News
 * wordmark and an abstract motif, for stories with no photo of their own.
 * They are labelled graphics, never presented as a photo of the story, and
 * carry no third-party names, artwork or logos. Each card has the three
 * aspect ratios Google asks for, every one at least 1200px wide. The version
 * is in the filename so a redesign never serves a stale cached copy.
 */
export const NEWS_CARD_VERSION = 1;
export const NEWS_CARD_KINDS = ['chart', 'brief', 'kenya', 'east-africa', 'global'] as const;
export type NewsCardKind = (typeof NEWS_CARD_KINDS)[number];
export const NEWS_CARD_CROPS = [
  { ratio: '16:9', file: '16x9', width: 1600, height: 900 },
  { ratio: '4:3', file: '4x3', width: 1600, height: 1200 },
  { ratio: '1:1', file: '1x1', width: 1200, height: 1200 },
] as const;
const NEWS_CARD_ALT: Record<NewsCardKind, string> = {
  chart: 'Urban News chart graphic',
  brief: 'Urban News daily brief graphic',
  kenya: 'Urban News Kenya edition graphic',
  'east-africa': 'Urban News East Africa edition graphic',
  global: 'Urban News Global edition graphic',
};
const EDITION_CARD: Record<string, NewsCardKind> = { ke: 'kenya', ea: 'east-africa', global: 'global' };

/** Site-relative path of one card crop, e.g. /news-cards/chart-v1-16x9.jpg. */
export function newsCardPath(kind: NewsCardKind, ratio: NewsImageCrop['ratio'] = '16:9'): string {
  const crop = NEWS_CARD_CROPS.find(item => item.ratio === ratio) ?? NEWS_CARD_CROPS[0];
  return `/news-cards/${kind}-v${NEWS_CARD_VERSION}-${crop.file}.jpg`;
}

/**
 * The smaller 16:9 on-page variant (800x450), a srcset candidate for the
 * story cover on phones. Never used as a NewsArticle or og image.
 */
export const NEWS_CARD_SMALL = { ratio: '16:9', file: '16x9-800', width: 800, height: 450 } as const;
export function newsCardSmallPath(kind: NewsCardKind): string {
  return `/news-cards/${kind}-v${NEWS_CARD_VERSION}-${NEWS_CARD_SMALL.file}.jpg`;
}

/** The card's 16:9, 4:3 and 1:1 crops as absolute URLs with their sizes. */
export function newsCardCrops(kind: NewsCardKind): NewsImageCrop[] {
  return NEWS_CARD_CROPS.map(({ ratio, width, height }) => ({ url: SITE.domain + newsCardPath(kind, ratio), ratio, width, height }));
}

export function newsCardAlt(kind: NewsCardKind): string {
  return NEWS_CARD_ALT[kind];
}

type CardStory = {
  slug?: string;
  headline?: string;
  newsSources?: readonly { id?: string }[];
  newsCountry?: string;
  /** A newsroom brief route (/news/brief/<day>/<id>). */
  brief?: boolean;
};

/**
 * Automated chart briefs: the chart publisher stamps the source id
 * 'chart-track' and a slug ending -<market>-apple-music-chart-<8 hex>
 * (lib/server/urban-news-store.ts chartSlug); older ones keep the headline
 * pattern "… No. 4 on … chart".
 */
export function isChartStory(story: CardStory): boolean {
  if (story.newsSources?.some(source => source?.id === 'chart-track')) return true;
  if (typeof story.slug === 'string' && /(?:^|-)no-\d{1,3}-[a-z]{2}-[a-z-]*chart-[0-9a-f]{8}$/.test(story.slug)) return true;
  return typeof story.headline === 'string' && /\bNo\.\s?\d{1,3}\b[^.]*\bchart\b/i.test(story.headline);
}

/** Which card stands in for a story without its own image: chart, else the brief or edition card. */
export function newsCardKind(story: CardStory): NewsCardKind {
  if (isChartStory(story)) return 'chart';
  if (story.brief || !story.newsCountry) return 'brief';
  return EDITION_CARD[editionFor(story.newsCountry)] ?? 'brief';
}

/**
 * NewsArticle `image` crops: the story's own hero (three crops when the
 * resizer can crop it, else the one real image), otherwise its card's crops.
 */
export function storyImageCrops(post: CardStory & { image?: string }): NewsImageCrop[] {
  const own = newsImageCrops(post.image);
  return own.length ? own : newsCardCrops(newsCardKind(post));
}

/**
 * og:image for a story: the 16:9 crop of its own hero, else its stored card,
 * else its own real image, else the Urban News card's 16:9 crop. Never the
 * portrait event poster.
 */
export function storyOgImage(post: CardStory & { image?: string; ogImage?: string }): { url: string; width?: number; height?: number } {
  const own = newsImageCrops(post.image);
  const wide = own.find(crop => crop.ratio === '16:9');
  if (wide) return { url: wide.url, width: wide.width, height: wide.height };
  const stored = storyOwnImage(post.ogImage);
  if (stored) return { url: publicImageUrl(stored) };
  if (own.length) return { url: own[0].url };
  const card = newsCardCrops(newsCardKind(post))[0];
  return { url: card.url, width: card.width, height: card.height };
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
