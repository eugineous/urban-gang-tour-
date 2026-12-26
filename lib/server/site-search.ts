import {readPublicEvents} from './public-events';
import {readPublicProducts} from './public-products';
import {frontCatalogue} from './front-catalogue';
import {publishedGallery} from './published-gallery';
import {GALLERY_COLLECTIONS} from '@/data/gallery-collections';
import {PRESENTER_BIOGRAPHIES} from '@/ui/lib/presenter-biography';
import library from '@/ui/data/media-library.json';
import {normalizeSiteQuery,searchPublicSite,type SiteSearchInput} from '@/lib/shared/site-search';

export async function readSiteSearch(query:unknown,now:number){
 const q=normalizeSiteQuery(query);
 if(!q)return{query:q,results:[],unavailable:false};
 const isolated=process.env.UGT_FRONT_RENDERER==='true';
 const [events,products,gallery]=await Promise.allSettled([
   isolated?frontCatalogue<SiteSearchInput['events'][number]>('events'):readPublicEvents(),
   isolated?frontCatalogue<SiteSearchInput['products'][number]>('products'):readPublicProducts(),
   isolated?Promise.resolve([]):publishedGallery({strict:true})
 ]);
 return {
   query:q,
   unavailable:[events,products,gallery].some(source=>source.status==='rejected'),
   results:searchPublicSite({
     albums:GALLERY_COLLECTIONS,
     events:events.status==='fulfilled'?events.value:[],
     products:products.status==='fulfilled'?products.value:[],
     films:library.assets,
     people:Object.values(PRESENTER_BIOGRAPHIES),
     managedFilms:gallery.status==='fulfilled'?gallery.value:[]
   },q,now)
 };
}
