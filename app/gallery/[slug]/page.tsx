import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import library from '@/ui/data/media-library.json';
import {instagramCatalog} from '@/lib/instagram-archive';
import {readPublicInstagramArchive} from '@/lib/server/instagram-archive';
import {RenderedPage} from '@/app/_components/RenderedPage';
import {SITE} from '@/lib/site';
type Props={params:Promise<{slug:string}>};
async function lookup(slug:string){const own=library.collections.find(c=>c.slug===slug);if(own)return{collection:own,archive:undefined};if(!/^instagram-\d{5,40}(?:_\d{5,40})?$/.test(slug))return null;const archive=await readPublicInstagramArchive();const collection=instagramCatalog(archive).collections.find(c=>c.slug===slug);return collection?{collection,archive}:null}
// "Photos & Videos" keeps a gallery title distinct from an event page that shares the collection's name.
export async function generateMetadata({params}:Props):Promise<Metadata>{const {slug}=await params;const found=await lookup(slug);if(!found)return {title:'Collection not found',alternates:{canonical:`https://urbangangtour.co.ke/gallery/${slug}`}};const title=`${found.collection.title} Photos & Videos | Urban Gang Tour`,description=`Videos and photographs from ${found.collection.title}. Explore the Urban Gang Tour archive.`;return {title,description,alternates:{canonical:`https://urbangangtour.co.ke/gallery/${slug}`},openGraph:{type:'website',siteName:SITE.name,title,description,url:`https://urbangangtour.co.ke/gallery/${slug}`,images:[{url:SITE.defaultOg}]},twitter:{card:'summary_large_image',title,description,images:[SITE.defaultOg]}}}
export default async function Page({params}:Props){const {slug}=await params;const found=await lookup(slug);if(!found)notFound();return <RenderedPage pathName={'/gallery/'+slug} initialInstagramArchive={found.archive}/>}
export function generateStaticParams(){return library.collections.map(c=>({slug:c.slug}))}
