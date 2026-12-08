import {SITE} from '@/lib/site';

/**
 * schema.org markup for every photograph and film we own (owner request,
 * 3 Dec 2026: every image and video carries structured data). Google reads
 * creator, creditText, copyrightNotice, license and acquireLicensePage for
 * image search; VideoObject needs name, thumbnailUrl and uploadDate.
 */
const ORG = {'@type': 'Organization', '@id': `${SITE.domain}/#org`, name: 'Urban Gang Tour', url: SITE.domain};
const absolute = (path: string) => /^https:\/\//.test(path) ? path : SITE.domain + (path.startsWith('/') ? path : '/' + path);
const LICENSE = {creator: ORG, creditText: 'Urban Gang Tour', copyrightHolder: ORG, copyrightNotice: '© Urban Gang Tour. All rights reserved.',
  license: `${SITE.domain}/terms`, acquireLicensePage: `${SITE.domain}/contact-us`};

export type OwnedImage = {src: string; caption?: string; width?: number; height?: number; date?: string};
export type OwnedVideo = {src: string; poster: string; name: string; description?: string; width?: number; height?: number; duration?: number | null; date?: string};

export function imageObject(image: OwnedImage, pageUrl?: string): Record<string, unknown> {
  return {'@type': 'ImageObject', contentUrl: absolute(image.src), url: absolute(image.src), ...(image.caption ? {caption: image.caption, name: image.caption} : {}),
    ...(image.width && image.height ? {width: image.width, height: image.height} : {}), ...(image.date ? {datePublished: image.date} : {}),
    ...(pageUrl ? {mainEntityOfPage: pageUrl} : {}), representativeOfPage: false, ...LICENSE};
}

const isoDuration = (seconds: number) => {const s = Math.max(1, Math.round(seconds)); return `PT${Math.floor(s / 60) ? Math.floor(s / 60) + 'M' : ''}${s % 60 || s < 60 ? (s % 60) + 'S' : ''}`;};
export function videoObject(video: OwnedVideo, pageUrl?: string, fallbackDate = '2026-05-13'): Record<string, unknown> {
  return {'@type': 'VideoObject', name: video.name, description: video.description || `${video.name}: an Urban Gang Tour film.`,
    thumbnailUrl: [absolute(video.poster)], contentUrl: absolute(video.src), uploadDate: (video.date || fallbackDate) + 'T00:00:00+03:00',
    ...(video.duration ? {duration: isoDuration(video.duration)} : {}), ...(video.width && video.height ? {width: video.width, height: video.height} : {}),
    ...(pageUrl ? {mainEntityOfPage: pageUrl} : {}), publisher: ORG, creator: ORG, copyrightHolder: ORG, copyrightNotice: LICENSE.copyrightNotice};
}

/** An album page: every photo as an ImageObject and every film as a VideoObject. */
export function galleryJsonLd(input: {name: string; description?: string; url: string; images: OwnedImage[]; videos?: OwnedVideo[]}): Record<string, unknown> {
  return {'@context': 'https://schema.org', '@type': 'ImageGallery', name: input.name, ...(input.description ? {description: input.description} : {}), url: input.url,
    publisher: ORG, image: input.images.map(image => imageObject(image, input.url)), ...(input.videos?.length ? {video: input.videos.map(video => videoObject(video, input.url))} : {})};
}
