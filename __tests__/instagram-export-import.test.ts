import {describe,expect,it} from 'vitest';
// @ts-expect-error - plain ESM script without type declarations
import {alreadyArchived,exportPosts,fixExportText} from '../scripts/instagram-export-import.mjs';
// @ts-expect-error - plain ESM module without type declarations
import {INSTAGRAM_PROFILE,instagramPermalink} from '../lib/instagram-public.mjs';

describe('Instagram data export import (no Instagram API, owner decision 3 Dec 2026)',()=>{
 it('restores captions that the export stores as escaped UTF-8 bytes',()=>{
  expect(fixExportText('Tabasamu Kids \u00f0\u009f\u0098\u008a')).toBe('Tabasamu Kids 😊');
  expect(fixExportText('Plain caption')).toBe('Plain caption');
  expect(fixExportText(undefined)).toBe('');
 });
 it('reads posts and reels from both export layouts, newest first, with stable ids',()=>{
  const posts=[{media:[{uri:'media/posts/202611/a.jpg',creation_timestamp:1795600000,title:'Tabasamu Kids Festival'},{uri:'media/posts/202611/b.mp4',creation_timestamp:1795600000}],creation_timestamp:1795600000},
   {media:[{uri:'media/posts/202610/c.webp',creation_timestamp:1793000000,title:'Koinange Girls'}]},
   {media:[{uri:'../../etc/passwd.jpg',creation_timestamp:1793000001}]},{media:[{uri:'media/posts/x.txt',creation_timestamp:1793000002}]}];
  const reels={ig_reels_media:[{media:[{uri:'media/reels/202611/r.mp4',creation_timestamp:1795700000,title:'Reel'}]}]};
  const out=exportPosts([['x/your_instagram_activity/content/posts_1.json',posts],['x/your_instagram_activity/content/reels.json',reels]]);
  expect(out.map((post:{id:string})=>post.id)).toEqual(['1795700000000','1795600000000','1793000000001']);
  expect(out[1]).toMatchObject({caption:'Tabasamu Kids Festival',media:[{uri:'media/posts/202611/a.jpg',kind:'photograph'},{uri:'media/posts/202611/b.mp4',kind:'video'}]});
  expect(exportPosts([['x/content/posts_1.json',posts]]).map((post:{id:string})=>post.id)).toEqual(['1795600000000','1793000000001']);
 });
 it('skips posts the archive already holds, by id or by a time within three minutes',()=>{
  const archived=[{id:'3928693484209322337',timestamp:new Date(1795600060*1000).toISOString()}];
  expect(alreadyArchived({id:'1795600000000',timestamp:1795600000},archived)).toBe(true);
  expect(alreadyArchived({id:'1795000000000',timestamp:1795000000},archived)).toBe(false);
  expect(alreadyArchived({id:'1795000000000',timestamp:1795000000},[{id:'1795000000000',timestamp:'2020-01-01T00:00:00Z'}])).toBe(true);
 });
 it('links export posts to the profile and real posts to their own page',()=>{
  expect(instagramPermalink('export_1795600000000')).toBe(INSTAGRAM_PROFILE);
  expect(instagramPermalink('DaFheilsDlh')).toBe('https://www.instagram.com/p/DaFheilsDlh/');
 });
});
