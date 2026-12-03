import {getBlogPosts} from './blog';
import {briefModifiedAt,briefPhoto,getBriefArchive,publisherBriefHref} from '@/lib/server/urban-news-briefs';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {publicationInstant} from '@/lib/editorial-time';
import {collapseSameEvents} from '@/lib/shared/news-archive';

/**
 * Every public story for /feed.xml and the sitemaps, newest first. Stories
 * about one event (C1) appear once, the newest version; a superseded story
 * (it answers 301) is not listed.
 */
export async function getPublicNewsList(){
  const [posts,briefs]=await Promise.all([getBlogPosts().catch(()=>[]),urbanNewsEnabled()?getBriefArchive():[]]);
  const list=[
    ...posts.filter(post=>!post.context?.supersededBy).map(post=>({...post,path:'/news/'+encodeURIComponent(post.slug),...(urbanNewsEnabled()&&post.newsSources?.length?{urls:post.newsSources.map(source=>source.url)}:{})})),
    ...briefs.map(brief=>{
      const path=publisherBriefHref(brief);
      return {path,headline:brief.headline,description:brief.body,section:brief.topic,
        image:briefPhoto(brief)?.path||'',schemaType:'NewsArticle',datePublished:new Date(brief.publishedAt).toISOString(),dateModified:new Date(briefModifiedAt(brief)).toISOString(),
        urls:[brief.url,...(brief.references??[]).map(source=>source.url)]};
    }),
  ].sort((a,b)=>publicationInstant(b.datePublished).getTime()-publicationInstant(a.datePublished).getTime());
  return collapseSameEvents(list.map(item=>({...item,href:item.path}))).map(({href:_href,urls:_urls,...item})=>item);
}
