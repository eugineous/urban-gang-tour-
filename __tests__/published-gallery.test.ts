import {beforeEach,afterEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({q:vi.fn(),configured:true}));
vi.mock('@/lib/server/db',()=>({q:state.q,hasDb:()=>state.configured}));
vi.mock('@/lib/server/ops',()=>({ensureOpsSchema:async()=>{}}));
import {publishedGallery} from '@/lib/server/published-gallery';
import {invalidate} from '@/lib/server/microcache';
import PublishedGallery from '@/app/_components/PublishedGallery';
import TourPhotoStream from '@/app/_components/TourPhotoStream';
import {renderToStaticMarkup} from 'react-dom/server';
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-16T12:00:00Z'));state.configured=true;invalidate('site-gallery');state.q.mockReset().mockResolvedValue([{id:1,url:'/media/gallery/one.png',caption:'Verified caption',category:'New category',alt_text:'Verified description',sort_order:10,private_notes:'Do not expose'}])});
afterEach(()=>vi.useRealTimers());
it('shares a whitelisted published-only data source between page and API',async()=>{
 const photos=await publishedGallery();expect(state.q.mock.calls[0][0]).toContain('WHERE published IS TRUE');expect(photos[0]).toEqual({id:1,url:'/media/gallery/one.png',caption:'Verified caption',category:'New category',altText:'Verified description',sortOrder:10});await publishedGallery();expect(state.q).toHaveBeenCalledTimes(1);
});
it('connects the published photos to the real viewer and category filters',async()=>{
 const tree=await PublishedGallery();expect(tree).toBeTruthy();const viewer=tree!.props.children[0];expect(viewer.type).toBe(TourPhotoStream);expect(viewer.props.first.photos[0]).toMatchObject({id:'1',category:'New category'});
});
it('does not revive unpublished photographs indefinitely during an outage',async()=>{
 await publishedGallery();state.q.mockRejectedValue(new Error('offline'));vi.setSystemTime(new Date('2026-10-16T12:00:06Z'));expect(await publishedGallery()).toEqual([]);vi.setSystemTime(new Date('2026-10-16T12:00:16Z'));expect(await publishedGallery()).toEqual([]);
});
it('does not show a false archive fallback when the configured gallery is empty',async()=>{state.q.mockResolvedValue([]);expect(await PublishedGallery()).toBeNull();state.configured=false;expect(await publishedGallery()).toEqual([])});
it('renders approved MP4s as manual videos and leaves YouTube unloaded until requested',async()=>{
 state.q.mockImplementation(async(sql:string)=>sql.includes('$5::text')?[]:[{id:2,url:'/media/gallery/clip.mp4',caption:'Owned hosting film',category:'Hosting',alt_text:'Our hosts',sort_order:10,media_type:'video'},{id:3,url:'https://www.youtube.com/watch?v=abcdefghijk',caption:'Long event film',category:'Events',alt_text:'Our live event',sort_order:20,media_type:'youtube'}]);
 const html=renderToStaticMarkup(await PublishedGallery());expect(html).toContain('<video');expect(html).toContain('preload="none"');expect(html).not.toContain('<iframe');expect(html).not.toMatch(/<img[^>]+clip\.mp4/);expect(html).toContain('Long event film');
});
it('allows search to distinguish a gallery outage from a genuinely empty publication',async()=>{state.q.mockRejectedValue(Error('offline fixture'));await expect(publishedGallery({strict:true})).rejects.toThrow();expect(await publishedGallery()).toEqual([]);state.configured=false;await expect(publishedGallery({strict:true})).rejects.toThrow()});
import ManagedFilms from '@/app/_components/ManagedFilms';
import {createElement} from 'react';
it('promotes an explicitly linked public upload into the first visible film page',()=>{const films=Array.from({length:20},(_,i)=>({id:i+1,url:'/media/gallery/fixture-'+i+'.mp4',caption:'Fictional film '+i,category:'Archive',altText:'Fixture film',sortOrder:i,mediaType:'video' as const}));const html=renderToStaticMarkup(createElement(ManagedFilms,{films,initialFilm:'20'}));expect(html.indexOf('id="uploaded-film-20"')).toBeLessThan(html.indexOf('id="uploaded-film-1"'));expect(html).toContain('id="uploaded-film-20"');expect(html).not.toContain('id="uploaded-film-19"')});
