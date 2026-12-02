import {execFileSync} from 'node:child_process';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';
const archiveState = vi.hoisted(() => ({read: async (): Promise<unknown> => null}));
vi.mock('@/lib/server/instagram-archive', () => ({readPublicInstagramArchive: () => archiveState.read()}));
import {instagramCollections} from '@/app/gallery/instagram-collections';
import library from '@/ui/data/media-library.json';
import {
  GALLERY_COLLECTIONS, GALLERY_CATEGORIES, galleryCollection, galleryCollectionsByCategory, galleryCounts, galleryMeta,
} from '@/data/gallery-collections';
import {GalleryLightbox} from '@/ui/components/GalleryLightbox';
import {GalleryCollectionView, GalleryIndex} from '@/ui/components/GalleryCollections';
import {generateMetadata, generateStaticParams} from '@/app/gallery/[slug]/page';

// public/ and assets/ may be outside a sparse checkout; git still knows every tracked file.
const tracked = new Set(execFileSync('git', ['ls-files', 'public', 'assets'], {encoding: 'utf8', maxBuffer: 1 << 26}).split('\n'));
const onDisk = (src: string) => tracked.has(src.startsWith('/assets/') ? src.slice(1) : 'public' + src);
const everyImage = GALLERY_COLLECTIONS.flatMap(collection => [...collection.images, ...collection.posters]);

describe('owned gallery collections', () => {
  it('groups owned media into non-empty collections with unique slugs and covers from their own images', () => {
    expect(GALLERY_COLLECTIONS.length).toBeGreaterThanOrEqual(15);
    expect(new Set(GALLERY_COLLECTIONS.map(c => c.slug)).size).toBe(GALLERY_COLLECTIONS.length);
    for (const collection of GALLERY_COLLECTIONS) {
      expect(collection.images.length).toBeGreaterThan(0);
      expect(collection.images[0]).toBe(collection.cover);
      expect(GALLERY_CATEGORIES).toContain(collection.category);
      expect(collection.slug).toMatch(/^[a-z0-9-]+$/);
    }
    const counts = galleryCounts();
    expect(counts.photographs).toBe(everyImage.filter(image => image.kind === 'photograph').length);
    expect(counts.byCollection['tibs-campus']).toBe(37);
    expect(counts.byCollection['tour-archive']).toBe(16);
  });

  it('uses only tracked owned photographs, never logos, merchandise, templates or third-party news photos', () => {
    for (const image of everyImage) {
      expect(image.src).toMatch(/^\/(media-library\/[0-9a-f]{16}\.webp|assets\/(gal|news2)\/[a-z0-9-]+\.(jpg|webp))$/);
      expect(onDisk(image.src), image.src).toBe(true);
    }
    const libraryIds = new Set(everyImage.map(image => image.id));
    for (const asset of library.assets) {
      if (asset.kind === 'logo' || asset.adult || asset.collection === 'institutional-advertising' || !asset.collection) expect(libraryIds.has(asset.id)).toBe(false);
    }
    expect(new Set(everyImage.map(image => image.src)).size).toBe(everyImage.length);
  });

  it('never carries gambling brands or raw formatting marks into captions', () => {
    const text = JSON.stringify(GALLERY_COLLECTIONS);
    expect(text).not.toMatch(/tushinde|betting|\bbet\b|lotto|casino|bingo|jackpot|giveaway|phone campaign/i);
    expect(text).not.toMatch(/\*\*|__|&amp;|&#39;|<\/?[a-z]/i);
    for (const collection of GALLERY_COLLECTIONS) for (const film of collection.films) {
      const asset = library.assets.find(item => item.id === film)!;
      expect(asset.kind).toBe('video');
      expect(asset.adult).toBe(false);
    }
  });

  it('serves bundled assets from their light WebP variants and keeps focal points in a 16:9 frame', () => {
    const koinange = galleryCollection('school-koinange')!;
    expect(koinange.cover.display).toBe('/assets/light-v1/gal/koinange.jpg.960.webp');
    expect(koinange.cover.srcSet).toBe('/assets/light-v1/gal/koinange.jpg.480.webp 480w, /assets/light-v1/gal/koinange.jpg.960.webp 960w, /assets/light-v1/gal/koinange.jpg.1440.webp 1440w');
    for (const image of everyImage) expect(image.objectPosition).toMatch(/^\d+(\.\d+)?% \d+(\.\d+)?%$/);
    expect(galleryCollection('tibs-campus')!.images.some(image => image.objectPosition !== '50% 50%')).toBe(true);
  });

  it('states only recorded years and places', () => {
    expect(galleryMeta(galleryCollection('uon-mr-miss-2022')!)).toBe('University of Nairobi · 2022');
    expect(galleryCollection('school-lari')!.year).toBe(2026);
    expect(galleryCollection('tour-archive')!.year).toBeUndefined();
    expect(galleryCollection('tour-archive')!.place).toBeUndefined();
    expect(galleryCollection('school-ngeya-girls')!.year).toBeUndefined();
  });
});

describe('gallery routes', () => {
  it('keeps every existing collection URL routable and adds the new ones', async () => {
    const slugs = generateStaticParams().map(param => param.slug);
    for (const collection of library.collections) expect(slugs).toContain(collection.slug);
    for (const collection of GALLERY_COLLECTIONS) expect(slugs).toContain(collection.slug);
    const planning = await generateMetadata({params: Promise.resolve({slug: 'school-gathirimu'})});
    expect(planning.title).toBe('Gathirimu Girls Photos & Videos | Urban Gang Tour');
    const missing = await generateMetadata({params: Promise.resolve({slug: 'no-such-collection'})});
    expect(missing.title).toBe('Collection not found');
  });

  it('uses the collection cover as the share image', async () => {
    const metadata = await generateMetadata({params: Promise.resolve({slug: 'school-loreto'})});
    expect(metadata.title).toBe('Loreto Kiambu Girls Photos & Videos | Urban Gang Tour');
    expect(metadata.openGraph).toMatchObject({images: [{url: 'https://urbangangtour.co.ke/assets/light-v1/gal/loreto.jpg.960.webp'}]});
    expect(metadata.alternates?.canonical).toBe('https://urbangangtour.co.ke/gallery/school-loreto');
  });
});

describe('instagram collections on the gallery index', () => {
  const hash = 'b'.repeat(64), id = 'ig-17800000000000009-' + hash.slice(0, 16);
  const archive = {version: 1, account: 'urban_newsgang', posts: [{
    id: '17800000000000009', code: 'PUBLIC9', caption: 'Campus night\nmore', permalink: 'https://www.instagram.com/p/PUBLIC9/', timestamp: null, published: true, audience: 'general',
    assets: [{id, kind: 'photograph', width: 1080, height: 1350, bytes: 100, sha256: hash, file: id + '.jpg', release: 'instagram-media'}],
  }]};

  it('lists published Instagram posts when the archive answers in time', async () => {
    archiveState.read = async () => archive;
    const extra = await instagramCollections();
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({slug: 'instagram-17800000000000009', title: 'Campus night', photos: 1, films: 0, cover: {src: '/instagram-media/' + id}});
  });

  it('never holds the page longer than the wait when GitHub is slow, and survives a late failure', async () => {
    let fail!: (error: Error) => void;
    archiveState.read = () => new Promise((_, reject) => { fail = reject; });
    const started = Date.now();
    expect(await instagramCollections(30)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(1000);
    fail(new Error('instagram_archive_unavailable')); // must not surface as an unhandled rejection
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  it('drops the Instagram cards when the archive errors', async () => {
    archiveState.read = async () => { throw new Error('instagram_archive_unavailable'); };
    expect(await instagramCollections()).toEqual([]);
    archiveState.read = async () => null;
  });
});

describe('gallery rendering', () => {
  it('renders lazy 16:9 lightbox cards with accessible labels', () => {
    const collection = galleryCollection('tour-archive')!;
    const html = renderToStaticMarkup(createElement(GalleryLightbox, {images: collection.images, title: collection.title}));
    expect(html.match(/<button/g)!.length).toBe(collection.images.length);
    expect(html.match(/loading="lazy"/g)!.length).toBe(collection.images.length);
    expect(html).toContain('srcSet="/assets/light-v1/gal/g-runway.jpg.480.webp 480w');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('<dialog');
  });

  it('renders the index as crawlable links grouped by category', () => {
    const html = renderToStaticMarkup(createElement(GalleryIndex, {}));
    for (const collection of GALLERY_COLLECTIONS) expect(html).toContain(`href="/gallery/${collection.slug}"`);
    for (const group of galleryCollectionsByCategory()) expect(html).toContain(`id="gallery-${group.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"`);
    expect(html.match(/loading="eager"/g)?.length).toBe(1);
  });

  it('renders a collection page with photographs, posters, films and related collections', () => {
    const collection = galleryCollection('kips-campus-rave')!;
    const html = renderToStaticMarkup(createElement(GalleryCollectionView, {collection}));
    expect(html).toContain('Campus Rave at KIPS Technical College');
    expect(html).toContain('href="/gallery"');
    expect(collection.posters.length).toBe(22);
    expect(html).toContain('<video');
    expect(html).not.toMatch(/Tushinde/i);
  });
});
