// One source of truth for every owned video the site shows: Urban Gang Tour
// YouTube uploads, the current media library, and the retired site films that
// were restored from git history (data/video-library.json). Admin-managed
// uploads and the owned Instagram archive are merged in at request time by the
// gallery page, through toLibraryVideo() helpers below.
//
// Ownership rule: only Urban Gang Tour / Eugine Micah / Lucy Ogunde channels
// and uploads. Nothing here may point at another person's video.
import library from '@/data/video-library.json';

export const VIDEO_CATEGORIES = ['Tour episodes', 'Urban News', 'Event films', 'Tour reels', 'Crew & hosts', 'Advertising', 'Instagram', 'Uploaded films'] as const;
export type VideoCategory = (typeof VIDEO_CATEGORIES)[number];

export type VideoSource =
  | {type: 'youtube'; id: string}
  | {type: 'file'; src: string}
  | {type: 'instagram'; src: string; permalink: string};

export type LibraryVideo = {
  id: string;
  title: string;
  description?: string;
  /** ISO date (YYYY-MM-DD) the video was first published by us. */
  date: string;
  source: VideoSource;
  /** Card poster: our own WebP, or i.ytimg.com for our own channel uploads. */
  poster: string;
  width: number;
  height: number;
  /** Seconds, when known. */
  duration: number | null;
  category: VideoCategory;
  /** /gallery/<slug> collection the film belongs to, if any. */
  collection?: string;
  /** Where the record came from (audit trail for the inventory). */
  origin: string;
  featured?: boolean;
};

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const LOCAL_PATH = /^\/(?:media-library|instagram-media|media)\/[A-Za-z0-9/_.-]+$/;

/** Type guard used by the tests and by the JSON loader. */
export function validLibraryVideo(value: unknown): value is LibraryVideo {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>, s = v.source as Record<string, unknown> | undefined;
  const sourceOk = !!s && (s.type === 'youtube' ? typeof s.id === 'string' && YOUTUBE_ID.test(s.id)
    : (s.type === 'file' || s.type === 'instagram') && typeof s.src === 'string' && LOCAL_PATH.test(s.src));
  return typeof v.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v.id) && typeof v.title === 'string' && v.title.length > 0 && v.title.length <= 160
    && typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date) && sourceOk
    && typeof v.poster === 'string' && (LOCAL_PATH.test(v.poster) || /^https:\/\/i\.ytimg\.com\/vi\/[A-Za-z0-9_-]{11}\/[a-z]+default\.jpg$/.test(v.poster))
    && Number.isSafeInteger(v.width) && Number(v.width) > 0 && Number.isSafeInteger(v.height) && Number(v.height) > 0
    && (v.duration === null || typeof v.duration === 'number' && v.duration > 0)
    && VIDEO_CATEGORIES.includes(v.category as VideoCategory);
}

const LIBRARY: readonly LibraryVideo[] = (library.videos as unknown[]).filter(validLibraryVideo);

/** Newest first; ties keep the curated JSON order. */
export function byNewest<T extends {date: string}>(rows: readonly T[]): T[] {
  return rows.map((row, index) => ({row, index})).sort((a, b) => b.row.date.localeCompare(a.row.date) || a.index - b.index).map(({row}) => row);
}

export function libraryVideos(): readonly LibraryVideo[] { return LIBRARY; }

export function featuredVideo(rows: readonly LibraryVideo[] = LIBRARY): LibraryVideo | undefined {
  return rows.find(video => video.featured) || byNewest(rows)[0];
}

/** Reels (portrait or square) use a 9:16 cocoon; everything else 16:9. */
export function isReel(video: Pick<LibraryVideo, 'width' | 'height'>): boolean { return video.height >= video.width; }

export function youtubeThumbnail(id: string, size: 'mq' | 'hq' = 'mq'): string {
  return `https://i.ytimg.com/vi/${id}/${size}default.jpg`;
}
export function youtubeEmbed(id: string): string {
  // Loaded only after a tap, so autoplay here never starts sound by itself.
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`;
}
export function youtubeWatchUrl(id: string): string { return `https://www.youtube.com/watch?v=${id}`; }

/** The page link a card opens without JavaScript. */
export function videoHref(video: Pick<LibraryVideo, 'source'>): string {
  const s = video.source;
  return s.type === 'youtube' ? youtubeWatchUrl(s.id) : s.src;
}

/** "1:05" style label; empty when unknown. */
export function durationLabel(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds), h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(s).padStart(2, '0');
}
/** ISO 8601 duration for schema.org, e.g. PT1M5S. */
export function isoDuration(seconds: number | null | undefined): string | undefined {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.round(seconds), m = Math.floor(total / 60), s = total % 60;
  return `PT${m ? m + 'M' : ''}${s || !m ? s + 'S' : ''}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "27 Jun 2026". Deterministic (no Intl) so server and browser render the same text. */
export function formatVideoDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/**
 * schema.org VideoObject for a card. Returns null unless the three fields
 * Google requires (name, thumbnailUrl, uploadDate) are all known.
 */
export function videoObjectJsonLd(video: LibraryVideo, domain: string): Record<string, unknown> | null {
  if (!video.title || !video.poster || !video.date) return null;
  const absolute = (url: string) => /^https:\/\//.test(url) ? url : domain + url;
  const s = video.source;
  const thumbnail = s.type === 'youtube' ? youtubeThumbnail(s.id, 'hq') : absolute(video.poster);
  return {
    '@type': 'VideoObject',
    name: video.title,
    description: video.description || `${video.title} — ${video.category}, Urban Gang Tour.`,
    thumbnailUrl: thumbnail,
    uploadDate: video.date,
    ...(isoDuration(video.duration) ? {duration: isoDuration(video.duration)} : {}),
    ...(s.type === 'youtube' ? {embedUrl: `https://www.youtube-nocookie.com/embed/${s.id}`, url: youtubeWatchUrl(s.id)} : {contentUrl: absolute(s.src)}),
    publisher: {'@type': 'Organization', name: 'Urban Gang Tour', url: domain},
  };
}

/** Where an old /watch link goes: the gallery's Videos view, on the same film. */
export function watchRedirectTarget(params: {clip?: string | string[]; managed?: string | string[]}): string {
  const clip = typeof params.clip === 'string' && /^[\w-]{1,120}$/.test(params.clip) ? params.clip : '';
  const managed = typeof params.managed === 'string' && /^\d{1,20}$/.test(params.managed) ? params.managed : '';
  return '/gallery?type=videos' + (clip ? '#video-' + clip : managed ? '#uploaded-film-' + managed : '');
}

export const GALLERY_TYPES =['all', 'videos', 'photos', 'events'] as const;
export type GalleryType = (typeof GALLERY_TYPES)[number];
export function galleryType(value: unknown): GalleryType {
  return typeof value === 'string' && (GALLERY_TYPES as readonly string[]).includes(value) ? value as GalleryType : 'all';
}
