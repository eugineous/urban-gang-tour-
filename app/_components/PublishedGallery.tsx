import TourPhotoStream from './TourPhotoStream';
import {photoWindow} from '@/lib/server/gallery-window';
import {MessageText} from '@/ui/i18n/MessageText';
import {mediaMessages} from '@/ui/i18n/catalogues/media';
import {publishedGallery} from '@/lib/server/published-gallery';
import {PhotoGallery} from './PhotoGallery';
import ManagedFilms from './ManagedFilms';
/**
 * Admin-published photos and films. `only="photos"` is the /gallery?type=photos
 * view (films live in the Videos view there, so they are not listed twice).
 */
export default async function PublishedGallery({only}:{only?:'photos'}={}){
 if(only==='photos'){
   const first=await photoWindow(null,'').catch(()=>null);
   return first===null||first.photos.length?<TourPhotoStream first={first}/>:null;
 }
 const photos=await publishedGallery({strict:true}).catch(()=>null);
 if(photos===null)return <section className="wrap section" aria-label="Latest uploads"><p role="status">Latest uploads could not be checked right now. Explore the featured collections while the service recovers.</p></section>;
 if(!photos.length)return null;
 const films=photos.filter(photo=>photo.mediaType),images=photos.filter(photo=>!photo.mediaType);

 if(films.length)return <>{images.length>0&&<section className="wrap section" aria-labelledby="latest-published-photos"><h2 id="latest-published-photos"><MessageText catalogue={mediaMessages} message="latestPhotos"/></h2><PhotoGallery photos={images.map(photo=>({...photo,id:String(photo.id)}))}/></section>}<ManagedFilms films={films}/></>;
 return <section className="wrap section" aria-labelledby="latest-published-photos"><h2 id="latest-published-photos"><MessageText catalogue={mediaMessages} message="latestPhotos"/></h2><PhotoGallery photos={images.map(photo=>({...photo,id:String(photo.id)}))}/></section>;
}
