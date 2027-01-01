import type { Metadata } from 'next';
import Link from 'next/link';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { SITE } from '@/lib/site';
import PublishedGallery from '@/app/_components/PublishedGallery';
import ManagedFilms from '@/app/_components/ManagedFilms';
import { photoCursor,publishedMediaWindow } from '@/lib/server/gallery-window';
import { GALLERY_COLLECTIONS, galleryCollectionsByCategory, type GalleryCollection } from '@/data/gallery-collections';
import { GalleryCollectionCard, type ExtraCollection } from '@/ui/components/GalleryCollections';
import { GalleryThumb } from '@/ui/components/GalleryLightbox';
import {
  byNewest, featuredVideo, galleryType, isReel, libraryVideos, videoObjectJsonLd,
  VIDEO_CATEGORIES, type GalleryType, type LibraryVideo,
} from '@/lib/shared/video-library';
import { instagramGallery } from './instagram-collections';
import media from '@/ui/data/media-library.json';
import { VideoCard } from './VideoCard';
import styles from './gallery.module.css';

const PATH = '/gallery';
const EVENT_CATEGORIES = new Set(['High schools', 'Campus', 'Live events', 'Brand activation']);
type Props = { searchParams: Promise<{ type?: string | string[]; after?: string | string[]; q?: string | string[] }> };

export const revalidate = 0;

const VIEW_META: Record<Exclude<GalleryType, 'all'>, { title: string; description: string; label: string }> = {
  videos: {
    label: 'Videos',
    title: 'Videos: tour episodes, event films and reels | Urban Gang Tour',
    description: 'Every Urban Gang Tour film in one place: school tour episodes, Urban News with Eugine Micah and Lucy Ogunde, campus and event films, crew reels and archive footage.',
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
  const base = await metadataForPathDynamic(PATH);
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

function CollectionGrid({ collections, extra = [] }: { collections: readonly GalleryCollection[]; extra?: readonly ExtraCollection[] }) {
  return <div className="ugt-gallery-collections" style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,280px),1fr))' }}>
    {collections.map(collection => <GalleryCollectionCard key={collection.slug} collection={collection}/>)}
    {extra.map(collection => <Link key={collection.slug} href={`/gallery/${collection.slug}`} style={{ display: 'grid', gap: 10, color: 'inherit', textDecoration: 'none', minWidth: 0 }}>
      <span className={styles.frame}><GalleryThumb image={collection.cover}/></span>
      <span className={styles.title} lang="en-KE">{collection.title}</span>
      <span className={styles.meta} lang="en-KE">{collection.category} · {collection.films ? `${collection.films} film${collection.films === 1 ? '' : 's'}` : `${collection.photos} photo${collection.photos === 1 ? '' : 's'}`}</span>
    </Link>)}
  </div>;
}

export default async function Page({ searchParams }: Props) {
  const params=await searchParams;
  const type=viewOf(params.type);
  const validInput=(params.after===undefined||typeof params.after==='string')&&(params.q===undefined||typeof params.q==='string');
  const term=typeof params.q==='string'?params.q.trim().slice(0,100):'';
  const after=typeof params.after==='string'?params.after:null;
  let validCursor=validInput;
  try{photoCursor(after)}catch{validCursor=false}
  const [instagram, filmPage]=await Promise.all([
    instagramGallery(),
    type==='videos'&&validCursor?publishedMediaWindow(after,term,'films').catch(()=>null):Promise.resolve(null),
  ]);
  const managed=filmPage?.photos||[];
  const base="/gallery?type=videos"+(term?"&q="+encodeURIComponent(term):"");


  // Instagram reels that repeat a YouTube upload (same caption) are shown once.
  const library = libraryVideos();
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

  const groups = galleryCollectionsByCategory();
  const eventGroups = groups.filter(group => EVENT_CATEGORIES.has(group.category));
  const eventCollections = eventGroups.flatMap(group => group.collections);


  const chips: Array<{ type: GalleryType; label: string; count?: number }> = [
    { type: 'all', label: 'All' },
    { type: 'videos', label: 'Videos' },
    { type: 'photos', label: 'Photos' },
    { type: 'events', label: 'Events', count: eventCollections.length },
  ];

  const shownVideos = type === 'videos' ? videos : type === 'all' ? [featured === episode ? episode : undefined, ...films.slice(0, 6), ...reels.slice(0, 6)].filter((v): v is LibraryVideo => !!v) : [];
  const videoLd = shownVideos.map(video => videoObjectJsonLd(video, SITE.domain)).filter(Boolean);
  const heading = type === 'all' ? 'Gallery' : VIEW_META[type].label;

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
              image: `${SITE.domain}${collection.cover.src}`,
            })),
          } : {}),
        },
        ...(videoLd.length ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Urban Gang Tour videos', itemListElement: videoLd.map((item, index) => ({ '@type': 'ListItem', position: index + 1, item })) }] : []),
      ]} />
      <div className={`public-page ${styles.page}`}>
        <nav className={`wrap ${styles.crumbs}`} aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span>
          {type === 'all' ? <span aria-current="page">Gallery</span> : <><Link href={PATH}>Gallery</Link><span aria-hidden="true">/</span><span aria-current="page">{heading}</span></>}
        </nav>
        <header className={`wrap ${styles.intro}`}>
          <p className="eyebrow">Photos &amp; films</p>
          <h1>{heading}</h1>
          <p lang="en-KE">{type === 'all'
            ? 'Explore school tour episodes, campus nights and live shows with Urban Gang Tour.'
            : VIEW_META[type].description}</p>
          <ul className={styles.chips} aria-label="Gallery views">
            {chips.map(chip => <li key={chip.type}>
              <Link className={styles.chip} href={chip.type === 'all' ? PATH : `${PATH}?type=${chip.type}`} aria-current={chip.type === type ? 'page' : undefined} prefetch={false}>
                {chip.label}{typeof chip.count === 'number' && <small>{chip.count}</small>}
              </Link>
            </li>)}
          </ul>
        </header>

        {(type === 'all' || type === 'videos') && featured && <section className="wrap" aria-label="Featured film"><VideoCard video={featured} featured eager episode={featured === episode ? undefined : episode}/></section>}

        {type === 'all' && <>
          <section className={`wrap ${styles.section}`} aria-labelledby="gallery-latest-films">
            <SectionHead id="gallery-latest-films" title="Latest films" more={{ href: `${PATH}?type=videos`, label: 'All videos' }}/>
            <VideoGrid videos={films.slice(0, 6)}/>
          </section>
          {reels.length > 0 && <section className={`wrap ${styles.section}`} aria-labelledby="gallery-latest-reels">
            <SectionHead id="gallery-latest-reels" title="Reels" more={{ href: `${PATH}?type=videos#gallery-reels`, label: 'More reels' }}/>
            <VideoGrid videos={reels.slice(0, 6)} reels/>
          </section>}
          <section className={`wrap ${styles.section}`} aria-labelledby="gallery-events-preview">
            <SectionHead id="gallery-events-preview" title="Events" more={{ href: `${PATH}?type=events`, label: 'All event galleries' }}/>
            <CollectionGrid collections={eventCollections.slice(0, 6)}/>
          </section>
          <section className={`wrap ${styles.section}`} aria-labelledby="gallery-photos-preview">
            <SectionHead id="gallery-photos-preview" title="Photos" more={{ href: `${PATH}?type=photos`, label: 'All photos' }}/>
            <CollectionGrid collections={GALLERY_COLLECTIONS.filter(c => !EVENT_CATEGORIES.has(c.category)).slice(0, 6)} extra={instagram.collections.slice(0, 3)}/>
          </section>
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
          <section id="latest-published-films" className="wrap section" aria-label="Published films">
            <form role="search" method="get" action="/gallery#latest-published-films">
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
          {groups.map(group => {
            const id = 'gallery-photos-' + group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            return <section key={group.category} className={`wrap ${styles.section}`} aria-labelledby={id}>
              <SectionHead id={id} title={group.category}/>
              <CollectionGrid collections={group.collections}/>
            </section>;
          })}
          {instagram.collections.length > 0 && <section className={`wrap ${styles.section}`} aria-labelledby="gallery-photos-instagram">
            <SectionHead id="gallery-photos-instagram" title="Instagram"/>
            <CollectionGrid collections={[]} extra={instagram.collections}/>
          </section>}
          {validCursor?<PublishedGallery only="photos" after={after} term={term}/>:<p role="status">Invalid page link. <a href="/gallery?type=photos">Back to photos</a></p>}
        </>}

        {type === 'events' && <>
          {eventGroups.map(group => {
            const id = 'gallery-events-' + group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            return <section key={group.category} className={`wrap ${styles.section}`} aria-labelledby={id}>
              <SectionHead id={id} title={group.category} note={`${group.collections.length} event${group.collections.length === 1 ? '' : 's'}`}/>
              <CollectionGrid collections={group.collections}/>
            </section>;
          })}
          <p className={`wrap ${styles.section}`}><Link className={styles.more} href="/events">Upcoming events and tickets →</Link></p>
        </>}
      </div>
    </>
  );
}
