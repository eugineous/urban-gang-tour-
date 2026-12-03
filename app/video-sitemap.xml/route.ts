import {SITE} from '@/lib/site';
import {byNewest, libraryVideos, youtubeEmbed, youtubeWatchUrl, type LibraryVideo} from '@/lib/shared/video-library';

export const dynamic = 'force-static';

const escapeXml = (value: string) => value.replace(/[<>&"']/g, char => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;'}[char]!));
const absolute = (path: string) => path.startsWith('https://') ? path : SITE.domain + path;

/** One entry per owned film on the gallery's videos view; YouTube episodes point at our watch page and embed URL. */
function entry(video: LibraryVideo): string {
  const s = video.source;
  const content = s.type === 'youtube' ? youtubeWatchUrl(s.id) : absolute(s.src);
  const player = s.type === 'youtube' ? `<video:player_loc>${escapeXml(youtubeEmbed(s.id).replace('autoplay=1&', ''))}</video:player_loc>` : '';
  const description = video.description || `${video.title}: an Urban Gang Tour film.`;
  return `<url><loc>${escapeXml(SITE.domain + '/gallery?type=videos')}</loc><video:video>`
    + `<video:thumbnail_loc>${escapeXml(absolute(video.poster))}</video:thumbnail_loc>`
    + `<video:title>${escapeXml(video.title)}</video:title>`
    + `<video:description>${escapeXml(description.slice(0, 2000))}</video:description>`
    + (s.type === 'youtube' ? player : `<video:content_loc>${escapeXml(content)}</video:content_loc>`)
    + (video.duration ? `<video:duration>${Math.max(1, Math.round(video.duration))}</video:duration>` : '')
    + `<video:publication_date>${video.date}T00:00:00+03:00</video:publication_date>`
    + `<video:family_friendly>yes</video:family_friendly><video:uploader info="${escapeXml(SITE.domain)}">Urban Gang Tour</video:uploader>`
    + `</video:video></url>`;
}

/** GET /video-sitemap.xml - public, every owned film the gallery shows. Listed in robots.txt. */
export function GET() {
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${byNewest(libraryVideos()).map(entry).join('')}</urlset>`;
  return new Response(body, {headers: {'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600'}});
}
