import ReadNextStories from '@/app/_components/ReadNextStories';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {MessageText} from '@/ui/i18n/MessageText';
import {discoveryMessages} from '@/ui/i18n/catalogues/discovery';
import {PublicationDate,DiscoveryRegion} from '@/ui/components/PublicationDate';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getBlogPosts, getBlogPost, articleJsonLd, type BlogPost as BlogPostData } from '@/app/_lib/blog';
import { JsonLd } from '@/app/_components/JsonLd';
import { ShareBar } from '@/app/_components/ShareBar';
import { AdInventoryProvider, InArticleAd } from '@/app/_components/Ads';
import { planStoryAds } from '@/lib/shared/ad-placement';
import { loadAdInventory } from '@/lib/server/ad-inventory';
import { SITE } from '@/lib/site';
import {isChartStory,nairobiIso,newsCardAlt,newsCardKind,newsCardSmallPath,storyOgImage,storyOwnImage} from '@/app/_lib/seo';
import {chartArtist} from '@/app/_lib/news-desk';
import ReadBeacon from '@/app/_components/news/ReadBeacon';
import StoryOriginal from '@/app/_components/news/StoryOriginal';
import {StoryContextKnown,StoryContextLead} from '@/app/_components/news/StoryContext';
import {namedEntities,normalizeTitle,sameEntity} from '@/lib/server/news-engine/text';
import styles from './story.module.css';
import StoryCard from './StoryCard';
import PartnerEventPortfolio from '@/app/_components/PartnerEventPortfolio';
import ArticleText from '@/app/_components/ArticleText';
import {NewsSourcePanel} from '@/app/_components/UrbanNews';
import {storyArtworkPresentation} from '@/lib/story-artwork';
import {compiledDisclosure,newsByline} from '@/lib/shared/urban-news-editing';
import StoryByline from '../_byline/StoryByline';
import {editionFor} from '@/lib/shared/news-preferences';
import {PushOptInCard} from '@/app/_components/PushPrompt';
// Google's preferred-sources page for this domain (story footer and newsletter).
import {PREFERRED_SOURCE_LABEL,PREFERRED_SOURCE_URL} from '@/lib/shared/preferred-source';

export const dynamic = 'force-dynamic';

export async function generateStaticParams() {
  return (await getBlogPosts()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string }> },
): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPost(slug);
  // Metadata also fails closed. The outer Worker enforces the real HTTP 404
  // before Next's root loading boundary can begin a response stream.
  if (!post) notFound();
  // A story merged into another answers 301 to the surviving story (never a 404).
  if (post.context?.supersededBy) permanentRedirect('/news/' + post.context.supersededBy);
  const url = `${SITE.domain}/news/${post.slug}`;
  // og:image is the 16:9 crop of the story's own hero (the same crop as the
  // first NewsArticle image); without a croppable hero it is the stored card,
  // else the story's Urban News card (16:9), never the portrait event poster.
  // Next replaces (not merges) the layout's openGraph, so site name and
  // locale are restated here.
  const og = storyOgImage(post);
  // The alt describes the picture og:image actually names: the story's own
  // alt only when its own image (or stored card) survives, else the card's.
  const ogAlt = storyOwnImage(post.image) || storyOwnImage(post.ogImage) ? post.imageAlt || post.headline : newsCardAlt(newsCardKind(post));
  return {
    title: `${post.headline} — Urban News`,
    description: post.description,
    alternates: { canonical: url, types: { 'application/rss+xml': `${SITE.domain}/feed.xml` } },
    openGraph: {
      type: 'article', siteName: SITE.name, locale: 'en_KE', title: post.headline, description: post.description, url,
      images: [{ ...og, alt: ogAlt }], publishedTime: nairobiIso(post.datePublished), modifiedTime: nairobiIso(post.dateModified),
    },
    twitter: { card: 'summary_large_image', title: post.headline, description: post.description, images: [og.url] },
  };
}

// Up to 4 other stories, same section first then most recent. Real <a href>
// links so every article is reachable from every other one - crawlers were
// finding these pages orphaned ("Discovered - currently not indexed" in
// Search Console: known URL, never followed a link to it, never crawled).
/**
 * Urban News: the story's own relatedSlugs (chosen from our archive), then
 * other stories about the same artist or subject, newest first. Never a
 * superseded story.
 */
function subjectOf(post: BlogPostData): string {
  return isChartStory(post) ? chartArtist(post.headline) : normalizeTitle(namedEntities(post.headline)[0] ?? '');
}
function relatedNewsPosts(all: BlogPostData[], current: BlogPostData): BlogPostData[] {
  const live = all.filter((p) => p.slug !== current.slug && !p.context?.supersededBy);
  const bySlug = new Map(live.map((p) => [p.slug, p]));
  const chosen = (current.context?.relatedSlugs ?? []).flatMap((slug) => bySlug.get(slug) ?? []);
  const subject = subjectOf(current);
  const same = subject.length > 3 ? live.filter((p) => !chosen.includes(p) && (() => { const other = subjectOf(p); return other.length > 3 && sameEntity(subject, other); })()) : [];
  return [...chosen, ...same].slice(0, 4);
}

function relatedPosts(all: BlogPostData[], current: BlogPostData): BlogPostData[] {
  const others = all.filter((p) => p.slug !== current.slug);
  const sameSection = others.filter((p) => p.section === current.section);
  const rest = others.filter((p) => p.section !== current.section);
  return [...sameSection, ...rest].slice(0, 4);
}

export default async function BlogPost(
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const posts = await getBlogPosts();
  const post = posts.find((p) => p.slug === slug);
  if (!post) notFound();
  if (post.context?.supersededBy) permanentRedirect('/news/' + post.context.supersededBy);
  const newsMode = urbanNewsEnabled();
  const related = newsMode ? relatedNewsPosts(posts, post) : relatedPosts(posts, post);
  const track=post.newsSources?.find(source=>source.id==='chart-track'&&source.publisher==='Apple Music');
  // Owner rule: no third-party artwork or logos on our pages, so chart stories
  // link out to the song as text instead of embedding Apple's player.
  const listenUrl=track&&/^https:\/\/music\.apple\.com\/[a-z]{2}\/album\/[^/?#]+\/\d+\/?\?i=\d+$/.test(track.url)?track.url:null;
  const artwork=storyArtworkPresentation(post.imageAlt,post.imageCaption,post.imageIllustration===true);
  // The event poster and placeholders are never a story's image; without a
  // photo the story shows the same Urban News card its NewsArticle names.
  const ownImage=storyOwnImage(post.image);
  const byline=newsByline(post);
  // "Compiled by Urban News…" appears exactly once: under the byline when the
  // story lists its sources, and then not again in the source panel.
  const showCompiled=byline.compiled&&!!post.newsSources?.length;
  const panelDisclosure=showCompiled?compiledDisclosure(post.disclosure).rest:post.disclosure;
  // Untagged stories leave the alert edition unselected rather than guessing Global.
  const edition=post.newsCountry?editionFor(post.newsCountry):undefined;
  // In-article ad plan (lib/shared/ad-placement): indices of the paragraphs a
  // slot follows. Slots only ever sit inside the body, below the H1, never
  // straight after a subheading and never after the last paragraph, so none
  // touches the source panel or Read next. Stories under 400 words carry none.
  const adAfter=new Map(planStoryAds(post.body).map((index,slot)=>[index,slot]));
  // Live campaigns and upcoming events for those slots, decided before paint.
  // Without slots there is nothing to fill, so no inventory read is made.
  const adInventory=adAfter.size?await loadAdInventory('/news/'+post.slug):null;

  return <section className="news-article-page wrap">
    <JsonLd data={articleJsonLd(post)}/><JsonLd data={{'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:SITE.domain+'/'},{'@type':'ListItem',position:2,name:'Urban News',item:SITE.domain+'/news'},{'@type':'ListItem',position:3,name:post.headline,item:SITE.domain+'/news/'+post.slug}]}}/>
    <DiscoveryRegion as="nav" className="detail-breadcrumbs" message="breadcrumb"><a href="/"><MessageText catalogue={discoveryMessages} message="home"/></a><span aria-hidden="true">/</span><a href="/news"><MessageText catalogue={discoveryMessages} message="news.title"/></a><span aria-hidden="true">/</span><span aria-current="page" lang="en-KE">{post.headline}</span></DiscoveryRegion>
    <article className="news-article" data-edition={edition}>
      <StoryOriginal><p className="eyebrow">{post.section}</p><h1 className="serif-headline">{post.headline}</h1></StoryOriginal>
      <StoryByline byline={byline} showCompiled={showCompiled}/>
      <div className="article-byline"><PublicationDate value={post.datePublished} long/></div>
      <p className="article-summary" lang="en-KE">{post.description}</p>{ownImage?<img lang="en-KE" className="article-cover" src={ownImage} alt={artwork.alt||post.headline} data-editorial-illustration={post.imageIllustration||undefined}/>:post.context?.sourceImage?<figure className="article-source-photo" lang="en-KE"><img className="article-cover" src={post.context.sourceImage.url} alt={post.headline} referrerPolicy="no-referrer" decoding="async"/><figcaption className="article-caption">Photo: <a href={post.context.sourceImage.sourceUrl} rel="noopener noreferrer nofollow" target="_blank">{post.context.sourceImage.credit}</a></figcaption></figure>:<StoryCard kind={newsCardKind(post)}/>}
      {ownImage&&artwork.caption&&<p className="article-caption" lang="en-KE">{artwork.caption}</p>}<ShareBar url={`${SITE.domain}/news/${post.slug}`} title={post.headline}/>
      {newsMode&&<StoryContextLead context={post.context} sources={post.newsSources}/>}
      {listenUrl&&<p className="article-listen" lang="en-KE"><a href={listenUrl} rel="noopener noreferrer" target="_blank">Listen on Apple Music <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span></a></p>}
      <AdInventoryProvider inventory={adInventory}><div className="article-body">{post.body.map((para,i)=><div key={i}><ArticleText paragraph={para}/>{adAfter.has(i)&&<InArticleAd slotIndex={adAfter.get(i)!}/>}</div>)}</div></AdInventoryProvider>
      {newsMode&&<StoryContextKnown context={post.context}/>}
      {post.newsSources&&<NewsSourcePanel sources={post.newsSources} verification={post.newsVerification} correction={post.newsCorrection} disclosure={panelDisclosure} published={post.datePublished} modified={post.dateModified}/>}
      {newsMode&&<PushOptInCard edition={edition}/>}
      {!post.newsSources&&post.disclosure&&<p className="article-disclosure" lang="en-KE">{post.disclosure}</p>}
      <aside className={styles.preferred} aria-label="Follow Urban News on Google" lang="en-KE" data-preferred-source><p>See more Urban News in Google’s Top Stories.</p><a className={styles.preferredLink} href={PREFERRED_SOURCE_URL} target="_blank" rel="noopener noreferrer">{PREFERRED_SOURCE_LABEL}</a></aside>
      <div className="modern-actions"><a href="/news"><MessageText catalogue={discoveryMessages} message="news.all"/></a><a href="/events"><MessageText catalogue={discoveryMessages} message="events"/></a><a href="/shop"><MessageText catalogue={shellMessages} message="nav.shop"/></a><a href="/book"><MessageText catalogue={discoveryMessages} message="planEvent"/></a></div>
    </article>
    {newsMode&&<ReadNextStories current={{href:'/news/'+post.slug,headline:post.headline,section:post.section,country:post.newsCountry}}/>}
    {newsMode&&<ReadBeacon id={post.slug}/>}
    <PartnerEventPortfolio newsSlug={post.slug}/>
    {related.length>0&&<section className="related-stories"><h2><MessageText catalogue={discoveryMessages} message="news.moreUrban"/></h2><div className="modern-grid">{related.map(r=>{const own=newsMode?storyOwnImage(r.image):r.image,kind=newsCardKind(r);return <a className="news-card" key={r.slug} href={'/news/'+r.slug}>{own?<img src={own} alt={r.imageAlt||''} loading="lazy"/>:newsMode&&<img src={newsCardSmallPath(kind)} alt={newsCardAlt(kind)} loading="lazy" width={800} height={450}/>}<p className="eyebrow" lang="en-KE">{r.section}</p><h3 lang="en-KE">{r.headline}</h3></a>})}</div></section>}
  </section>;
}
