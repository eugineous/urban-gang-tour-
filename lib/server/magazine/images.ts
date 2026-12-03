// Which pictures the magazine may print. Only images we already hold rights
// to, each with its credit:
//  - our own uploads (story, event and campaign media in the upload store),
//  - our bundled site assets and branded Urban News story cards,
//  - licensed photos from the Urban News photo library (data/urban-news-photos.json),
//    credited exactly as the library records them.
// Anything else (an external URL, a publisher photo, an unknown path) is refused
// and the page falls back to our edition card.
import photos from '@/data/urban-news-photos.json';
import type {MagazineEdition,MagazineImage} from '@/lib/shared/magazine';

type Photo={path?:string;small?:string;alt?:string;credit?:string;license?:string;licenseLabel?:string};
const LICENSED=new Map<string,Photo>();
for(const photo of Object.values(photos as Record<string,Photo>)){
 if(!photo?.license||!photo.credit||!photo.alt)continue;
 for(const path of [photo.path,photo.small])if(typeof path==='string'&&path.startsWith('/news/photos/'))LICENSED.set(path,photo);
}
const SAFE_PATH=/^\/[A-Za-z0-9][A-Za-z0-9/_.,-]{0,300}$/;
const OWNED=[/^\/media\/(?:admin-stories|admin-events|admin-campaigns|admin-products|gallery|promo-hero)\//,/^\/assets\//,/^\/news-cards\//];

function sitePath(value:unknown):string|null{
 if(typeof value!=='string')return null;
 let path=value.trim();
 if(/^https:\/\/(?:www\.)?urbangangtour\.co\.ke\//.test(path)){try{const url=new URL(path);if(url.search||url.hash)return null;path=url.pathname}catch{return null}}
 if(!SAFE_PATH.test(path)||path.includes('..')||path.includes('//'))return null;
 return path;
}
/** A rights-checked image for the magazine, or null when we cannot prove the right to print it. */
export function magazineImage(src:unknown,alt:unknown,fallbackAlt:string):MagazineImage|null{
 const path=sitePath(src);if(!path)return null;
 const text=(typeof alt==='string'&&alt.trim()?alt.trim():fallbackAlt).slice(0,200);
 const licensed=LICENSED.get(path);
 if(licensed)return {src:path,alt:licensed.alt||text,credit:'Photo: '+licensed.credit+(licensed.licenseLabel?' ('+licensed.licenseLabel+')':'')};
 if(path.startsWith('/news/photos/'))return null;
 if(path.startsWith('/news-cards/'))return {src:path,alt:text,credit:'Graphic: Urban News'};
 if(OWNED.some(rule=>rule.test(path)))return {src:path,alt:text,credit:'Image: Urban Gang Tour'};
 return null;
}
/** Our branded edition card, used when a story has no image we can print. */
export function editionCard(edition:MagazineEdition):MagazineImage{
 return {src:'/news-cards/'+edition+'-v1-4x3.jpg',alt:'Urban News '+(edition==='kenya'?'Kenya':edition==='east-africa'?'East Africa':'Global')+' edition graphic',credit:'Graphic: Urban News'};
}
export const chartCard=():MagazineImage=>({src:'/news-cards/chart-v1-4x3.jpg',alt:'Urban News chart graphic',credit:'Graphic: Urban News'});
