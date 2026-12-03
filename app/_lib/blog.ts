import {blockedNewsMaterial,cleanNewsParagraph,cleanNewsText,newsByline,realNewsImage,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';
import { SITE } from '@/lib/site';
import {publicImageUrl} from '@/lib/public-image-url';
import { cached } from '@/lib/server/microcache';
import { q, hasDb } from '@/lib/server/db';
import { NEWSORG } from './jsonld';
import { nairobiIso, storyImageCrops } from './seo';
import {getPublicPostSelect,getPublicPostSummarySelect} from '@/lib/server/editorial-publication';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import type {PublicNewsSource,NewsVerification} from '@/lib/shared/urban-news';

export type BlogPost = {
  slug: string;
  headline: string;
  datePublished: string;
  dateModified: string;
  section: string;
  image: string;
  description: string;
  body: string[];
  author?:string;
  schemaType?:'BlogPosting'|'NewsArticle';
  imageAlt?:string;
  imageCaption?:string;
  imageIllustration?:boolean;
  ogImage?:string;
  disclosure?:string;
  newsSources?:PublicNewsSource[];
  newsVerification?:NewsVerification;
  newsCorrection?:string;
  newsRevision?:number;
  newsCountry?:string;
};

export type BlogPostSummary = Pick<BlogPost,'slug'|'headline'|'datePublished'|'section'|'image'|'description'|'imageAlt'|'newsCountry'|'newsVerification'>;
type BlogPostSummaryRow = {
  slug:string;headline:string;date:string|Date;publication_time?:string|null;
  section?:string|null;image?:string|null;dek?:string|null;public_asset?:{alt?:string}|null;
  public_country?:string|null;public_verification?:NewsVerification|null;
};

// PostgreSQL DATE values may arrive as Dates; preserve the existing ISO day.
const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
function postSummary(r: BlogPostSummaryRow): BlogPostSummary {
  return {
    slug:r.slug,headline:cleanNewsText(r.headline),
    datePublished:r.publication_time ? new Date(r.publication_time).toISOString() : iso(r.date),
    section:cleanNewsText(r.section) || 'News',image:urbanNewsEnabled()?realNewsImage(r.image??undefined):r.image||'/assets/poster.png',description:cleanNewsText(r.dek),
    imageAlt:r.public_asset?.alt?cleanNewsText(r.public_asset.alt):undefined,
    ...(r.public_country?{newsCountry:r.public_country}:{}),...(r.public_verification?{newsVerification:r.public_verification}:{}),
  };
}

/** Public card fields only; eligibility, freshness and failure policy match full reads. */
export async function getBlogPostSummaries(throwOnError=false): Promise<BlogPostSummary[]> {
  try {
    if (hasDb()) {
      const key='blog-published-post-summaries'+(urbanNewsEnabled()?':urban-news':'');
      const sql=getPublicPostSummarySelect();
      const rows = await cached(key, 1_000, () => q<BlogPostSummaryRow>(sql), false);
      return rows.filter(row=>!urbanNewsEnabled()||!blockedNewsMaterial(row.headline,row.dek??undefined)).map(postSummary);
    }
  } catch(error) { if(throwOnError)throw error; }
  return [];
}

// DB-backed posts, edited and published through the Control Room. A missing
// database or an empty newsroom is an honest empty feed, never a prewritten
// article presented as a current report.
export async function getBlogPosts(throwOnError=false): Promise<BlogPost[]> {
  try {
    if (hasDb()) {
      // Match the public feed and the editor's Nairobi publication day, not
      // the database session's timezone. Stable slug order for date ties.
      // Coalesce bursts for one second, never serve stale approved/retracted
      // snapshots during an outage. Public HTML/XML have no outer story cache.
      const key='blog-published-posts'+(urbanNewsEnabled()?':urban-news':'');
      const sql=getPublicPostSelect();
      const rows = await cached(key, 1_000, () => q(sql), false);
      if (rows.length) {
        return rows.filter((row)=>!urbanNewsEnabled()||!blockedNewsMaterial(row.headline,row.dek,...(Array.isArray(row.body)?row.body:[]))).map((r: any) => ({
          ...postSummary(r),
          dateModified: r.modification_time||r.updated_at ? new Date(Math.max(new Date(r.modification_time||r.updated_at).getTime(),r.publication_time?new Date(r.publication_time).getTime():0)).toISOString() : iso(r.date),
          body: Array.isArray(r.body) ? r.body.map(cleanNewsParagraph).filter(Boolean) : [],
          author:r.author||undefined,schemaType:r.schema_type||'NewsArticle',
          imageCaption:r.public_asset?.caption?cleanNewsText(r.public_asset.caption):undefined,imageIllustration:r.public_asset?.illustration===true,ogImage:r.public_asset?.og,disclosure:r.disclosure||undefined,
          ...(r.public_revision?{newsSources:Array.isArray(r.public_sources)?r.public_sources:[],newsVerification:r.public_verification,newsCorrection:r.public_correction||undefined,newsRevision:Number(r.public_revision)}:{}),
        }));
      }
    }
  } catch(error) { if(throwOnError)throw error; /* no stale approvals on failure */ }
  return [];
}

export async function getBlogPost(slug: string): Promise<BlogPost | undefined> {
  return (await getBlogPosts()).find((p) => p.slug === slug);
}

/** The full Urban News publisher node (same @id as /news), so an article page resolves its name and logo on its own. */
export function newsPublisher(): Record<string, unknown> {
  const { '@context': _context, ...org } = NEWSORG as Record<string, unknown>;
  return org;
}

/**
 * Public profiles for the two Urban News hosts, used as Person.sameAs on
 * article authors. Empty until the owner supplies each host's own verified
 * profile URLs: the brand's social accounts are the organisation's, not the
 * person's, and are never substituted here.
 */
export const NEWS_AUTHOR_SAME_AS: Record<NewsAuthorSlug, readonly string[]> = {
  'eugine-micah': [],
  'lucy-ogunde': [],
};

/** schema.org Person for a story's byline (name only, never "By …"), linking to the host's author page. */
export function newsAuthorJsonLd(story: Parameters<typeof newsByline>[0]) {
  const byline = newsByline(story);
  const sameAs = NEWS_AUTHOR_SAME_AS[byline.slug] ?? [];
  return [{ '@type': 'Person', name: byline.name, url: SITE.domain + byline.href, ...(sameAs.length ? { sameAs } : {}) }];
}

export function articleJsonLd(post: BlogPost) {
  const url = `${SITE.domain}/news/${post.slug}`;
  const images = storyImageCrops(post).map(crop => crop.url);
  return {
    '@context': 'https://schema.org',
    '@type': post.schemaType||'NewsArticle',
    // Exactly the page's H1 (app/news/[slug]/page.tsx renders post.headline).
    headline: post.headline,
    datePublished: nairobiIso(post.datePublished),
    dateModified: nairobiIso(post.dateModified),
    articleSection: post.section,
    // Documentary image metadata stays truthful: the event poster is never
    // claimed as the story's photo. Three crops (16:9, 4:3, 1:1) of the
    // story's own hero when the edge resizer can crop it; a story without a
    // photo carries its Urban News card (a labelled first-party graphic,
    // shown on the page too) so Top Stories and Discover have an image.
    ...(images.length?{image:images}:{}),
    description: post.description,
    articleBody: post.body.join('\n\n'),
    isAccessibleForFree: true,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    // Only the two Urban News hosts are ever named as authors (owner rule). A
    // compiled story carries the deterministic host byline from newsByline().
    author: newsAuthorJsonLd(post),
    publisher: newsPublisher(),
    ...(post.newsSources?.length?{citation:post.newsSources.map(source=>({'@type':'CreativeWork',url:source.url,name:source.title,publisher:{'@type':'Organization',name:source.publisher},...(source.publishedAt?{datePublished:source.publishedAt}:{})}))}:{}),
  };
}
