// Public gallery collections built only from Urban Gang Tour's own media.
//
// Sources, in order of authority:
//  1. ui/data/media-library.json (owned event, campus, brand and host media
//     with stable ids; the existing /gallery/<slug> URLs come from here).
//  2. ui/data/tour-timeline.json (school tour stops with recorded dates).
//  3. Watermarked school-tour photographs in /assets/gal and /assets/news2,
//     named by file. Only a school named in the file name is stated; nothing
//     else (people, dates, places) is inferred.
//
// Deliberately excluded: logos and partner marks (including every gambling
// brand), payment marks, icons, document templates and design-assets copies,
// generated illustrations, merchandise and product photography, crew
// headshots, third-party Urban News photos, adult or betting campaign films
// and any duplicate of a file already listed. Captions name an event, place
// or year only when the repository records it; people are never named except
// the two hosts in their own host collections.
import {formatVideoDate} from '@/lib/shared/video-library';
import library from '@/ui/data/media-library.json';
import timeline from '@/ui/data/tour-timeline.json';
import focus from '@/ui/data/image-focus.json';
import {focalPosition} from '@/ui/lib/focal';
import {cfImage, cfSrcSet} from '@/lib/img';

export const GALLERY_CATEGORIES = ['High schools', 'Campus', 'Live events', 'Brand activation', 'Hosts', 'From the archive'] as const;
export type GalleryCategory = (typeof GALLERY_CATEGORIES)[number];

export type GalleryImage = {
  id: string;
  /** Original owned file. */
  src: string;
  /** Default display file: a build-generated WebP variant when one exists. */
  display: string;
  /** Responsive WebP variants, or '' when the file has none. */
  srcSet: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  kind: 'photograph' | 'poster';
  /** object-position that keeps the recorded focal point inside a 16:9 frame. */
  objectPosition: string;
};

export type GalleryCollection = {
  slug: string;
  title: string;
  category: GalleryCategory;
  place?: string;
  year?: number;
  date?: string;
  endDate?: string;
  sourceLinks?: readonly {label:string;href:string}[];
  description: string;
  cover: GalleryImage;
  images: GalleryImage[];
  posters: GalleryImage[];
  /** media-library ids of non-adult event films, played with the existing film player. */
  films: string[];
  /** Short evidence note shown under the description. */
  source: string;
};

type LibraryAsset = { id: string; kind: string; src: string; poster: string | null; width: number; height: number; collection: string; title: string; adult: boolean };
const assets = library.assets as LibraryAsset[];
const focalPoints = focus as Record<string, { x: number; y: number }>;
const tourStops = timeline.entries as Array<{ id: string; name: string; status: string; date: string | null; venue: string | null; image: string | null }>;

/** A focal point re-expressed for a 16:9 card. Falls back to the centre. */
function framePosition(src: string, width: number, height: number) {
  const point = focalPoints[src];
  return point ? focalPosition(point, width, height, 1600, 900) : '50% 50%';
}

function image(id: string, src: string, width: number, height: number, alt: string, caption: string, kind: GalleryImage['kind'] = 'photograph'): GalleryImage {
  return { id, src, display: cfImage(src, 960), srcSet: cfSrcSet(src), width, height, alt, caption, kind, objectPosition: framePosition(src, width, height) };
}

// Media-library files are already compressed WebP; the edge resizer is not
// guaranteed, so they are served as stored.
function libraryImage(asset: LibraryAsset, index: number, total: number, title: string, label: string): GalleryImage {
  const poster = asset.kind === 'poster';
  return {
    id: asset.id, src: asset.src, display: asset.src, srcSet: '', width: asset.width, height: asset.height,
    alt: poster ? `Original event poster ${index} of ${total}, ${title}` : `Photograph ${index} of ${total} from ${title}`,
    caption: label,
    kind: poster ? 'poster' : 'photograph',
    objectPosition: framePosition(asset.src, asset.width, asset.height),
  };
}

type LibraryCollection = { slug: string; title: string; category: GalleryCategory; place?: string; year?: number; date?: string; endDate?:string; sourceLinks?:readonly {label:string;href:string}[]; description: string; coverId: string; source: string };

// Titles, places and years come from the event's own poster text, the
// collection record or tour-timeline.json; anything not recorded is left out.
const LIBRARY_COLLECTIONS: LibraryCollection[] = [
  { slug: 'tibs-campus', title: 'Campus Rave 2 at Thika Institute of Business Studies', category: 'Campus', place: 'Thika Institute of Business Studies, Thika', year: 2023, date: '2023-03-10', description: 'Performances, DJ sets and the crowd at Campus Rave 2 on the Thika Institute of Business Studies (TIBS) campus.', coverId: 'M120', source: 'Original Campus Rave 2 poster M121 records 10 March 2023 and Thika Institute of Business Studies.' },
  { slug: 'kips-campus-rave', title: 'Campus Rave at KIPS Technical College', category: 'Campus', place: 'KIPS Technical College, KPCU Building, Haile Selassie Avenue', year: 2023, date: '2023-02-17', description: 'Campus Rave at KIPS Technical College: the stage, the audience and the original line-up artwork.', coverId: 'M025', source: 'Original KIPS Campus Rave posters M006–M008 record 17 February 2023 and KPCU Building, Haile Selassie Avenue.' },
  { slug: 'machakos-campus', title: 'Campus Rave 3 at Machakos University', category: 'Campus', place: 'Machakos University, Machakos',year:2023,date:'2023-04-06', description: 'Night-time live performances and audience views at Campus Rave 3, Machakos University.', coverId: 'M049', source: 'Original Campus Rave 3 posters M040–M041 record Thursday 6 April and Machakos University. Verified PPP TV upload on 6 April 2023 corroborates the year.',sourceLinks:[{label:'PPP TV dated event record',href:'https://www.youtube.com/watch?v=d2saOp7UdgI'}] },
  { slug: 'uon-mr-miss-2022', title: 'Mr & Miss University of Nairobi 2022', category: 'Campus', place: 'University of Nairobi', year: 2022, description: 'The runway, live hosting and arena setting of Mr & Miss University of Nairobi 2022.', coverId: 'M073', source: 'Event name and year from the archive collection record.' },
  { slug: 'nairobi-choirs', title: 'Nairobi Battle of the Choirs', category: 'Live events', place: 'KICC, Nairobi', year:2023,date:'2023-04-09',endDate:'2023-04-10', description: 'Live music and stage production from the Nairobi Battle of the Choirs Easter festival at KICC.', coverId: 'M105', source: 'Original festival poster M099 records 9 and 10 April 2023 at KICC.' },
  { slug: 'tecno-uon', title: 'Tecno Spark 10 launch at the University of Nairobi', category: 'Brand activation', place: 'University of Nairobi Graduation Square',year:2023,date:'2023-03-17', description: 'A campus product launch: the stage build, performers and the crowd.', coverId: 'M164', source: 'Archive collection records the TECNO launch; University of Nairobi’s event calendar records 17 March at Graduation Square, and TECNO’s dated March 2023 press release corroborates the launch year.',sourceLinks:[{label:'University of Nairobi event calendar',href:'https://studentlife.uonbi.ac.ke/event/tecno-music-concert-launch-spark-10'},{label:'TECNO March 2023 launch announcement',href:'https://www.tecno.com/news/press/news/tecnos-brand-new-spark-10-series-the-ultimate-high-performance-selfie-phone-for-gen-z/'}] },
  { slug: 'infinix-kicc', title: 'Infinix Hot 30 at KICC', category: 'Brand activation', place: 'KICC, Nairobi',year:2023,date:'2023-04-07', description: 'Brand launch moments and live appearances at the Infinix Hot 30 launch.', coverId: 'M003', source: 'Archive collection records the KICC launch; Infinix’s official news index dates its Kenya Hot 30 launch announcement 7 April 2023.',sourceLinks:[{label:'Infinix dated news index',href:'https://vn.infinixmobility.com/news'}] },
  { slug: 'urban-news', title: 'Eugine Micah & Lucy Ogunde on Urban News', category: 'Hosts', description: 'Studio portraits of the Urban News hosts, Eugine Micah and Lucy Ogunde, on set.', coverId: 'M203', source: 'Host portraits from the Urban News archive.' },
  { slug: 'hosts-commercial', title: 'Eugine Micah & Lucy Ogunde: studio photography', category: 'Hosts', description: 'Studio photography of the hosts.', coverId: 'M229', source: 'Host photography from the commercial archive.' },
];

function fromLibrary(def: LibraryCollection): GalleryCollection {
  const rows = assets.filter(asset => asset.collection === def.slug && !asset.adult);
  const label = [def.title, def.place, def.year].filter(Boolean).join(' · ');
  const photos = rows.filter(asset => asset.kind === 'photograph');
  const posters = rows.filter(asset => asset.kind === 'poster');
  const images = photos.map((asset, index) => libraryImage(asset, index + 1, photos.length, def.title, label));
  const posterImages = posters.map((asset, index) => libraryImage(asset, index + 1, posters.length, def.title, label));
  const cover = images.find(item => item.id === def.coverId) || images[0];
  // The chosen cover leads the grid so the card and the first lightbox frame match.
  return {
    slug: def.slug, title: def.title, category: def.category, place: def.place, year: def.year, date: def.date,endDate:def.endDate,sourceLinks:def.sourceLinks, description: def.description,
    cover, images: [cover, ...images.filter(item => item !== cover)], posters: posterImages,
    films: rows.filter(asset => asset.kind === 'video').map(asset => asset.id), source: def.source,
  };
}

// The four completed tour stops recorded in tour-timeline.json keep their
// existing /gallery/school-<id> URLs.
const SCHOOL_DIMENSIONS = { width: 615, height: 820 };
function fromTimeline(id: string): GalleryCollection | null {
  const stop = tourStops.find(entry => entry.id === id && entry.status === 'completed' && entry.image);
  if (!stop || !stop.image) return null;
  const year = stop.date ? Number(stop.date.slice(0, 4)) : undefined;
  const place = stop.venue || undefined;
  const caption = [`Urban Gang Tour at ${stop.name}`, place, year].filter(Boolean).join(' · ');
  const cover = image(`S-${id}`, stop.image, SCHOOL_DIMENSIONS.width, SCHOOL_DIMENSIONS.height, `Urban Gang Tour at ${stop.name}`, caption);
  return {
    slug: `school-${id}`, title: stop.name, category: 'High schools', place, year, date: stop.date || undefined,
    description: `A completed Urban Gang Tour school stop at ${stop.name}.`, cover, images: [cover], posters: [], films: [],
    source: 'Completed school stop and event date from the repository tour timeline (public/v25-template.html and data/events.json).',
  };
}

// School-tour photographs named after a school in the file name only.
const NAMED_SCHOOL_PHOTOS: Array<{ slug: string; title: string; file: string; width: number; height: number }> = [
  { slug: 'school-maimahiu-boys', title: 'Mai Mahiu Boys', file: '/assets/gal/maimahiu-boys.jpg', width: 615, height: 820 },
  { slug: 'school-maimahiu-girls', title: 'Mai Mahiu Girls', file: '/assets/gal/maimahiu-girls.jpg', width: 615, height: 820 },
  { slug: 'school-ngeya-girls', title: 'Ngeya Girls', file: '/assets/gal/ngeya.jpg', width: 820, height: 820 },
  { slug: 'school-st-augustine', title: 'St Augustine', file: '/assets/gal/staugustine.jpg', width: 820, height: 547 },
];

function fromNamedSchool(def: (typeof NAMED_SCHOOL_PHOTOS)[number]): GalleryCollection {
  const cover = image(def.slug, def.file, def.width, def.height, `Urban Gang Tour school visit at ${def.title}`, `Urban Gang Tour at ${def.title}`);
  return {
    slug: def.slug, title: def.title, category: 'High schools', description: `An Urban Gang Tour school visit at ${def.title}.`,
    cover, images: [cover], posters: [], films: [], source: 'School named in the archive photograph’s file name; date not recorded.',
  };
}

// Watermarked archive photographs with no recorded school, date or event.
// Captions describe only what is visible.
const ARCHIVE_PHOTOS: Array<[file: string, width: number, height: number, caption: string]> = [
  ['/assets/gal/g-runway.jpg', 615, 820, 'On the runway'],
  ['/assets/gal/xp-dance.jpg', 615, 820, 'Performing on stage'],
  ['/assets/gal/campus-rave.jpg', 615, 820, 'Addressing the crowd'],
  ['/assets/gal/crew.jpg', 615, 820, 'On stage in front of the crowd'],
  ['/assets/gal/festival-colours.jpg', 615, 820, 'Facing the crowd'],
  ['/assets/gal/g-winning.jpg', 615, 820, 'On the stage'],
  ['/assets/gal/news-bg.jpg', 615, 820, 'Hosting outdoors'],
  ['/assets/gal/g-crowning.jpg', 820, 820, 'At the judges’ table'],
  ['/assets/gal/drkiano.jpg', 820, 820, 'A crown and an Urban Gang sash'],
  ['/assets/gal/g-street.jpg', 615, 820, 'Outdoor gathering'],
  ['/assets/gal/g-trees.jpg', 609, 820, 'Tree planting'],
  ['/assets/news2/eugine-feature.webp', 1080, 1440, 'Eugine Micah on stage'],
  ['/assets/news2/lucy-feature.webp', 1080, 1440, 'Lucy Ogunde with the tour'],
  ['/assets/news2/mascot.webp', 1080, 1440, 'The tour mascot'],
  ['/assets/news2/moyo.webp', 1440, 960, 'Team photograph'],
  ['/assets/news2/synapse.webp', 1440, 1920, 'Sashes on stage'],
];

function archiveCollection(): GalleryCollection {
  const images = ARCHIVE_PHOTOS.map(([file, width, height, caption], index) =>
    image(`archive-${index + 1}`, file, width, height, `${caption}, Urban Gang Tour archive photograph`, caption));
  return {
    slug: 'tour-archive', title: 'From the Urban Gang Tour archive', category: 'From the archive',
    description: 'Stage moments, hosting and community days from the tour. Where and when each photograph was taken is not recorded, so none is claimed.',
    cover: images[0], images, posters: [], films: [], source: 'Watermarked Urban Gang Tour photographs without event records.',
  };
}

export const GALLERY_COLLECTIONS: readonly GalleryCollection[] = [
  ...['koinange', 'loreto', 'gituamba', 'lari'].map(fromTimeline).filter((collection): collection is GalleryCollection => collection !== null),
  ...NAMED_SCHOOL_PHOTOS.map(fromNamedSchool),
  ...LIBRARY_COLLECTIONS.map(fromLibrary),
  archiveCollection(),
].filter(collection => collection.images.length > 0 && collection.slug !== 'urban-news');

export function galleryCollection(slug: string): GalleryCollection | undefined {
  return GALLERY_COLLECTIONS.find(collection => collection.slug === slug);
}

export function galleryCollectionsByCategory(): Array<{ category: GalleryCategory; collections: GalleryCollection[] }> {
  return GALLERY_CATEGORIES
    .map(category => ({ category, collections: GALLERY_COLLECTIONS.filter(collection => collection.category === category) }))
    .filter(group => group.collections.length > 0);
}

/** "Thika · 2023" style line for cards and headers. */
export function galleryMeta(collection: Pick<GalleryCollection, 'place' | 'year' | 'date'>): string {
  return [collection.place, collection.date ? formatVideoDate(collection.date) : collection.year].filter(Boolean).join(' · ');
}

export function galleryCounts() {
  return {
    collections: GALLERY_COLLECTIONS.length,
    photographs: GALLERY_COLLECTIONS.reduce((sum, collection) => sum + collection.images.length, 0),
    posters: GALLERY_COLLECTIONS.reduce((sum, collection) => sum + collection.posters.length, 0),
    films: GALLERY_COLLECTIONS.reduce((sum, collection) => sum + collection.films.length, 0),
    byCollection: Object.fromEntries(GALLERY_COLLECTIONS.map(collection => [collection.slug, collection.images.length])),
  };
}

/** Date of the depicted event, not upload/publication. A year alone sorts
 * after exact dates; records with no year or date remain at the end. */
export function chronologicalCollections<T extends Pick<GalleryCollection,'date'|'year'>>(rows:readonly T[]):T[]{
 return rows.map((row,index)=>({row,index})).sort((a,b)=>{
  const rank=(r:T)=>r.date?2:r.year?1:0;
  return rank(b.row)-rank(a.row)||(b.row.date||'').localeCompare(a.row.date||'')||(b.row.year||0)-(a.row.year||0)||a.index-b.index;
 }).map(({row})=>row);
}
export function galleryEventDateLabel(collection:Pick<GalleryCollection,'date'|'endDate'|'year'>):string{
 if(collection.date){const start=formatVideoDate(collection.date),end=collection.endDate?formatVideoDate(collection.endDate):'';return 'Event date: '+start+(end?' – '+end:'')}
 if(collection.year)return 'Event year: '+collection.year+' (day and month not recorded)';
 return 'Event date not recorded';
}
export function galleryEventLocationLabel(collection:Pick<GalleryCollection,'place'>):string{
 return collection.place?'Location: '+collection.place:'Location not recorded';
}
export function isEventCollection(collection:Pick<GalleryCollection,'category'>):boolean{
 return ['High schools','Campus','Live events','Brand activation'].includes(collection.category);
}
