import UrbanNewsFrontPage from '@/app/_components/UrbanNewsFrontPage';
import {getKenyaXLinks} from '@/lib/server/urban-news-briefs';
import {rankTrending} from '@/lib/shared/news-ranking';
import {readNewsDesk} from '@/app/_lib/news-desk';
import type {Metadata} from 'next';
import {metadataForPathDynamic} from '@/app/_lib/seo';
import {newsIndexJsonLd,structuredDataForPath} from '@/app/_lib/jsonld';
import {JsonLd} from '@/app/_components/JsonLd';
import {getBlogPosts} from '@/app/_lib/blog';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';
import HostedSite from '@/ui/components/HostedSite';
import {notFound,permanentRedirect} from 'next/navigation';
import {newsArchive,newsArchiveHref,newsArchiveQuery,type NewsArchiveParams} from '@/lib/shared/news-archive';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {requestTime} from '@/lib/server/request-time';
import {SITE} from '@/lib/site';
export const dynamic='force-dynamic';
type Props={searchParams?:Promise<NewsArchiveParams>};
export async function generateMetadata({searchParams}:Props={}):Promise<Metadata>{
 const newsMode=urbanNewsEnabled();
 const query=newsArchiveQuery(await searchParams,{newsMode});
 const base=await metadataForPathDynamic('/news');
 // A supported edition with no stories yet stays out of the index until it has some.
 const emptyEdition=newsMode&&!!query.country&&query.country!=='KE'&&!query.q&&query.category==='all'&&await readNewsDesk(query).then(desk=>desk.current&&desk.matches.length===0,()=>false);
 if(newsMode){const countryName=query.country&&query.country!=='Global'?new Intl.DisplayNames(['en'],{type:'region'}).of(query.country):query.country==='Global'?'World':'Kenya'; const suffix=query.page>1?' | Page '+query.page:''; const title='Urban News | '+countryName+' entertainment, sport and culture'+suffix,description='Read the latest entertainment, music, screen, sport and culture stories in the '+countryName+' edition of Urban News.'+(suffix?' Page '+query.page+'.':'');Object.assign(base,{title,description,openGraph:{...base.openGraph,title,description},twitter:{...base.twitter,title,description}});}
 const url=SITE.domain+newsArchiveHref(query);
 return {...base,alternates:{...base.alternates,canonical:url},openGraph:{...base.openGraph,url},...(query.q||query.category!=='all'||emptyEdition?{robots:{index:false,follow:true}}:{})};
}
export default async function BlogIndex({searchParams}:Props={}){
  const newsMode=urbanNewsEnabled();
  const params=await searchParams;
  const query=newsArchiveQuery(params,{newsMode});
  // /news?country=KE duplicates /news (the Kenya edition): one canonical URL, other parameters kept.
  if(newsMode&&typeof params?.country==='string'&&params.country.toUpperCase()==='KE'){
    const rest=new URLSearchParams(Object.entries(params).flatMap(([key,value])=>key==='country'||value===undefined?[]:(Array.isArray(value)?value:[value]).map(item=>[key,item])));
    permanentRedirect('/news'+(rest.size?'?'+rest.toString():''));
  }
  if(newsMode){
    const [{visible,pageCount,current,matches},xLinks]=await Promise.all([readNewsDesk(query),(!query.country||query.country==='KE')?getKenyaXLinks():[]]);
    if(query.page>pageCount){
      if(current)notFound();
      return <section className="wrap"><h1>Urban News</h1><p role="status">Stories are temporarily unavailable.</p></section>;
    }
    const now=requestTime();
    const trending=rankTrending(matches,now);
    return <><JsonLd data={[...structuredDataForPath('/news'),newsIndexJsonLd(visible,SITE.domain+newsArchiveHref(query))]}/><UrbanNewsFrontPage stories={visible} trending={trending} query={query} now={now} pages={pageCount} xLinks={xLinks}/></>;
  }
  const feed=await getBlogPosts(true).then(posts=>({posts,current:true}),()=>({posts:[],current:false}));
  const posts=newestPublishedFirst(feed.posts);
  const archive=newsArchive(posts,query,{newsMode});
  if(feed.current&&query.page>archive.pageCount)notFound();
  const url=SITE.domain+newsArchiveHref(query),schema={...newsIndexJsonLd(archive.visible),'@id':url+'#collection',url};
  return <><JsonLd data={[...structuredDataForPath('/news'),schema]}/><HostedSite path="/news" screens={[]} events={[]} products={[]} newsCurrent={feed.current} newsArchive={query} posts={posts.map(p=>({id:p.slug,headline:p.headline,date:p.datePublished,section:p.section,img:p.image,dek:p.description,imageAlt:p.imageAlt}))}/></>;
}
