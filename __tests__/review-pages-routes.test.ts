import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {expect,it,vi} from 'vitest';
vi.mock('@/lib/server/instagram-archive',()=>({readPublicInstagramArchive:async()=>null}));
import library from '@/ui/data/media-library.json';
import {generateMetadata} from '@/app/gallery/[slug]/page';
import {galleryCollection} from '@/data/gallery-collections';

// A real HTTP 404 for unknown /events/<slug> and /news/<slug> needs notFound()
// to run before anything streams: no Suspense around {children} in AppShell and
// no root app/loading.tsx boundary (Release 3 removed both).
it('keeps no root loading boundary that would stream a 200 before notFound()',()=>{
 expect(existsSync(path.join(process.cwd(),'app','loading.tsx'))).toBe(false);
});

it('does not let event metadata swallow a missing event with an empty object',()=>{
 expect(readFileSync(path.join(process.cwd(),'app','events','[slug]','page.tsx'),'utf8')).not.toContain('return {};');
});

it('gives gallery collections a title distinct from same-named event pages, in OG and Twitter too',async()=>{
 const legacy=library.collections[0];
 const collection=galleryCollection(legacy.slug)??legacy;
 const metadata=await generateMetadata({params:Promise.resolve({slug:collection.slug})});
 const title=`${collection.title} Photos & Videos | Urban Gang Tour`;
 expect(metadata.title).toBe(title);
 expect(metadata.openGraph).toMatchObject({title,images:[{url:expect.stringContaining('https://')}]});
 expect(metadata.twitter).toMatchObject({title,card:'summary_large_image'});
 expect(metadata.title).not.toBe(`${collection.title} | Urban Gang Tour`);
});
