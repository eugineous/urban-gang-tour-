import type { Metadata } from 'next';
import Link from '@/ui/components/DocumentLink';
import { metadataForPath, metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { SITE } from '@/lib/site';
import TourPhotoStream from '@/app/_components/TourPhotoStream';
import {galleryRelease,privateGalleryProjection} from '@/lib/server/gallery-renderer-projection';
import PublishedGallery from '@/app/_components/PublishedGallery';
import ManagedFilms from '@/app/_components/ManagedFilms';
import { photoCursor,publishedMediaWindow } from '@/lib/server/gallery-window';
import { GALLERY_COLLECTIONS, galleryCollectionsByCategory, chronologicalCollections, galleryEventDateLabel, galleryEventLocationLabel, isEventCollection, type GalleryCollection } from '@/data/gallery-collections';
import type { ExtraCollection } from '@/ui/components/GalleryCollections';
import GalleryArtwork from './GalleryArtwork';
import GalleryEntryLightbox from './GalleryEntryLightbox';
import GalleryVideoOverlay from './GalleryVideoOverlay';
import {
  byNewest, featuredVideo, galleryType, isReel, libraryVideos, formatVideoDate,
  VIDEO_CATEGORIES, type GalleryType, type LibraryVideo,
} from '@/lib/shared/video-library';
import { instagramGallery } from './instagram-collections';
import media from '@/ui/data/media-library.json';
import { VideoCard } from './VideoCard';
import styles from './gallery.module.css';

const PATH = '/gallery';
const EVENT_CATEGORIES = new Set(['High schools', 'Campus', 'Live events', 'Brand activation']);
const FILTERS = [{id:'schools',label:'Schools',category:'High schools'},{id:'campus',label:'Campus',category:'Campus'},{id:'live',label:'Live events',category:'Live events'},{id:'brands',label:'Brand activations',category:'Brand activation'}] as const;
type AlbumFilter=typeof FILTERS[number]['id'];
function filterOf(value:unknown){return FILTERS.find(f=>f.id===value);}
function browseUrl(type:GalleryType,filter?:AlbumFilter,term=''){const q=new URLSearchParams();if(type!=='all')q.set('type',type);if(filter)q.set('category',filter);if(term)q.set('album',term);return PATH+(q.size?'?'+q:'');}
type Props = { searchParams: Promise<{ type?: string | string[]; after?: string | string[]; q?: string | string[]; album?: string | string[]; category?:string|string[] }> };

export const revalidate = 0;

const VIEW_META: Record<Exclude<GalleryType, 'all'>, { title: string; description: string; label: string }> = {
  videos: {
    label: 'Videos',
    title: 'Videos: tour episodes, event films and reels | Urban Gang Tour',
    description: 'Browse existing Urban Gang Tour tour episodes, event films, crew reels and archive footage.',
  },
  photos: {
    label: 'Photos',
    title: 'Photos: school tours, campus events and hosts | Urban Gang Tour',
    description: 'Photo collections from Urban Gang Tour school stops, campus nights, live events, brand activations and our hosts Eugine Micah and Lucy Ogunde.',
  },
  events: {
    label: 'Events',
    title: 'Event galleries: schools, campuses and live shows | Urban Gang Tour',
    description: 'Photos and films from each Urban Gang Tour stop: high schools, campus tours, live events and brand activations.',
  },
};

function viewOf(value: string | string[] | undefined): GalleryType {
  return galleryType(Array.isArray(value) ? value[0] : value);
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const base = galleryRelease?metadataForPath(PATH):await metadataForPathDynamic(PATH);
  const type = viewOf((await searchParams).type);
  if (type === 'all') return base;
  const view = VIEW_META[type], url = `${SITE.domain}${PATH}?type=${type}`;
  return {
    ...base, title: view.title, description: view.description,
    alternates: { ...base.alternates, canonical: url },
    openGraph: { ...base.openGraph, title: view.title, description: view.description, url },
    twitter: { ...base.twitter, title: view.title, description: view.description },
  };
}

function SectionHead({ id, title, note, more }: { id: string; title: string; note?: string; more?: { href: string; label: string } }) {
  return <div className={styles.sectionHead}>
    <div><h2 id={id} lang="en-KE">{title}</h2>{note && <p lang="en-KE">{note}</p>}</div>
    {more && <Link className={styles.more} href={more.href}>{more.label} →</Link>}
  </div>;
}

function VideoGrid({ videos, reels = false }: { videos: readonly LibraryVideo[]; reels?: boolean }) {
  return <ul className={`${styles.grid} ${reels ? styles.reels : ''}`}>
    {videos.map(video => <li key={video.id}><VideoCard video={video}/></li>)}
  </ul>;
}

/** Keep the exact already-published album cover, sourced from the same public
 * collection record. No new archive photograph is promoted into a cover. */
function CollectionGrid({ collections, extra = [], eager = false }: { collections: readonly GalleryCollection[]; extra?: readonly ExtraCollection[]; eager?:boolean }) {
  const card=(collection:GalleryCollection|ExtraCollection)=>{
    const content=<>
      <span className={styles.archivePhoto}><GalleryArtwork title={collection.title} category={collection.category} src={collection.cover.display} srcSet={collection.cover.srcSet} originalSrc={collection.cover.src} width={collection.cover.width} height={collection.cover.height} alt={collection.cover.alt} position={collection.cover.objectPosition} eager={eager}/></span>
      <span className={styles.archiveText}><small lang="en-KE">{collection.category}</small><strong lang="en-KE">{collection.title}</strong>
        {'description' in collection&&isEventCollection(collection)&&<><span className={styles.eventFacts}>{galleryEventDateLabel(collection)}<br/>{galleryEventLocationLabel(collection)}</span></>}
        <span className={styles.archiveAction}>{collection.category==='High schools'?'View school photos':'View album'} <span aria-hidden="true">↗</span></span></span>
    </>;
    return collection.images?.length?<GalleryEntryLightbox key={collection.slug} collection={{...collection,images:collection.images}} className={styles.archiveCard}>{content}</GalleryEntryLightbox>:<Link key={collection.slug} className={styles.archiveCard} href={`/gallery/${collection.slug}`} data-archive-link={collection.slug}>{content}</Link>;
  };
  return <div className={styles.collectionGrid}>{collections.map(card)}{extra.map(card)}</div>;
}
function AlbumSearch({type,term,filter}:{type:GalleryType;term:string;filter?:AlbumFilter}){
  return <form className={styles.albumSearch} role="search" action="/gallery#gallery-archive" method="get" aria-label="Find an archive album">
    <input type="hidden" name="type" value={type==='videos'?'events':type}/>{filter&&<input type="hidden" name="category" value={filter}/>}
    <label className={styles.srOnly} htmlFor="gallery-album-search">Find an archive album</label>
    <input id="gallery-album-search" name="album" type="search" defaultValue={term} maxLength={100} placeholder="Find your school or event"/>
    <button type="submit">Search</button>
  </form>;
}

export default async function Page({ searchParams }: Props) {
  const params=await searchParams;
  const type=viewOf(params.type);
  const filter=filterOf(params.category);
  const validInput=(params.after===undefined||typeof params.after==='string')&&(params.q===undefined||typeof params.q==='string');
  const term=typeof params.q==='string'?params.q.trim().slice(0,100):'';
  const albumTerm=typeof params.album==='string'?params.album.trim().slice(0,100):'';
  const albumNeedle=albumTerm.toLowerCase();
  const albumOnly=!!albumTerm||!!filter;
  const after=typeof params.after==='string'?params.after:null;
  let validCursor=validInput;
  try{photoCursor(after)}catch{validCursor=false}
  const [instagram, filmPage]=await Promise.all([
    instagramGallery(),
    type==='videos'&&validCursor?(galleryRelease?Promise.resolve(privateGalleryProjection().films):publishedMediaWindow(after,term,'films').catch(()=>null)):Promise.resolve(null),
  ]);
  const managed=filmPage?.photos||[];
  const base="/gallery?type=videos"+(term?"&q="+encodeURIComponent(term):"");


  // Instagram reels that repeat a YouTube upload (same caption) are shown once.
  const library = libraryVideos().filter(video=>video.category!=='Urban News'&&video.collection!=='urban-news');
  const titles = new Set(library.map(video => video.title.toLowerCase().slice(0, 40)));
  const videos = byNewest([...library, ...instagram.videos.filter(video => !titles.has(video.title.toLowerCase().slice(0, 40)))]);
  // This already published campus film has no recorded upload date. Keep
  // it out of the chronological feed and dated VideoObject metadata.
  const clip = media.assets.find(a => a.id === 'M068' && a.collection === 'machakos-campus' && a.kind === 'video' && !a.adult);
  const episode = featuredVideo(library);
  const featured = clip?.poster ? {
    id: clip.id, title: 'Campus Rave 3 at Machakos University',
    description: 'From the stage, the camera follows the crowd as the front rows wave back.',
    source: {type: 'file' as const, src: clip.src}, poster: clip.poster,
    width: clip.width, height: clip.height, duration: clip.duration,
    category: 'Event films' as const, collection: clip.collection, origin: 'media-library',
  } : episode;
  const rest = videos.filter(video => video.id !== episode?.id);
  // Keep the full episode in reach even when new imports fill the grid.
  if (episode && featured !== episode) rest.unshift(episode);
  const films = rest.filter(video => !isReel(video)), reels = rest.filter(isReel);

  const matchesAlbum=(collection:GalleryCollection|ExtraCollection)=>(!filter||collection.category===filter.category)&&(!albumNeedle||[collection.title,collection.category,'year' in collection?collection.year:'','place' in collection?collection.place:''].join(' ').toLowerCase().includes(albumNeedle));
  const groups = galleryCollectionsByCategory().map(group=>({...group,collections:group.collections.filter(matchesAlbum)})).filter(group=>group.collections.length>0);
  const instagramAlbums=instagram.collections.filter(matchesAlbum);
  const eventGroups = groups.filter(group => EVENT_CATEGORIES.has(group.category));
  const eventCollections = chronologicalCollections(eventGroups.flatMap(group => group.collections));
  const newestEvents=chronologicalCollections(GALLERY_COLLECTIONS.filter(c=>isEventCollection(c)&&!!c.date)).slice(0,2);
  const datedUploads=videos.filter(v=>!!formatVideoDate(v.date)&&(v.origin.startsWith('youtube:')||v.origin==='instagram-archive')).slice(0,2);


  const chips: Array<{ type: GalleryType; label: string; count?: number }> = [
    { type: 'all', label: 'All' },
    { type: 'videos', label: 'Videos' },
    { type: 'photos', label: 'Photos' },
    { type: 'events', label: 'Events' },
  ];

  const heading = filter?.label||(type === 'all' ? 'Gallery' : VIEW_META[type].label);
  const photoFeed=!albumOnly&&(type==='all'||type==='photos')&&validCursor?(galleryRelease?<TourPhotoStream first={privateGalleryProjection().photos} initialAfter={after} initialTerm={term}/>:await PublishedGallery({only:'photos',after,term})):null;

  return (
    <>
      <JsonLd data={[
        ...structuredDataForPath(PATH),
        {
          '@context': 'https://schema.org', '@type': 'CollectionPage', name: `Urban Gang Tour ${heading.toLowerCase()}`,
          url: `${SITE.domain}${PATH}${type === 'all' ? '' : `?type=${type}`}`,
          ...(type === 'all' || type === 'photos' || type === 'events' ? {
            hasPart: (type === 'events' ? eventCollections : GALLERY_COLLECTIONS).map(collection => ({
              '@type': 'ImageGallery', name: collection.title, url: `${SITE.domain}/gallery/${collection.slug}`,
              image:`${SITE.domain}${collection.cover.src}`,
            })),
          } : {}),
        },
      ]} />
      <div className={`public-page ${styles.page}`} data-gallery-release={galleryRelease}>
        <nav className={`wrap ${styles.crumbs}`} aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span>
          {type === 'all' ? <span aria-current="page">Gallery</span> : <><Link href={PATH}>Gallery</Link><span aria-hidden="true">/</span><span aria-current="page">{heading}</span></>}
        </nav>
        <header className={`wrap ${styles.intro}`}>
          <p className={styles.eyebrow}>Urban Gang Tour · Media</p>
          <h1>{heading}</h1>
          <p lang="en-KE">Find your school, event, photos and films.</p>
          {type!=='videos'&&<AlbumSearch type={type} term={albumTerm} filter={filter?.id}/>}
          <ul className={styles.chips} aria-label="Gallery views">
            {chips.map(chip => <li key={chip.type}>
              <Link className={styles.chip} href={browseUrl(chip.type)} aria-current={!filter&&chip.type === type ? 'page' : undefined} >
                {chip.label}{typeof chip.count === 'number' && <small>{chip.count}</small>}
              </Link>
            </li>)}
          </ul>
          {type!=='videos'&&<nav className={styles.categoryFilters} aria-label="Find school or event albums">{FILTERS.map(f=><Link key={f.id} href={browseUrl('events',f.id)} aria-current={filter?.id===f.id?'page':undefined}>{f.label}</Link>)}</nav>}
        </header>

        {!albumOnly&&<section className={`wrap ${styles.latest}`} aria-labelledby="gallery-latest">
          <header className={styles.latestHeading}><h2 id="gallery-latest">Latest</h2></header>
          <div className={styles.latestLanes}>
          {type!=='videos'&&<section aria-labelledby="gallery-latest-events"><h3 id="gallery-latest-events">Latest recorded events</h3><CollectionGrid collections={newestEvents} eager/></section>}
          {(type==='all'||type==='videos')&&<section aria-labelledby="gallery-latest-uploads"><h3 id="gallery-latest-uploads">Latest dated uploads</h3><div className={styles.latestUploads}>{datedUploads.map(v=><GalleryVideoOverlay key={v.id} video={v} className={styles.latestUpload} ariaLabel={'Watch '+v.title}><span className={styles.uploadCover}><GalleryArtwork title={v.title} category="Published film" src={v.poster} width={v.width} height={v.height} eager/></span><span><small>Published {formatVideoDate(v.date)}</small><strong>{v.title}</strong><span aria-hidden="true">Watch film ↗</span></span></GalleryVideoOverlay>)}</div></section>}
          </div>
        </section>}
        {type === 'all' && <>
          <section id="gallery-archive" className={`wrap ${styles.section}`} aria-labelledby="gallery-archive-title">
            <SectionHead id="gallery-archive-title" title={albumOnly?'Search results':'Explore event albums'}/>
            {albumTerm&&eventCollections.length===0&&GALLERY_COLLECTIONS.filter(c=>!EVENT_CATEGORIES.has(c.category)&&matchesAlbum(c)).length===0&&instagramAlbums.length===0&&<p role="status" className={styles.empty}>No archive albums match this filter.</p>}
          </section>
          {!!eventCollections.length&&<section className={`wrap ${styles.section}`} aria-labelledby="gallery-events-preview">
            <SectionHead id="gallery-events-preview" title="Event archive" more={{ href: `${PATH}?type=events`, label: 'All event galleries' }}/>
            <CollectionGrid collections={eventCollections}/>
          </section>}
          {(GALLERY_COLLECTIONS.some(c=>!EVENT_CATEGORIES.has(c.category)&&matchesAlbum(c))||instagramAlbums.length>0)&&<section className={`wrap ${styles.section}`} aria-labelledby="gallery-photos-preview">
            <SectionHead id="gallery-photos-preview" title="Other albums" more={{ href: `${PATH}?type=photos`, label: 'All photos' }}/>
            <CollectionGrid collections={GALLERY_COLLECTIONS.filter(c => !EVENT_CATEGORIES.has(c.category)&&matchesAlbum(c))} extra={instagramAlbums}/>
          </section>}
        </>}

        {!albumOnly&&(type==='all'||type==='photos') && (validCursor?photoFeed:<p className={styles.empty} role="status">Invalid page link. <a href="/gallery?type=photos">Back to photos</a></p>)}

        {!albumOnly&&(type === 'all' || type === 'videos') && featured && <section className="wrap" aria-label="Featured film"><VideoCard video={featured} featured episode={featured === episode ? undefined : episode}/></section>}

        {type === 'all' && !albumOnly && <>
          <section className={`wrap ${styles.section}`} aria-labelledby="gallery-latest-films">
            <SectionHead id="gallery-latest-films" title="Archive films" more={{ href: `${PATH}?type=videos`, label: 'All videos' }}/>
            <VideoGrid videos={films.slice(0, 4)}/>
          </section>
          {reels.length > 0 && <section className={`wrap ${styles.section}`} aria-labelledby="gallery-latest-reels">
            <SectionHead id="gallery-latest-reels" title="Reels" more={{ href: `${PATH}?type=videos#gallery-reels`, label: 'More reels' }}/>
            <VideoGrid videos={reels.slice(0, 4)} reels/>
          </section>}
        </>}

        {type === 'videos' && <>
          {VIDEO_CATEGORIES.map(category => {
            const rows = films.filter(video => video.category === category);
            if (!rows.length) return null;
            const id = 'gallery-films-' + category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            return <section key={category} className={`wrap ${styles.section}`} aria-labelledby={id}>
              <SectionHead id={id} title={category} note={`${rows.length} film${rows.length === 1 ? '' : 's'}`}/>
              <VideoGrid videos={rows}/>
            </section>;
          })}
          {reels.length > 0 && <section id="gallery-reels" className={`wrap ${styles.section}`} aria-labelledby="gallery-reels-title">
            <SectionHead id="gallery-reels-title" title="Reels" note={`${reels.length} vertical films`}/>
            <VideoGrid videos={reels} reels/>
          </section>}
          <section id="latest-published-films" className={`wrap ${styles.section} ${styles.publishedFilms}`} aria-label="Published films">
            <h2>Published films</h2>
            <form role="search" method="get" action="/gallery#latest-published-films" className={styles.albumSearch}>
              <input type="hidden" name="type" value="videos"/>
              <input type="search" name="q" defaultValue={term} maxLength={100} aria-label="Search published films"/>
              <button type="submit">Search</button>
            </form>
            {!validCursor?<p role="status">Invalid page link.</p>:filmPage===null?<p role="status">Published films could not be checked right now.</p>:!managed.length?<p role="status">No published films on this page.</p>:<ManagedFilms films={managed}/>}
            <nav aria-label="Published films pages">
              {after&&<a className={styles.more} href={base+"#latest-published-films"}>Back to first page</a>}
              {filmPage?.next&&<a className={styles.more} href={base+"&after="+encodeURIComponent(filmPage.next)+"#latest-published-films"}>Next page</a>}
            </nav>
          </section>
        </>}

        {type === 'photos' && <>
          <section id="gallery-archive" className={`wrap ${styles.section}`} aria-label="Archive albums"><SectionHead id="gallery-archive-title" title="Photo albums"/>{albumTerm&&groups.length===0&&instagramAlbums.length===0&&<p className={styles.empty} role="status">No archive albums match this filter.</p>}</section>
          {eventCollections.length>0&&<section className={`wrap ${styles.section}`} aria-labelledby="gallery-photo-events"><SectionHead id="gallery-photo-events" title="Event archive"/><CollectionGrid collections={eventCollections}/></section>}
          {groups.filter(group=>!EVENT_CATEGORIES.has(group.category)).map(group=>{const id='gallery-photos-'+group.category.toLowerCase().replace(/[^a-z0-9]+/g,'-');return <section key={group.category} className={`wrap ${styles.section}`} aria-labelledby={id}><SectionHead id={id} title={group.category}/><CollectionGrid collections={group.collections}/></section>})}
          {instagramAlbums.length > 0 && <section className={`wrap ${styles.section}`} aria-labelledby="gallery-photos-instagram">
            <SectionHead id="gallery-photos-instagram" title="Instagram"/>
            <CollectionGrid collections={[]} extra={instagramAlbums}/>
          </section>}
        </>}

        {type === 'events' && <>
          <section id="gallery-archive" className={`wrap ${styles.section}`} aria-label="Event archives"><SectionHead id="gallery-archive-title" title={filter?.label||'Event albums'}/>{albumOnly&&eventGroups.length===0&&<p className={styles.empty} role="status">No archive albums match this filter.</p>}</section>
          <section className={`wrap ${styles.section}`} aria-labelledby="gallery-event-records"><SectionHead id="gallery-event-records" title="Browse albums"/><CollectionGrid collections={eventCollections}/></section>
          <p className={`wrap ${styles.section}`}><Link className={styles.more} href="/events">Upcoming events and tickets →</Link></p>
        </>}
        <aside className={`wrap ${styles.bottomCallout}`}><div><p>Urban Gang Tour</p><h2>See what’s next.</h2><p>Explore upcoming events and ticket availability.</p></div><Link href="/events">Browse events ↗</Link></aside>
      </div>
    </>
  );
}
