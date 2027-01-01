import {expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import Gallery from '@/app/gallery/page';
vi.mock('@/lib/server/instagram-archive',()=>({readPublicInstagramArchive:async()=>null}));
vi.mock('@/app/_components/PublishedGallery',()=>({default:async()=>null}));
it('places the school and event finder before the compact chronological album rail',async()=>{
 const html=renderToStaticMarkup(await Gallery({searchParams:Promise.resolve({})}));
 expect(html.indexOf('Find your school or event')).toBeLessThan(html.indexOf('id="gallery-latest"'));
 expect(html).toContain('/gallery?type=events&amp;category=schools');
 expect(html.indexOf('id="gallery-archive"')).toBeLessThan(html.indexOf('aria-label="Featured film"'));
 expect(html).toContain('View school photos');
 expect(html.match(/id="gallery-archive-title"/g)).toHaveLength(1);
 expect(html).not.toContain('id="gallery-events-preview"');
});
it('filters category and keyword across the actual archive; does not mix unrelated films into search',async()=>{
 const html=renderToStaticMarkup(await Gallery({searchParams:Promise.resolve({type:'events',category:'schools',album:'lari'})}));
 expect(html).toContain('data-archive-link="school-lari"');
 expect(html).not.toContain('data-archive-link="school-loreto"');
 expect(html).not.toContain('data-archive-link="machakos-campus"');
 expect(html).not.toContain('id="gallery-latest"');
 expect(html).not.toContain('aria-label="Featured film"');
 const missing=renderToStaticMarkup(await Gallery({searchParams:Promise.resolve({type:'events',category:'schools',album:'no-such-school'})}));
 expect(missing).toContain('No archive albums match this filter.');
});
