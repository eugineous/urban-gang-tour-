import TourPhotoStream from './TourPhotoStream';
import {photoWindow} from '@/lib/server/gallery-window';
import {publishedFilms} from '@/lib/server/published-gallery';
import ManagedFilms from './ManagedFilms';
/**
 * Admin-published photos and films. `only="photos"` is the /gallery?type=photos
 * view (films live in the Videos view there, so they are not listed twice).
 */
export default async function PublishedGallery({only,after=null,term=''}:{only?:'photos';after?:string|null;term?:string}={}){
 const [first,films]=await Promise.all([
  photoWindow(after,term).catch(()=>null),
  only==='photos'?Promise.resolve([]):publishedFilms({strict:true}).catch(()=>null),
 ]);
 if(only==='photos')return <TourPhotoStream key={(after||'')+'|'+term} first={first} initialAfter={after} initialTerm={term}/>;
 if(first!==null&&!first.photos.length&&films!==null&&!films.length)return null;
 return <>
  {(first===null||first.photos.length>0)&&<TourPhotoStream first={first}/>}
  {films===null?<section className="wrap section" aria-label="Latest films"><p role="status">Latest films could not be checked right now.</p></section>:films.length>0&&<ManagedFilms films={films}/>}
 </>;
}
