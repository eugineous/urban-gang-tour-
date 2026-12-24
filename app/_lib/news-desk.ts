import {newsAge} from '@/lib/shared/news-age';
import {requestTime} from '@/lib/server/request-time';
import {blockedNewsMaterial,cleanNewsText,newsByline,publishedNewsImage,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';
import {getBlogPosts,type BlogPost} from './blog';
import {briefPhoto,getBriefArchive,publisherBriefHref} from '@/lib/server/urban-news-briefs';
import {newsArchive,publishedNews,queryEdition,type NewsArchiveQuery} from '@/lib/shared/news-archive';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';
import {namedEntities,normalizeTitle} from '@/lib/server/news-engine/text';
import {isChartStory,newsCardAlt,newsCardKind,newsCardPath,newsCardSmallPath,type NewsCardKind} from './seo';

function sourceCount(urls:readonly string[]){
  return new Set(urls.flatMap(url=>URL.canParse(url)?[new URL(url).hostname.replace(/^www\./,'')]:[])).size;
}

/**
 * The first-party Urban News card (owner decision 3 Dec 2026) for a story
 * without its own photo, so every public story can be listed.
 */
export function storyCard(kind:NewsCardKind){
  return {image:newsCardSmallPath(kind),imageSrcSet:`${newsCardSmallPath(kind)} 800w, ${newsCardPath(kind)} 1200w`,imageAlt:newsCardAlt(kind),imageCard:true as const};
}

/** The performer a chart story is about ("Bien’s “Run Like Water” …" → "bien"), for the chart guard. */
export function chartArtist(headline:string):string{
  // Chart headlines read "<Artist>’s “<Song>” ranks No. n on …".
  const possessive=/^(.{1,120}?)[’']s?\s+[“"]/.exec(headline)?.[1];
  const name=possessive??namedEntities(headline)[0]??headline;
  return normalizeTitle(name.split(/\s*(?:,|&|\band\b|\bx\b|\bfeat\.?|\bft\.?)\s*/i)[0]||name);
}

type Brief=Awaited<ReturnType<typeof getBriefArchive>>[number];
type Built={posts:number;briefs:number;sources:ReturnType<typeof buildSources>};
const memo=new WeakMap<readonly BlogPost[],WeakMap<readonly Brief[],Built>>();

function buildSources(posts:readonly BlogPost[],briefs:readonly Brief[]){
  return [
    // A superseded story answers 301 to its replacement and is never listed.
    ...posts.filter(post=>!post.context?.supersededBy).map(post=>{
      const urls=post.newsSources?.map(source=>source.url)??[];
      const own=publishedNewsImage(post.image),chart=isChartStory(post);
      // A cited report's own photo, credited on the story page (owner decision, 3 Dec 2026).
      const sourcePhoto=own?undefined:post.context?.sourceImage?.url;
      const card=own||sourcePhoto?null:storyCard(newsCardKind(post));
      return {
        slug:post.slug,href:'/news/'+encodeURIComponent(post.slug),headline:post.headline,summary:post.description,description:post.description,
        image:own||sourcePhoto||card!.image,imageAlt:own?post.imageAlt:sourcePhoto?post.headline:card!.imageAlt,imageSrcSet:card?.imageSrcSet,...(card?{imageCard:true as const}:{}),
        section:post.section,datePublished:post.datePublished,newsCountry:post.newsCountry,
        newsVerification:post.newsVerification,sourceCount:sourceCount(urls),sourceDate:post.datePublished,
        // A story with no cited source has no evidence to compare, so it is never collapsed with another (urls undefined).
        authorSlug:newsByline(post).slug,urls:urls.length?urls:undefined,chart,...(chart?{artist:chartArtist(post.headline)}:{}),
        ...(post.context?.relatedSlugs?{relatedSlugs:post.context.relatedSlugs}:{}),
      };
    }),
    ...briefs.flatMap(brief=>{
      const headline=cleanNewsText(brief.headline),summary=cleanNewsText(brief.body);
      if(blockedNewsMaterial(headline,summary,brief.topic))return [];
      const href=publisherBriefHref(brief),photo=briefPhoto(brief);
      const card=photo?.path?null:storyCard(newsCardKind({brief:true,headline,newsCountry:brief.country}));
      return [{
        slug:brief.id,href,headline,summary,description:summary,image:photo?.path||card!.image,
        imageAlt:photo?.path?(photo.alt?cleanNewsText(photo.alt):undefined):card!.imageAlt,imageSrcSet:photo?.path?photo.srcSet:card!.imageSrcSet,...(card?{imageCard:true as const}:{}),
        section:cleanNewsText(brief.topic),categories:brief.categories,kind:brief.kind,
        datePublished:brief.publishedAt,newsCountry:brief.country,sourceDate:brief.sourceDate,
        newsVerification:'attributed' as const,sourceCount:sourceCount([brief.url,...(brief.references??[]).map(source=>source.url)]),
        authorSlug:undefined,
        urls:[brief.url,...(brief.references??[]).map(source=>source.url)],chart:false,
      }];
    }),
  ];
}

/**
 * Every public story (owned posts and compiled briefs) as clean card data with
 * its saved author credit, if any. Stories without a photo carry their Urban News card, so
 * nothing public is hidden from the fronts. List reads skip manuscripts and
 * are capped (getBlogPosts list mode). Memoised on the two cached inputs.
 */
async function newsDeskSources(){
  const [feed,briefs]=await Promise.all([getBlogPosts(true,{list:true}).then(posts=>({posts,current:true}),()=>({posts:[] as BlogPost[],current:false})),getBriefArchive()]);
  const {posts,current}=feed;
  let byBriefs=memo.get(posts);
  if(!byBriefs){byBriefs=new WeakMap();memo.set(posts,byBriefs)}
  let built=byBriefs.get(briefs);
  if(!built||built.posts!==posts.length||built.briefs!==briefs.length){built={posts:posts.length,briefs:briefs.length,sources:buildSources(posts,briefs)};byBriefs.set(briefs,built)}
  return {sources:built.sources,current};
}
export type NewsDeskSource=Awaited<ReturnType<typeof newsDeskSources>>['sources'][number];

export async function readNewsDesk(query:NewsArchiveQuery) {
  const {sources,current}=await newsDeskSources();
  const edition=queryEdition(query);
  const now=requestTime();
  // Filter before ranking, chart caps and pagination. Search still spans the archive.
  const eligible=sources.filter(story=>{
    const age=newsAge(story.datePublished,now);
    return age==='current'||(age==='archive'&&Boolean(query.q.trim()));
  });
  return {...newsArchive(eligible,{q:query.q,category:query.category,page:query.page,edition},{newsMode:true,now}),current};
}

/**
 * Every edition, newest first, published inside the window (default 48 hours),
 * one per event. For /news/latest.
 */
export async function readLatestNews(now:number,windowMs=48*3600_000){
  const {sources,current}=await newsDeskSources();
  const stories=publishedNews(sources).filter(story=>{const at=Date.parse(story.datePublished);return Number.isFinite(at)&&at<=now&&now-at<=windowMs});
  return {stories,current};
}

/** Publication time (ISO) of the newest story the edition fronts can list, or null. For /api/health/news. */
export async function frontNewestPublishedAt(now=Date.now()):Promise<string|null>{
  const {sources}=await newsDeskSources();
  const newest=publishedNews(sources).find(story=>{const at=Date.parse(story.datePublished);return Number.isFinite(at)&&at<=now});
  return newest?new Date(newest.datePublished).toISOString():null;
}

const ids=new WeakMap<readonly object[],ReadonlySet<string>>();
/**
 * Ids (post slugs and brief ids) of every listed public story, for the read
 * beacon. `current` is false when the post feed could not be read.
 */
export async function publicStoryIds():Promise<{ids:ReadonlySet<string>;current:boolean}>{
  const {sources,current}=await newsDeskSources();
  let set=ids.get(sources);
  if(!set){set=new Set(sources.map(story=>story.slug));ids.set(sources,set)}
  return {ids:set,current};
}

/** Newest-first stories carrying one host's byline, for that host's author page. */
export async function readAuthorStories(author:NewsAuthorSlug,limit=24){
  const {sources,current}=await newsDeskSources().catch(()=>({sources:[],current:false}));
  return {stories:newestPublishedFirst(sources.filter(story=>story.authorSlug===author)).slice(0,limit),current};
}
