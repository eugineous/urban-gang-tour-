import {correctPublicEdition} from './news-errata';
import {blockedNewsMaterial,cleanNewsParagraph,cleanNewsText,newsByline,realNewsImage,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';
import { SITE } from '@/lib/site';
import {publicImageUrl} from '@/lib/public-image-url';
import { cached } from '@/lib/server/microcache';
import { q, hasDb } from '@/lib/server/db';
import { NEWSORG } from './jsonld';
import { nairobiIso, storyImageCrops } from './seo';
import {getNewsListSelect,getPublicPostSelect,getPublicPostSummarySelect} from '@/lib/server/editorial-publication';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {NEWS_STORY_TYPES,validSourceImage,type NewsStoryContext,type PublicNewsSource,type NewsVerification} from '@/lib/shared/urban-news';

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
  /** C3 story context (why it matters, quick facts, chart box, related slugs, supersededBy), when the snapshot has any. */
  context?:NewsStoryContext;
};

export type BlogPostSummary = Pick<BlogPost,'slug'|'headline'|'datePublished'|'section'|'image'|'description'|'imageAlt'|'newsCountry'|'newsVerification'>;
type BlogPostSummaryRow = {
  slug:string;headline:string;date:string|Date;modification_time?:string|null;publication_time?:string|null;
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
      return rows.filter(row=>!urbanNewsEnabled()||!blockedNewsMaterial(row.headline,row.dek??undefined)).map(row=>correctPublicEdition(postSummary(row),row.modification_time));
    }
  } catch(error) { if(throwOnError)throw error; }
  return [];
}

const text=(value:unknown,max=600)=>typeof value==='string'?cleanNewsText(value).slice(0,max):'';
const textList=(value:unknown,limit=8)=>Array.isArray(value)?value.map(item=>text(item,400)).filter(Boolean).slice(0,limit):[];
const SLUG=/^[a-z0-9][a-z0-9-]{0,180}$/;
const position=(value:unknown)=>typeof value==='number'&&Number.isInteger(value)&&value>0&&value<=500?value:undefined;

/**
 * The C3 context of a public snapshot, shape-checked before it is rendered.
 * Unknown keys and malformed values are dropped; an empty result is undefined.
 */
export function publicStoryContext(raw:unknown):NewsStoryContext|undefined{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return undefined;
  const value=raw as Record<string,unknown>,out:NewsStoryContext={};
  if(typeof value.eventKey==='string'&&/^[a-z]+\|/.test(value.eventKey)&&value.eventKey.length<=400)out.eventKey=value.eventKey;
  if(text(value.whyItMatters))out.whyItMatters=text(value.whyItMatters);
  if(text(value.kenyaAngle))out.kenyaAngle=text(value.kenyaAngle);
  if(NEWS_STORY_TYPES.includes(value.storyType as never))out.storyType=value.storyType as NewsStoryContext['storyType'];
  if(typeof value.supersededBy==='string'&&SLUG.test(value.supersededBy))out.supersededBy=value.supersededBy;
  const related=Array.isArray(value.relatedSlugs)?value.relatedSlugs.filter((slug):slug is string=>typeof slug==='string'&&SLUG.test(slug)).slice(0,8):[];
  if(related.length)out.relatedSlugs=related;
  const facts=Array.isArray(value.quickFacts)?value.quickFacts.flatMap(fact=>{
    const row=fact&&typeof fact==='object'?fact as Record<string,unknown>:{};
    const label=text(row.label,80),factValue=text(row.value,240),sourceId=typeof row.sourceId==='string'?row.sourceId.slice(0,200):'';
    return label&&factValue&&sourceId?[{label,value:factValue,sourceId}]:[];
  }).slice(0,8):[];
  if(facts.length)out.quickFacts=facts;
  const known=textList(value.whatWeKnow),open=textList(value.whatWeDontKnow);
  if(validSourceImage(value.sourceImage))out.sourceImage={url:value.sourceImage.url,credit:cleanNewsText(value.sourceImage.credit).slice(0,80),sourceUrl:value.sourceImage.sourceUrl};
  if(known.length)out.whatWeKnow=known;
  if(open.length)out.whatWeDontKnow=open;
  const chart=value.chart&&typeof value.chart==='object'?value.chart as Record<string,unknown>:null;
  const market=chart&&typeof chart.market==='string'&&/^[A-Z]{2}$/.test(chart.market)?chart.market:'';
  if(chart&&market&&position(chart.position)&&position(chart.peak)){
    const others=Array.isArray(chart.otherMarkets)?chart.otherMarkets.flatMap(row=>{
      const item=row&&typeof row==='object'?row as Record<string,unknown>:{};
      return typeof item.market==='string'&&/^[A-Z]{2}$/.test(item.market)&&position(item.position)?[{market:item.market,position:item.position as number}]:[];
    }).slice(0,8):[];
    out.chart={market,position:chart.position as number,peak:chart.peak as number,daysOn:typeof chart.daysOn==='number'&&chart.daysOn>=0&&chart.daysOn<10_000?Math.floor(chart.daysOn):0,otherMarkets:others,...(position(chart.previous)?{previous:chart.previous as number}:{})};
  }
  return Object.keys(out).length?out:undefined;
}

const listPosts=new WeakMap<object,BlogPost[]>();
export type BlogPostReadOptions={
  /**
   * List views (fronts, Latest, Read next): at most NEWS_LIST_LIMIT newest
   * public snapshots without manuscripts (`body` is []). Urban News mode only;
   * otherwise the full read is returned.
   */
  list?:boolean;
};

// DB-backed posts, edited and published through the Control Room. A missing
// database or an empty newsroom is an honest empty feed, never a prewritten
// article presented as a current report.
export async function getBlogPosts(throwOnError=false,options:BlogPostReadOptions={}): Promise<BlogPost[]> {
  try {
    if (hasDb()) {
      // Match the public feed and the editor's Nairobi publication day, not
      // the database session's timezone. Stable slug order for date ties.
      // Coalesce bursts for one second, never serve stale approved/retracted
      // snapshots during an outage. Public HTML/XML have no outer story cache.
      const list=options.list===true&&urbanNewsEnabled();
      const key=list?'blog-news-list:urban-news':'blog-published-posts'+(urbanNewsEnabled()?':urban-news':'');
      const sql=list?getNewsListSelect():getPublicPostSelect();
      const rows = await cached(key, 1_000, () => q(sql), false);
      // List reads share one mapped array per cached row set (read only), so
      // the news desk's per-input memo holds across requests in that second.
      const shared=list?listPosts.get(rows):undefined;
      if (shared) return shared;
      if (rows.length) {
        const posts:BlogPost[] = rows.filter((row)=>!urbanNewsEnabled()||!blockedNewsMaterial(row.headline,row.dek,...(Array.isArray(row.body)?row.body:[]))).map((r: any) => correctPublicEdition<BlogPost>({
          ...postSummary(r),
          dateModified: r.modification_time||r.updated_at ? new Date(Math.max(new Date(r.modification_time||r.updated_at).getTime(),r.publication_time?new Date(r.publication_time).getTime():0)).toISOString() : iso(r.date),
          body: Array.isArray(r.body) ? r.body.map(cleanNewsParagraph).filter(Boolean) : [],
          author:r.author||undefined,schemaType:r.schema_type||'NewsArticle',
          imageCaption:r.public_asset?.caption?cleanNewsText(r.public_asset.caption):undefined,imageIllustration:r.public_asset?.illustration===true,ogImage:r.public_asset?.og,disclosure:r.disclosure||undefined,
          ...(r.public_revision?{newsSources:Array.isArray(r.public_sources)?r.public_sources:[],newsVerification:r.public_verification,newsCorrection:r.public_correction||undefined,newsRevision:Number(r.public_revision)}:{}),
          ...((context)=>context?{context}:{})(publicStoryContext(r.public_context)),
        },r.modification_time));
        if (list) listPosts.set(rows, posts);
        return posts;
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
