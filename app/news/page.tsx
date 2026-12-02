import type {Metadata} from 'next';
import {metadataForPathDynamic} from '@/app/_lib/seo';
import {newsIndexJsonLd,structuredDataForPath} from '@/app/_lib/jsonld';
import {JsonLd} from '@/app/_components/JsonLd';
import {getBlogPosts} from '@/app/_lib/blog';
import {newestPublishedFirst} from '@/lib/shared/newsroom-chronology';
import HostedSite from '@/ui/components/HostedSite';
import {notFound} from 'next/navigation';
import {newsArchive,newsArchiveHref,newsArchiveQuery,type NewsArchiveParams} from '@/lib/shared/news-archive';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {SITE} from '@/lib/site';
import {EditionFront,editionMetadata,type EditionProps} from './_edition/edition-page';
export const dynamic='force-dynamic';
type Props=EditionProps;

/** /news is the Kenya edition; East Africa and Global live at /news/east-africa and /news/global. */
export async function generateMetadata({searchParams}:Props={}):Promise<Metadata>{
 if(urbanNewsEnabled())return editionMetadata('ke',{searchParams});
 const query=newsArchiveQuery(await searchParams);
 const base=await metadataForPathDynamic('/news');
 const url=SITE.domain+newsArchiveHref(query);
 return {...base,alternates:{...base.alternates,canonical:url},openGraph:{...base.openGraph,url},...(query.q||query.category!=='all'?{robots:{index:false,follow:true}}:{})};
}
export default async function BlogIndex({searchParams}:Props={}){
  const params=await searchParams;
  if(urbanNewsEnabled())return EditionFront({edition:'ke',params});
  const query=newsArchiveQuery(params);
  const feed=await getBlogPosts(true).then(posts=>({posts,current:true}),()=>({posts:[],current:false}));
  const posts=newestPublishedFirst(feed.posts);
  const archive=newsArchive(posts,query);
  if(feed.current&&query.page>archive.pageCount)notFound();
  const url=SITE.domain+newsArchiveHref(query),schema={...newsIndexJsonLd(archive.visible),'@id':url+'#collection',url};
  return <><JsonLd data={[...structuredDataForPath('/news'),schema]}/><HostedSite path="/news" screens={[]} events={[]} products={[]} newsCurrent={feed.current} newsArchive={query} posts={posts.map(p=>({id:p.slug,headline:p.headline,date:p.datePublished,section:p.section,img:p.image,dek:p.description,imageAlt:p.imageAlt}))}/></>;
}
