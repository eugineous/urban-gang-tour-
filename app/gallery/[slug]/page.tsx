import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import library from '@/ui/data/media-library.json';
import {instagramCatalog} from '@/lib/instagram-archive';
import {readPublicInstagramArchive} from '@/lib/server/instagram-archive';
import {RenderedPage} from '@/app/_components/RenderedPage';
import {JsonLd} from '@/app/_components/JsonLd';
import {GALLERY_COLLECTIONS,galleryCollection} from '@/data/gallery-collections';
import {GalleryCollectionView} from '@/ui/components/GalleryCollections';
import {SITE} from '@/lib/site';
import {galleryJsonLd} from '@/lib/shared/media-schema';
type Props={params:Promise<{slug:string}>};
// Instagram imports (/gallery/instagram-*) read the archive with a no-store
// fetch, which a statically rendered segment rejects with DYNAMIC_SERVER_USAGE
// (HTTP 500). Owned collections are cheap to render per request, so render the
// whole segment dynamically; generateStaticParams below still lists the slugs.
export const dynamic='force-dynamic';
type Found={title:string;owned:ReturnType<typeof galleryCollection>;archive?:Awaited<ReturnType<typeof readPublicInstagramArchive>>};
// Owned collections render the gallery view; every older media-library slug
// (including planning visits without photographs) and published Instagram
// imports keep their existing URL and renderer.
async function lookup(slug:string):Promise<Found|null>{
 const owned=galleryCollection(slug);if(owned)return{title:owned.title,owned};
 const legacy=library.collections.find(c=>c.slug===slug);if(legacy)return{title:legacy.title,owned:undefined};
 if(!/^instagram-\d{5,40}(?:_\d{5,40})?$/.test(slug))return null;
 const archive=await readPublicInstagramArchive();const collection=instagramCatalog(archive).collections.find(c=>c.slug===slug);
 return collection?{title:collection.title,owned:undefined,archive}:null;
}
// "Photos & Videos" keeps a gallery title distinct from an event page that shares the collection's name.
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params;const found=await lookup(slug);const canonical=`${SITE.domain}/gallery/${slug}`;
 if(!found)return {title:'Collection not found',alternates:{canonical}};
 const title=`${found.title} Photos & Videos | Urban Gang Tour`;
 const description=found.owned?`${found.owned.description} ${found.owned.images.length} photographs in the Urban Gang Tour gallery.`:`Videos and photographs from ${found.title}. Explore the Urban Gang Tour archive.`;
 const image=found.owned?`${SITE.domain}${found.owned.cover.display}`:SITE.defaultOg;
 return {title,description,alternates:{canonical},openGraph:{type:'website',siteName:SITE.name,title,description,url:canonical,images:[{url:image}]},twitter:{card:'summary_large_image',title,description,images:[image]}};
}
export default async function Page({params}:Props){
 const {slug}=await params;const found=await lookup(slug);if(!found)notFound();
 if(!found.owned){
  // Older media-library albums describe every photo and film they show (owner request, 3 Dec 2026).
  const assets=library.assets.filter(asset=>asset.collection===slug&&!asset.adult);
  const legacy=library.collections.find(c=>c.slug===slug);
  const url=`${SITE.domain}/gallery/${slug}`;
  const ld=assets.length?galleryJsonLd({name:found.title,description:legacy?.description,url,
   images:assets.filter(a=>a.kind!=='video').map(a=>({src:a.src,caption:a.title,width:a.width,height:a.height})),
   videos:assets.filter(a=>a.kind==='video'&&'poster' in a&&a.poster).map(a=>({src:a.src,poster:String((a as {poster?:string}).poster),name:a.title,width:a.width,height:a.height,duration:(a as {duration?:number}).duration??null}))}):null;
  return <>{ld&&<JsonLd data={ld}/>}<RenderedPage pathName={'/gallery/'+slug} initialInstagramArchive={found.archive??undefined}/></>;
 }
 const collection=found.owned;
 return <>
  <JsonLd data={galleryJsonLd({name:collection.title,description:collection.description,url:`${SITE.domain}/gallery/${collection.slug}`,
   images:collection.images.map(item=>({src:item.src,caption:item.caption,width:item.width,height:item.height}))})}/>
  <div className="public-page"><GalleryCollectionView collection={collection}/></div>
 </>;
}
export function generateStaticParams(){return [...new Set([...GALLERY_COLLECTIONS.map(c=>c.slug),...library.collections.map(c=>c.slug)])].map(slug=>({slug}))}
