import photos from '@/data/urban-news-photos.json';
import {entityKey,namedEntities} from './text';

/**
 * Story art comes only from the owned/licensed photo library (Wikimedia Commons
 * files with credit and licence). Publisher photos are never fetched. With no
 * match the story carries no image and readers see the branded placeholder.
 */
export type EngineImage={key:string;path:string;alt:string;credit:string;license:string;licenseLabel:string;source:string};
type Photo={path:string;alt:string;credit?:string;license?:string;licenseLabel?:string;source?:string};
const library=Object.entries(photos as Record<string,Photo>)
 .filter(([,photo])=>typeof photo.path==='string'&&photo.path.startsWith('/news/photos/')&&!!photo.license&&!!photo.alt)
 .map(([key,photo])=>({key,photo,names:namedEntities(photo.alt).map(entityKey).filter(name=>name.length>3),alt:entityKey(photo.alt)}));

export function libraryImageFor(entities:readonly string[]):EngineImage|null{
 for(const entity of entities){
  const wanted=entityKey(entity);
  // A single short word ("Diamond") is too ambiguous on its own.
  // Single names must match a single-name library subject exactly (e.g. Stonebwoy).
  if(wanted.length<4)continue;
  const multi=wanted.includes(' ');
  const match=library.find(row=>row.names.some(name=>name===wanted||multi&&(name.startsWith(wanted+' ')||wanted.startsWith(name+' ')))||multi&&(' '+row.alt+' ').includes(' '+wanted+' '));
  if(match)return {key:match.key,path:match.photo.path,alt:match.photo.alt,credit:match.photo.credit??'',license:match.photo.license!,licenseLabel:match.photo.licenseLabel??'',source:match.photo.source??''};
 }
 return null;
}
