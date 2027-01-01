import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
import Gallery from '@/app/gallery/page';
import {galleryCollection} from '@/data/gallery-collections';
import {GalleryCollectionView} from '@/ui/components/GalleryCollections';
import Partners from '@/app/partners/page';
import Vendors from '@/app/vendors/page';
import {BookingForm} from '@/app/_components/BookingForm';

vi.mock('@/lib/server/instagram-archive', () => ({readPublicInstagramArchive: async () => null}));
vi.mock('@/lib/server/published-gallery', () => ({publishedGallery: async () => []}));

it('leads with a short campus clip, leaving playback and the longer episode to the visitor', async () => {
  const html = renderToStaticMarkup(await Gallery({searchParams:Promise.resolve({})}));
  const lead = html.slice(html.indexOf('<figure'),html.indexOf('</figure>'));
  expect(lead).toContain('Machakos University');
  expect(lead).toContain('0:57');
  expect(lead).toContain('href="/media-library/8d393b4d510f0798.mp4"');
  expect(lead).toContain('href="#video-yt-P7a9iFNE33g"');
  expect(html).toContain('id="video-yt-P7a9iFNE33g"');
  expect(html).not.toMatch(/<video|<iframe/);
});

it.each([
  ['school-loreto','1 Jun 2026','school','#video-yt-P7a9iFNE33g'],
  ['tibs-campus','10 Mar 2023','campus','#collection-films'],
  ['tecno-uon','Tecno Spark 10','commercial','#collection-films'],
  ['school-ngeya-girls','date not recorded','school','#collection-photos'],
])('gives %s a sourced recap and a relevant enquiry', (slug,detail,intent,anchor) => {
  const html = renderToStaticMarkup(createElement(GalleryCollectionView,{collection:galleryCollection(slug)!}));
  expect(html).toContain(detail);
  expect(html).toContain('Urban Gang Tour archive');
  expect(html).toContain('href="/book?type='+intent+'"');
  expect(html).toContain(anchor+'"');
});

it('keeps sponsor enquiries and funding details separate from the vendor application', () => {
  const partners = renderToStaticMarkup(createElement(Partners));
  const vendors = renderToStaticMarkup(createElement(Vendors));
  expect(vendors).toContain('/downloads/vendor-application.pdf');
  expect(vendors).not.toContain('/downloads/sponsorship-partnership-pack.pdf');
  expect(partners).toContain('/downloads/sponsorship-partnership-pack.pdf');
  for (const href of ['/vendors','/book?type=sponsorship','/book?type=partnership','/gallery/school-loreto','/gallery/machakos-campus','/gallery/tecno-uon'])
    expect(partners).toContain('href="'+href+'"');
});

it('presents tour, hosts, brand and programme choices before the adult school enquiry', () => {
  const html = renderToStaticMarkup(createElement(BookingForm));
  const intro = html.split('<form')[0];
  expect(intro).toMatch(/<details open=""[^>]*><summary>Booking enquiry<\/summary>/);
  for (const label of ['Book the tour','Book the hosts','Brand activations','Eugine Micah','Lucy Ogunde','Sample programme','/gallery/school-loreto'])
    expect(intro).toContain(label);
  expect(html).toContain('I am an adult');
  expect(html).not.toMatch(/24 hours/i);
});
