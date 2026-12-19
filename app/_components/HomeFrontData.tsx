// Pure selection rules for the Release 2 home page. No React state, no I/O:
// the server page passes in records it has already read, and tests call these
// directly. Every section has a defined non-empty fallback.
import mediaLibrary from '@/ui/data/media-library.json';
import {normalizePosterUrl,posterUrl} from '@/lib/partner-events';
import {blockedNewsMaterial,cleanNewsText,newsAuthorSlug,NEWS_AUTHORS,publishedNewsImage} from '@/lib/shared/urban-news-editing';
import {editionFor,newsEdition} from '@/lib/shared/news-preferences';
import {homepageUpcomingEvents} from '@/ui/lib/home-discovery';
import {focalPosition} from '@/ui/lib/focal';
import imageFocus from '@/ui/data/image-focus.json';
import {ownedEventPresentation,type OwnedEvent} from '@/ui/lib/owned-event-presentation';
import promotionHolds from '@/ui/data/home-promotion-holds.json';

const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const SLUG=/^[a-z0-9-]{1,80}$/;

type LibraryAsset={id:string;src:string;title?:string;adult?:boolean;kind?:string};
function librarySrc(id:string,fallback:string){
  const item=(mediaLibrary.assets as LibraryAsset[]).find(asset=>asset.id===id);
  return item&&!item.adult&&item.kind!=='video'&&item.src.startsWith('/')?item.src:fallback;
}

type FocusPoint={x:number;y:number};
const FOCUS=imageFocus as Record<string,FocusPoint|undefined>;
/** Avatar crop for an owned photo: the recorded face focus when there is one, else the given point. */
export function presenterObjectPosition(src:string,width:number,height:number,fallback:FocusPoint,frame=88){
  const point=FOCUS[src];
  const focus=point&&Number.isFinite(point.x)&&Number.isFinite(point.y)?point:fallback;
  return focalPosition(focus,width,height,frame,frame);
}
function presenter(name:string,slug:string,image:string,width:number,height:number,focus:FocusPoint){
  return {name,href:'/author/'+slug,role:'Host · Urban News',image,width,height,objectPosition:presenterObjectPosition(image,width,height,focus)};
}
/**
 * The only two bylines, each with their own small owned headshot (640x640,
 * under 70 KB) rather than the full-size duo photos from the library.
 */
export const HOME_PRESENTERS=[
  presenter('Eugine Micah','eugine-micah','/assets/team/eugine.jpg',640,640,{x:.5,y:.32}),
  presenter('Lucy Ogunde','lucy-ogunde','/assets/team/lucy.jpg',640,640,{x:.5,y:.28}),
] as const;

/** Owned archive photograph used when no event record can be read at all. */
export const HOME_ARCHIVE_FALLBACK={
  title:'Mr & Miss UoN 2022',
  summary:'Runway, live hosting and an arena-scale campus night from the Urban Gang Tour archive.',
  href:'/gallery/uon-mr-miss-2022',
  image:librarySrc('M073','/assets/gal/campus-rave.jpg'),
} as const;

function heldPromotion(event:OwnedEvent){
  return promotionHolds.some(hold=>hold.slug===text(event.slug)&&hold.image===text(event.image));
}

/** Completed public events, newest first. Postponed and malformed records never appear. */
export function homeRecentEvents(events:OwnedEvent[],now:number,limit=8):OwnedEvent[]{
  if(!Number.isFinite(now)||now<=0)return [];
  const seen=new Set<string>();
  return events.filter(event=>{
    if(!event||typeof event!=='object'||!text(event.name)||!SLUG.test(text(event.slug))||heldPromotion(event))return false;
    const view=ownedEventPresentation(event,now);
    return view.publicEvent&&view.past&&!!view.dateTime&&event.status!=='postponed';
  }).sort((a,b)=>text(b.eventDate).localeCompare(text(a.eventDate))).filter(event=>{
    const slug=text(event.slug);if(seen.has(slug))return false;seen.add(slug);return true;
  }).slice(0,Math.max(0,Math.min(12,Math.floor(limit))));
}

export type HomeEventRail={mode:'upcoming'|'recent'|'none';events:OwnedEvent[]};
/** Upcoming events first; when nothing is scheduled, the most recent public events. */
export function homeEventRail(events:OwnedEvent[],now:number,limit=8):HomeEventRail{
  const upcoming=homepageUpcomingEvents(events,now,limit);
  if(upcoming.length)return {mode:'upcoming',events:upcoming};
  const recent=homeRecentEvents(events,now,limit);
  return recent.length?{mode:'recent',events:recent}:{mode:'none',events:[]};
}

export type HomeHeroEvent={event:OwnedEvent;past:boolean;image:string};
/** The first event in an ordered list, preferring one with artwork only when it shares that first date. */
function headline(events:OwnedEvent[]){
  const first=events[0];
  if(!first)return null;
  const withArt=events.find(event=>safePoster(event.image));
  return withArt&&text(withArt.eventDate)===text(first.eventDate)?withArt:first;
}
/**
 * The hero's headline event: the next upcoming event, with or without artwork
 * (a record without artwork shows the branded tile); only when nothing is
 * upcoming, the most recent public event. Artwork never promotes an old show
 * over the real next one. Null only when no public event exists at all.
 */
export function homeHeroEvent(events:OwnedEvent[],now:number):HomeHeroEvent|null{
  const next=headline(homepageUpcomingEvents(events,now,12));
  if(next)return {event:next,past:false,image:safePoster(next.image)};
  const recent=headline(homeRecentEvents(events,now,12));
  return recent?{event:recent,past:true,image:safePoster(recent.image)}:null;
}

/** Up to three recent public events beside the headline event, never repeating it. */
export function homeHeroRecent(events:OwnedEvent[],now:number,exclude?:OwnedEvent|null,limit=3){
  const skip=text(exclude?.slug);
  return homeRecentEvents(events,now,limit+1).filter(event=>text(event.slug)!==skip).slice(0,limit);
}

export function safePoster(value:unknown){
  const image=normalizePosterUrl(text(value));
  return image&&posterUrl(image)?image:'';
}

export type HomeStoryInput={href:string;headline?:string;summary?:string;description?:string;section?:string;image?:string;imageAlt?:string;imageSrcSet?:string;newsCountry?:string;datePublished?:string;authorSlug?:string};
export type HomeStory={href:string;headline:string;summary:string;section:string;image:string;imageAlt:string;imageSrcSet?:string;edition:string;editionHref:string;datePublished:string;byline?:{name:string;href:string}};

/** Readers see the edition (Kenya, East Africa, Global), never the internal source country. */
function homeStoryEdition(country?:string){
  const edition=newsEdition(editionFor(country));
  return {edition:edition.name,editionHref:edition.path};
}
/** Only Eugine Micah or Lucy Ogunde; an unknown author shows no byline rather than "Newsroom". */
function homeStoryByline(author?:string){
  const slug=author==='eugine-micah'||author==='lucy-ogunde'?author:newsAuthorSlug(author);
  return slug?{byline:{name:NEWS_AUTHORS[slug].name,href:NEWS_AUTHORS[slug].href}}:{};
}

const SAFE_HREF=/^\/news\/[A-Za-z0-9%._~\/-]{1,300}$/;
/**
 * Reader-facing story cards: cleaned of entities, HTML and markdown marks,
 * gambling/adult material removed, owned or approved image paths only (otherwise
 * the branded tile), unique links, newest-first order kept from the desk.
 */
export function homeStories(stories:readonly HomeStoryInput[],limit=5):HomeStory[]{
  const seen=new Set<string>(),result:HomeStory[]=[];
  for(const story of stories){
    if(!story||typeof story.href!=='string'||!SAFE_HREF.test(story.href)||story.href.includes('..')||seen.has(story.href))continue;
    const headline=cleanNewsText(story.headline);
    const summary=cleanNewsText(story.summary||story.description);
    if(!headline||blockedNewsMaterial(headline,summary,story.section))continue;
    seen.add(story.href);
    // Own photos, library images, or the first-party Urban News story card (/news-cards/…).
    const image=story.image&&(publishedNewsImage(story.image)||(/^\/(?:media-library|assets)\//.test(story.image)||/^\/news-cards\/[a-z-]+-v\d+-[0-9x-]+\.jpg$/.test(story.image)?story.image:''));
    result.push({
      href:story.href,headline,summary:summary===headline?'':summary,section:cleanNewsText(story.section)||'News',
      image:image||'',imageAlt:image?cleanNewsText(story.imageAlt):'',imageSrcSet:image?story.imageSrcSet:undefined,
      ...homeStoryEdition(story.newsCountry),datePublished:typeof story.datePublished==='string'?story.datePublished:'',
      ...homeStoryByline(story.authorSlug),
    });
    if(result.length>=limit)break;
  }
  return result;
}

const SECTION_NAMES:Record<string,string>={sport:'Sport',sports:'Sport',music:'Music',screen:'Screen',style:'Style',culture:'Culture',news:'News'};
export function homeSectionName(section:string){
  const key=section.toLowerCase().trim();
  return SECTION_NAMES[key]||(key?key[0].toUpperCase()+key.slice(1):'News');
}

const storyDate=new Intl.DateTimeFormat('en-KE',{day:'numeric',month:'short',timeZone:'Africa/Nairobi'});
export function homeStoryDate(value:string){
  const time=Date.parse(value);
  return Number.isFinite(time)?storyDate.format(new Date(time)):'';
}
