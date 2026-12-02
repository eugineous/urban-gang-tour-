import {blockedNewsMaterial,cleanNewsText,newsByline,realNewsImage,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';
import {getBlogPosts} from './blog';
import {briefPhoto,getBriefArchive,publisherBriefHref} from '@/lib/server/urban-news-briefs';
import {newsArchive,queryEdition,type NewsArchiveQuery} from '@/lib/shared/news-archive';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';

function sourceCount(urls:readonly string[]){
  return new Set(urls.flatMap(url=>URL.canParse(url)?[new URL(url).hostname.replace(/^www\./,'')]:[])).size;
}

/** Every public story (owned posts and compiled briefs) as clean card data with its host byline. */
async function newsDeskSources(){
  const [feed,briefs]=await Promise.all([getBlogPosts(true).then(posts=>({posts,current:true}),()=>({posts:[],current:false})),getBriefArchive()]);
  const {posts,current}=feed;
  const sources=[
    ...posts.map(post=>({
      slug:post.slug,href:'/news/'+encodeURIComponent(post.slug),headline:post.headline,summary:post.description,description:post.description,
      image:realNewsImage(post.image),imageAlt:post.imageAlt,imageSrcSet:undefined,
      section:post.section,datePublished:post.datePublished,newsCountry:post.newsCountry,
      newsVerification:post.newsVerification,sourceCount:sourceCount(post.newsSources?.map(source=>source.url)??[]),sourceDate:post.datePublished,
      authorSlug:newsByline(post).slug,
    })),
    ...briefs.flatMap(brief=>{
      const headline=cleanNewsText(brief.headline),summary=cleanNewsText(brief.body);
      if(blockedNewsMaterial(headline,summary,brief.topic))return [];
      const href=publisherBriefHref(brief),photo=briefPhoto(brief);
      return [{
        slug:brief.id,href,headline,summary,description:summary,image:photo?.path||'',
        imageAlt:photo?.alt?cleanNewsText(photo.alt):undefined,imageSrcSet:photo?.srcSet,section:cleanNewsText(brief.topic),categories:brief.categories,kind:brief.kind,
        datePublished:brief.publishedAt,newsCountry:brief.country,sourceDate:brief.sourceDate,
        newsVerification:'attributed' as const,sourceCount:sourceCount([brief.url,...(brief.references??[]).map(source=>source.url)]),
        authorSlug:newsByline({section:brief.topic,categories:brief.categories,newsCountry:brief.country}).slug,
      }];
    }),
  ];
  return {sources,current};
}

export async function readNewsDesk(query:NewsArchiveQuery) {
  const {sources,current}=await newsDeskSources();
  const edition=queryEdition(query);
  return {...newsArchive(query.q?sources:sources.filter(story=>story.image),{q:query.q,category:query.category,page:query.page,edition},{newsMode:true}),current};
}

/** Newest-first stories carrying one host's byline, for that host's author page. */
export async function readAuthorStories(author:NewsAuthorSlug,limit=24){
  const {sources,current}=await newsDeskSources().catch(()=>({sources:[],current:false}));
  return {stories:newestPublishedFirst(sources.filter(story=>story.authorSlug===author)).slice(0,limit),current};
}
