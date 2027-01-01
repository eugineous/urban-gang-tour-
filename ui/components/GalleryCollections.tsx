// Server-rendered gallery index and collection pages built from
// data/gallery-collections.ts. Every card is a real <a href> to its own URL.
import Link from 'next/link';
import {MessageText} from '@/ui/i18n/MessageText';
import {mediaMessages} from '@/ui/i18n/catalogues/media';
import {
  GALLERY_COLLECTIONS, galleryCollectionsByCategory, galleryMeta, galleryEventDateLabel, galleryEventLocationLabel, isEventCollection, chronologicalCollections,
  type GalleryCollection, type GalleryImage,
} from '@/data/gallery-collections';
import {GalleryLightbox, GalleryThumb} from './GalleryLightbox';
import SchoolAlbumAccess from '@/app/gallery/SchoolAlbumAccess';
import {ShareActions} from './ShareActions';
import {MediaFilm} from './MediaLibrary';
import styles from './Gallery.module.css';

const CATEGORY_MESSAGE = {
  'High schools': 'category.school', Campus: 'category.campus', 'Live events': 'category.live',
  'Brand activation': 'category.brand', Hosts: 'category.hosts', 'From the archive': 'archive',
} as const;

function anchor(category:string) { return 'gallery-' + category.toLowerCase().replace(/[^a-z0-9]+/g, '-'); }

export type ExtraCollection = {slug:string;title:string;category:string;cover:GalleryImage;photos:number;films:number;images?:GalleryImage[]};

export function GalleryCollectionCard({collection, eager = false}:{collection:GalleryCollection;eager?:boolean}) {
  const meta = galleryMeta(collection);
  return <Link className={styles.collectionCard} href={`/gallery/${collection.slug}`}>
    <span className={styles.frame}><GalleryThumb image={collection.cover} eager={eager}/></span>
    <span className={styles.cardText}>
      <small><span lang="en-KE">{collection.category}</span>{meta && <> · <span lang="en-KE">{meta}</span></>}</small>
      <strong lang="en-KE">{collection.title}</strong>
      <span className={styles.count}><MessageText catalogue={mediaMessages} message="mediaCount" values={{photos: collection.images.length + collection.posters.length, films: collection.films.length}}/></span>
    </span>
  </Link>;
}

function ExtraCard({collection}:{collection:ExtraCollection}) {
  return <Link className={styles.collectionCard} href={`/gallery/${collection.slug}`}>
    <span className={styles.frame}><GalleryThumb image={collection.cover}/></span>
    <span className={styles.cardText}>
      <small lang="en-KE">{collection.category}</small>
      <strong lang="en-KE">{collection.title}</strong>
      <span className={styles.count}><MessageText catalogue={mediaMessages} message="mediaCount" values={{photos: collection.photos, films: collection.films}}/></span>
    </span>
  </Link>;
}

function Breadcrumbs({collection}:{collection?:GalleryCollection}) {
  return <nav className={`wrap breadcrumbs ${styles.crumbs}`} aria-label="Breadcrumb">
    <Link href="/"><MessageText catalogue={mediaMessages} message="home"/></Link><span aria-hidden="true">/</span>
    {collection
      ? <><Link href="/gallery"><MessageText catalogue={mediaMessages} message="gallery"/></Link><span aria-hidden="true">/</span><span lang="en-KE" aria-current="page">{collection.title}</span></>
      : <span aria-current="page"><MessageText catalogue={mediaMessages} message="gallery"/></span>}
  </nav>;
}

export function GalleryIndex({extra = []}:{extra?:ExtraCollection[]}) {
  const groups = galleryCollectionsByCategory();
  const firstSlug = groups[0]?.collections[0]?.slug;
  return <div className={styles.page}>
    <Breadcrumbs/>
    <header className={`wrap ${styles.intro}`}>
      <p className="eyebrow"><MessageText catalogue={mediaMessages} message="photosFilms"/></p>
      <h1><MessageText catalogue={mediaMessages} message="galleryTitle"/></h1>
      <p><MessageText catalogue={mediaMessages} message="gallerySummary"/></p>
      <nav className={styles.jump} aria-label="Gallery sections">
        {groups.map(group => <a key={group.category} href={`#${anchor(group.category)}`}><MessageText catalogue={mediaMessages} message={CATEGORY_MESSAGE[group.category]}/></a>)}
      </nav>
    </header>
    {groups.map(group => <section key={group.category} id={anchor(group.category)} className={`wrap ${styles.section}`} aria-labelledby={anchor(group.category) + '-title'}>
      <h2 id={anchor(group.category) + '-title'}><MessageText catalogue={mediaMessages} message={CATEGORY_MESSAGE[group.category]}/></h2>
      <div className={styles.collectionGrid}>{group.collections.map(collection => <GalleryCollectionCard key={collection.slug} collection={collection} eager={collection.slug === firstSlug}/>)}</div>
    </section>)}
    {extra.length > 0 && <section className={`wrap ${styles.section}`} aria-labelledby="gallery-instagram-title">
      <h2 id="gallery-instagram-title" lang="en-KE">Instagram</h2>
      <div className={styles.collectionGrid}>{extra.map(collection => <ExtraCard key={collection.slug} collection={collection}/>)}</div>
    </section>}
    <section className={`archive-callout wrap ${styles.callout}`}>
      <div>
        <p className="eyebrow"><MessageText catalogue={mediaMessages} message="brandsInstitutions"/></p>
        <h2><MessageText catalogue={mediaMessages} message="commercialWork"/></h2>
        <p><MessageText catalogue={mediaMessages} message="productionSummary"/></p>
      </div>
      <Link className="button" href="/work-with-us"><MessageText catalogue={mediaMessages} message="viewCampaigns"/></Link>
    </section>
  </div>;
}

const enquiry = {
  'High schools': ['school', 'Book the tour'],
  Campus: ['campus', 'Plan a campus show'],
  'Brand activation': ['commercial', 'Plan a brand activation'],
  'Live events': ['public', 'Plan a live event'],
  Hosts: ['hosts', 'Book the hosts'],
  'From the archive': ['school', 'Book the tour'],
} as const;

// Existing owned episodes only. An album with no verified film gets its
// photo recap, never an unrelated school's episode or a guessed URL.
const episodes: Record<string,string> = {
  'school-loreto': 'yt-P7a9iFNE33g',
  'school-koinange': 'yt-JSMflLGKaAw',
};

export function GalleryCollectionView({collection}:{collection:GalleryCollection}) {
  const meta = galleryMeta(collection);
  const [intent, action] = enquiry[collection.category];
  const episode = episodes[collection.slug];
  const recap = episode ? `/gallery?type=videos#video-${episode}` : collection.films.length ? '#collection-films' : '#collection-photos';
  const related = chronologicalCollections(GALLERY_COLLECTIONS.filter(other => other.category === collection.category && other.slug !== collection.slug)).slice(0, 3);
  const more = related.length ? related : GALLERY_COLLECTIONS.filter(other => other.slug !== collection.slug).slice(0, 3);
  return <div className={styles.page}>
    <Breadcrumbs collection={collection}/>
    <header className={`wrap ${styles.intro}`}>
      <p className="eyebrow"><span lang="en-KE">{collection.category}</span>{meta && <> · <span lang="en-KE">{meta}</span></>}</p>
      <h1 lang="en-KE">{collection.title}</h1>
      <p lang="en-KE">{collection.description}</p>
      {isEventCollection(collection)&&<div className={styles.eventCoverage} lang="en-KE"><strong>{galleryEventDateLabel(collection)}</strong><span>{galleryEventLocationLabel(collection)}</span><small>Archive event date, not a photograph publication date.</small></div>}
      <p className={styles.source} lang="en-KE">
        {collection.category === 'High schools' ? 'School visit by Urban Gang Tour. ' : ''}
        Photos{collection.films.length ? ' and films' : ''} from the Urban Gang Tour archive. {collection.source}
      </p>
      {!!collection.sourceLinks?.length&&<ul className={styles.sources}>{collection.sourceLinks.map(link=><li key={link.href}><a href={link.href} target="_blank" rel="noopener noreferrer">{link.label} ↗</a></li>)}</ul>}
      <div className={styles.actions} lang="en-KE">
        <a href={recap}>{episode ? 'Watch the full episode' : collection.films.length ? 'Watch recap' : 'View photo recap'}</a>
        <Link href={`/book?type=${intent}`}>{action} →</Link>
      </div>
      <ShareActions title={collection.title} path={`/gallery/${collection.slug}`} labelMessage="share.collection"/>
    </header>
    <section className={`wrap ${styles.section}`} aria-labelledby="collection-photos">
      <h2 id="collection-photos"><MessageText catalogue={mediaMessages} message="photos"/></h2>
      <GalleryLightbox images={collection.images} title={collection.title} schoolSlug={collection.category==='High schools'?collection.slug:undefined}/>
      {collection.category==='High schools'&&<SchoolAlbumAccess slug={collection.slug}/>}
    </section>
    {collection.films.length > 0 && <section className={`wrap ${styles.section}`} aria-labelledby="collection-films">
      <h2 id="collection-films"><MessageText catalogue={mediaMessages} message="watchEvent"/></h2>
      <div className="film-grid">{collection.films.map(id => <MediaFilm key={id} id={id}/>)}</div>
    </section>}
    {collection.posters.length > 0 && <section className={`wrap ${styles.section}`} aria-labelledby="collection-posters">
      <h2 id="collection-posters"><MessageText catalogue={mediaMessages} message="posters"/></h2>
      <p className={styles.source}><MessageText catalogue={mediaMessages} message="archiveWarning"/></p>
      <GalleryLightbox images={collection.posters} title={collection.title} variant="poster"/>
    </section>}
    {collection.category === 'High schools' && <p className={`wrap ${styles.source}`}><Link href="/tour-stops" lang="en-KE">See every school tour stop</Link></p>}
    <section className={`wrap ${styles.section}`} aria-labelledby="collection-more">
      <h2 id="collection-more"><MessageText catalogue={mediaMessages} message="exploreArchive"/></h2>
      <div className={styles.collectionGrid}>{more.map(other => <GalleryCollectionCard key={other.slug} collection={other}/>)}</div>
      <p><Link href="/gallery"><MessageText catalogue={mediaMessages} message="backGallery"/></Link></p>
    </section>
  </div>;
}
