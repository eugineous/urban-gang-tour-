import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {EditionFront,editionMetadata,type EditionProps} from '../_edition/edition-page';
export const dynamic='force-dynamic';

/** Urban News East Africa edition: Uganda, Tanzania, Rwanda, Burundi, South Sudan, Somalia and Ethiopia. */
export async function generateMetadata(props:EditionProps={}):Promise<Metadata>{
 if(!urbanNewsEnabled())return {title:'Urban News',robots:{index:false,follow:true}};
 return editionMetadata('ea',props);
}
export default async function EastAfricaEdition({searchParams}:EditionProps={}){
 if(!urbanNewsEnabled())notFound();
 return EditionFront({edition:'ea',params:await searchParams});
}
