import ReadNextStories from '@/app/_components/ReadNextStories';
import reading from '@/app/_components/StoryReading.module.css';
import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound,permanentRedirect} from 'next/navigation';
import {ShareBar} from '@/app/_components/ShareBar';
import ArticleText,{ArticleInline} from '@/app/_components/ArticleText';
import {JsonLd} from '@/app/_components/JsonLd';
import {SITE} from '@/lib/site';
import {briefCountry,briefModifiedAt,briefPhoto,getPublisherBrief,getPublisherBriefRedirect,isFullNewsReport,publisherBriefHref} from '@/lib/server/urban-news-briefs';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {newsArchiveHref} from '@/lib/shared/news-archive';
import {editionFor} from '@/lib/shared/news-preferences';
import {newsAuthorJsonLd,newsPublisher} from '@/app/_lib/blog';
import {cleanNewsText,newsByline} from '@/lib/shared/urban-news-editing';
import StoryByline from '@/app/news/_byline/StoryByline';
import styles from '@/app/music/kenya-chart/report.module.css';
import {nairobiIso,newsCardAlt,newsCardCrops,newsCardKind} from '@/app/_lib/seo';
import StoryCard from '@/app/news/[slug]/StoryCard';

type Props={params:Promise<{day:string;id:string}>};
/** A brief route's card: the chart card for a chart story, else the daily brief card. */
const briefCardKind=(brief:{id:string},headline:string)=>newsCardKind({slug:brief.id,headline,brief:true});
/** A merged or collapsed brief answers with a permanent redirect to the story that now tells it; its record is kept. */
async function redirectMerged(day:string,id:string){
 const target=urbanNewsEnabled()?await getPublisherBriefRedirect(day,id):undefined;
 if(target)permanentRedirect(target);
}
const timestamp=new Intl.DateTimeFormat('en-KE',{dateStyle:'long',timeStyle:'short',timeZone:'Africa/Nairobi'});
const sourceDay=new Intl.DateTimeFormat('en-KE',{dateStyle:'long',timeZone:'Africa/Nairobi'});

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {day,id}=await params;
 await redirectMerged(day,id);
 const brief=urbanNewsEnabled()?await getPublisherBrief(day,id):null;
 if(!brief)return {title:'Story unavailable | Urban News',robots:{index:false,follow:true}};
 const path=publisherBriefHref(brief);
 const photo=briefPhoto(brief);
 const headline=cleanNewsText(brief.headline),summary=cleanNewsText(brief.body);
 // Next replaces (not merges) the layout's openGraph, so restate site name and
 // locale. The image is the story's own photo, else its Urban News card's
 // 16:9 crop with its size: never the portrait event poster.
 const cardKind=briefCardKind(brief,headline),card=newsCardCrops(cardKind)[0];
 const images=[photo?{url:SITE.domain+photo.path,alt:photo.alt}:{url:card.url,width:card.width,height:card.height,alt:newsCardAlt(cardKind)}];
 return {title:headline+' | Urban News',description:summary,alternates:{canonical:SITE.domain+path},
   robots:{index:isFullNewsReport(brief),follow:true,googleBot:{'max-image-preview':'large'}},
   openGraph:{type:'article',siteName:SITE.name,locale:'en_KE',title:headline,description:summary,url:SITE.domain+path,images,publishedTime:nairobiIso(brief.publishedAt),modifiedTime:nairobiIso(briefModifiedAt(brief))},
   twitter:{card:'summary_large_image',title:headline,description:summary,images:images.map(image=>image.url)}};
}

export default async function PublisherBriefPage({params}:Props){
 const {day,id}=await params;
 await redirectMerged(day,id);
 const brief=urbanNewsEnabled()?await getPublisherBrief(day,id):null;
 if(!brief)notFound();
 const country=briefCountry(brief),photo=briefPhoto(brief);
 const headline=cleanNewsText(brief.headline),summary=cleanNewsText(brief.body),topic=cleanNewsText(brief.topic);
 const byline=newsByline({section:brief.topic,categories:brief.categories,newsCountry:brief.country});
 const path=publisherBriefHref(brief);
 const modifiedAt=briefModifiedAt(brief),revised=modifiedAt!==brief.publishedAt;
 const cardKind=briefCardKind(brief,headline);
 const references=[{url:brief.url,label:brief.publisher},...(brief.references??[])];
 const datedSource=/^\d{4}-\d{2}-\d{2}$/.test(brief.sourceDate);
 const paragraphs=(brief.paragraphs??[]).flatMap(block=>block.split(/\n\s*\n/)).filter(Boolean);
 const readingMinutes=Math.max(1,Math.ceil([brief.body,...paragraphs].join(' ').split(/\s+/).length/210));
 return <article className={styles.report} lang="en-KE">
   <JsonLd data={{'@context':'https://schema.org','@type':'NewsArticle',mainEntityOfPage:SITE.domain+path,
     headline,description:summary,articleSection:topic,articleBody:[summary,...paragraphs.map(cleanNewsText)].join(' '),
     inLanguage:'en-KE',datePublished:nairobiIso(brief.publishedAt),dateModified:nairobiIso(modifiedAt),
     // The story's own photo, else its Urban News card in 16:9, 4:3 and 1:1 (shown on the page below).
     image:photo?[SITE.domain+photo.path]:newsCardCrops(cardKind).map(crop=>crop.url),
     author:newsAuthorJsonLd({section:brief.topic,categories:brief.categories,newsCountry:brief.country}),
     publisher:newsPublisher(),
     citation:references.map(source=>({'@type':'CreativeWork',name:source.label,url:source.url}))}}/>
   <Link href={newsArchiveHref({q:'',category:'all',page:1,edition:editionFor(brief.country)})} className={styles.back}>← Urban News</Link>
   <header><p className={styles.section}>{topic} · {country}{brief.kind==='feature'?' · Feature':''}</p>
     <h1>{headline}</h1>
     <StoryByline byline={byline}/>
     <p><time dateTime={brief.publishedAt}>{timestamp.format(new Date(brief.publishedAt))} EAT</time> · {readingMinutes} min read</p>
     {revised?<p>Updated <time dateTime={modifiedAt}>{timestamp.format(new Date(modifiedAt))} EAT</time></p>:null}
   </header>
   <p className={styles.lede}><ArticleInline text={brief.body}/></p>
   {photo?<figure className={styles.credit}>
     <img className={styles.cover} src={photo.path} srcSet={photo.srcSet} sizes="(max-width:760px) 94vw, 720px" width={960} height={630} fetchPriority="high" decoding="async" alt={photo.alt}/>
     <figcaption>{photo.alt}</figcaption>
   </figure>:<StoryCard kind={cardKind}/>}
   <div className={styles.articleCopy}>
     {!isFullNewsReport(brief)&&<p className={styles.archiveNote}>From the newsroom archive.</p>}
     {paragraphs.map((paragraph,index)=><ArticleText key={index} paragraph={paragraph}/>)}
   </div>
   <ShareBar url={SITE.domain+path} title={headline}/>
   <footer>
     <details className={reading.notes}><summary>Sources and credits</summary>
       <p>Source published <time dateTime={brief.sourceDate}>{datedSource?sourceDay.format(new Date(brief.sourceDate)):timestamp.format(new Date(brief.sourceDate))+' EAT'}</time>.</p>
       <ul>{references.map(source=><li key={source.url}><a href={source.url} rel="external noopener noreferrer">{source.label}</a></li>)}</ul>
       {photo&&<p>Photograph by <a href={photo.source} rel="external noopener noreferrer">{photo.credit}</a>. <a href={photo.license} rel="license">{photo.licenseLabel}</a>. Resized for display.</p>}
     </details>
     <Link href="/contact-us">Report a correction ↗</Link>
   </footer>
   <ReadNextStories current={{href:path,headline,section:topic,categories:brief.categories,country:brief.country}}/>
 </article>;
}
