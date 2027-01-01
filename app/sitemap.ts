import {programmePaths} from '@/lib/programmes';
import type { MetadataRoute } from 'next';
import publicDesignRoutes from '@/data/public-page-routes.json';
import { ROUTES, SITE } from '@/lib/site';
import { hasDb, q } from '@/lib/server/db';
import { PUBLIC_EVENT_STATUSES } from '@/lib/server/event-lifecycle';
import {publicPartnerDetails} from '@/lib/partner-events';
import {retiredColorBlastIds} from '@/data/official-merch';
import {GALLERY_COLLECTIONS} from '@/data/gallery-collections';
import {WELCOME_LANGUAGES} from '@/lib/welcome-languages';

// Product and ticket URLs are owner-managed database records. The sitemap
// must read them at request time instead of capturing a build-time snapshot.
export const dynamic = 'force-dynamic';

// Tag-based revalidation: when admin publishes a new post or event, call
// revalidateTag('sitemap') to flush the cached sitemap response immediately.
// revalidate=0 means "never cache between requests", but the tag still lets
// an on-demand flush from the admin pipeline skip even the SSG grace period.
export const revalidate = 0;

function modifiedAt(value: unknown): Date | undefined {
  if (typeof value !== 'string' && !(value instanceof Date)) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

// List current destinations only, including approved gallery pages.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Google only uses lastmod when it is consistently accurate. Static route
  // definitions do not expose a source-of-truth modification timestamp, so
  // omit it rather than claiming every page changed whenever the sitemap was
  // requested. Database-owned records below retain their real updated_at.
  const pages = ROUTES.filter((r) => !['/admin','/account','/the-gang','/shop/available'].includes(r.path)).map((r) => ({
    url: SITE.domain + (r.path === '/' ? '' : r.path),
    changeFrequency: r.changefreq,
    priority: r.priority,
  }));

  pages.push({url:SITE.domain+'/watch',changeFrequency:'weekly',priority:0.6});
  const authors = ['eugine-micah', 'lucy-ogunde'].map((slug) => ({
    url: `${SITE.domain}/author/${slug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.5,
  }));

  // Each active product has a canonical purchase page. Product markup belongs
  // on these single-product URLs, not on the catalogue listing.
  let products: MetadataRoute.Sitemap = [];
  if (hasDb()) {
    try {
      const rows = await q<{ id: string; updated_at: string }>(
        `SELECT id, updated_at::text AS updated_at FROM products
         WHERE active AND NOT (id = ANY($1::text[])) ORDER BY id`,
        [retiredColorBlastIds],
      );
      products = rows.map((product) => ({
        url: `${SITE.domain}/shop/${encodeURIComponent(product.id)}`,
        lastModified: modifiedAt(product.updated_at),
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      }));
    } catch {
      products = [];
    }
  }

  // Event rich results need one canonical URL for each real ticketed event.
  // Only active, indexable lifecycle states are exposed here; completed
  // ticket-holder pages can still render by URL without becoming discovery
  // inventory.
  // A transient DB issue leaves the established sitemap intact.
  let ticketedEvents: MetadataRoute.Sitemap = [];
  if (hasDb()) {
    try {
      const rows = await q<{ slug: string; kind:string; partner_details:unknown; updated_at: string }>(
        `SELECT slug,kind,to_jsonb(tour_events)->'partner_details' AS partner_details, updated_at::text AS updated_at FROM tour_events
         WHERE kind IN ('ticketed','partner','school','past') AND status=ANY($1)
           AND slug != ''
         ORDER BY event_date ASC`,
        [[...PUBLIC_EVENT_STATUSES]]
      );
      ticketedEvents = rows.filter(event=>event.kind!=='partner'||publicPartnerDetails(event.partner_details)).map((event) => ({
        url: `${SITE.domain}/events/${encodeURIComponent(event.slug)}`,
        lastModified: modifiedAt(event.updated_at),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      }));
    } catch {
      ticketedEvents = [];
    }
  }

  const actualGalleryPaths=GALLERY_COLLECTIONS.map(c=>'/gallery/'+c.slug);
  const newPages = [...programmePaths,...actualGalleryPaths,...publicDesignRoutes.filter(path=>!['/the-gang','/editorial-policy','/corrections','/ownership','/gallery/school-gathirimu','/gallery/school-mlolongo-mixed'].includes(path)),'/ticketing','/app',...Object.keys(WELCOME_LANGUAGES).map(code=>'/welcome/'+code)].map(path=>({url:SITE.domain+(path==='/'?'':path),changeFrequency:'monthly' as const,priority:0.6}));
  // Keep redirecting directory aliases out of discovery; the actual destinations remain.
  // The Worker also filters this set for retained older builds.
  const aliases=new Set(['/the-gang','/gang','/shop/available','/experience','/tour','/clients','/work-with-us','/apply','/contact','/contact-us','/portfolio','/tour-stops','/support']);
  const retired=/^\/(?:news|urban-news|newsroom|jobs|careers|blog|for-you|news-preferences|editorial-policy|corrections|ownership|explore|advertise|gallery\/urban-news)(?:\/|$)/;
  return [...new Map([...pages,...authors,...products,...ticketedEvents,...newPages].filter(page=>{const path=new URL(page.url).pathname.replace(/\/$/,'')||'/';return !retired.test(path)&&!aliases.has(path)}).map(page=>[page.url,page])).values()];
}
