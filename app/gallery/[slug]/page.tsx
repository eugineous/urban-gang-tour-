import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import library from '@/ui/data/media-library.json';
import {instagramCatalog} from '@/lib/instagram-archive';
import {readPublicInstagramArchive} from '@/lib/server/instagram-archive';
import {RenderedPage} from '@/app/_components/RenderedPage';
import {JsonLd} from '@/app/_components/JsonLd';
import {GALLERY_COLLECTIONS,galleryCollection,galleryEventDateLabel,galleryEventLocationLabel,isEventCollection} from '@/data/gallery-collections';
import {GalleryCollectionView} from '@/ui/components/GalleryCollections';
import {galleryRelease,privateGalleryProjection} from '@/lib/server/gallery-renderer-projection';
import {SITE} from '@/lib/site';
import {galleryJsonLd} from '@/lib/shared/media-schema';
type Props={params:Promise<{slug:string}>};
// Instagram imports (/gallery/instagram-*) read the archive with a no-store
// fetch, which a statically rendered segment rejects with DYNAMIC_SERVER_USAGE
// (HTTP 500). Owned collections are cheap to render per request, so render the
// whole segment dynamically; generateStaticParams below still lists the slugs.
export const dynamic='force-dynamic';
type Found={title:string;owned:ReturnType<typeof galleryCollection>;archive?:Awaited<ReturnType<typeof readPublicInstagramArchive>>;unavailable?:boolean};
// Owned collections render the gallery view; every older media-library slug
// (including planning visits without photographs) and published Instagram
// imports keep their existing URL and renderer.
async function lookup(slug:string):Promise<Found|null>{
 if(slug==='urban-news')return null;
 const owned=galleryCollection(slug);if(owned)return{title:owned.title,owned};
 const legacy=library.collections.find(c=>c.slug===slug);if(legacy)return{title:legacy.title,owned:undefined};
 if(!/^instagram-\d{5,40}(?:_\d{5,40})?$/.test(slug))return null;
 try{const archive=galleryRelease?privateGalleryProjection().instagram:await readPublicInstagramArchive();if(!archive)throw Error('archive_unavailable');const collection=instagramCatalog(archive).collections.find(c=>c.slug===slug);
 return collection?{title:collection.title,owned:undefined,archive}:null;}catch{return {title:'Instagram archive temporarily unavailable',owned:undefined,unavailable:true}}
}
// "Photos & Videos" keeps a gallery title distinct from an event page that shares the collection's name.
/** No event date is ever an album upload or publication date. */
function ownedDescription(c:NonNullable<Found['owned']>){
 return [c.description,isEventCollection(c)?galleryEventDateLabel(c)+'. '+galleryEventLocationLabel(c)+'.':'','Explore the Urban Gang Tour photo and film archive.'].filter(Boolean).join(' ');
}
function legacyRecord(slug:string,found:Found){
 const instagram=found.archive?instagramCatalog(found.archive):null;
 const rows=(instagram?instagram.media:library.assets).filter(a=>a.collection===slug&&!a.adult);
 const collection=(instagram?instagram.collections:library.collections).find(c=>c.slug===slug);
 const cover=rows.find(a=>a.id===collection?.coverId)||rows.find(a=>a.kind==='photograph')||rows.find(a=>a.kind==='poster');
 const image=cover?(cover.kind==='video'?cover.poster:cover.src):undefined;
 return {rows,collection,image};
}
const absolute=(path:string)=>path.startsWith('https://')?path:SITE.domain+path;
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params;const found=await lookup(slug);const canonical=`${SITE.domain}/gallery/${encodeURIComponent(slug)}`;
 if(!found)return {title:'Collection not found',alternates:{canonical},robots:{index:false,follow:true}};
 if(found.unavailable)return {title:found.title,description:'The imported archive could not be checked right now.',alternates:{canonical},robots:{index:false,follow:true}};
 const title=`${found.title} Photos & Videos | Urban Gang Tour`;
 const legacy=found.owned?null:legacyRecord(slug,found);
 const description=found.owned?ownedDescription(found.owned):legacy?.rows.length?(legacy.collection?.description||`Videos and photographs from ${found.title}. Explore the Urban Gang Tour archive.`).slice(0,500):'No event photographs or films have been assigned to this archive record yet.';
 const image=found.owned?absolute(found.owned.cover.display):legacy?.image?absolute(legacy.image):SITE.defaultOg;
 return {title,description,alternates:{canonical},...(legacy&&!legacy.rows.length?{robots:{index:false,follow:true}}:{}),openGraph:{type:'website',siteName:SITE.name,title,description,url:canonical,images:[{url:image,alt:found.owned?.cover.alt||found.title}]},twitter:{card:'summary_large_image',title,description,images:[image]}};
}
export default async function Page({params}:Props){
 const {slug}=await params;const found=await lookup(slug);if(!found)notFound();
 if(found.unavailable)return <section className="wrap section" data-gallery-release={galleryRelease}><h1>Archive temporarily unavailable</h1><p>This imported album could not be checked right now. Please try again.</p><a href={`/gallery/${encodeURIComponent(slug)}`}>Retry</a> · <a href="/gallery">Back to gallery</a></section>;
 if(!found.owned){
  // Older media-library albums describe every photo and film they show (owner request, 3 Dec 2026).
  const {rows:assets,collection:legacy}=legacyRecord(slug,found);
  const url=`${SITE.domain}/gallery/${slug}`;
  // Unverified upload dates must not become invented VideoObject dates.
  // Films remain fully available in the actual detail renderer.
  const ld=assets.length?galleryJsonLd({name:found.title,description:legacy?.description,url,
   images:assets.filter(a=>a.kind!=='video').map(a=>({src:a.src,caption:a.title,width:a.width,height:a.height}))}):null;
  return <div data-gallery-release={galleryRelease}>{ld&&<JsonLd data={ld}/>}<RenderedPage pathName={'/gallery/'+slug} initialInstagramArchive={found.archive??undefined}/></div>;
 }
 const collection=found.owned;
 return <>
  <JsonLd data={{
   ...galleryJsonLd({name:collection.title,description:ownedDescription(collection),url:`${SITE.domain}/gallery/${collection.slug}`,
     images:collection.images.map(item=>({src:item.src,caption:item.caption,width:item.width,height:item.height}))}),
   ...(collection.place?{spatialCoverage:{'@type':'Place',name:collection.place}}:{}),
   ...(collection.date?{temporalCoverage:collection.endDate?collection.date+'/'+collection.endDate:collection.date}:collection.year?{temporalCoverage:String(collection.year)}:{}),
   primaryImageOfPage:{'@type':'ImageObject',url:absolute(collection.cover.src)},
  }}/>

  <div className="public-page" data-gallery-release={galleryRelease}><GalleryCollectionView collection={collection}/></div>
 </>;
}
export function generateStaticParams(){return [...new Set([...GALLERY_COLLECTIONS.map(c=>c.slug),...library.collections.map(c=>c.slug)])].map(slug=>({slug}))}
