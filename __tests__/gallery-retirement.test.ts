import {describe,it,expect} from 'vitest';
import {GALLERY_COLLECTIONS,galleryCollection,galleryCollectionsByCategory,galleryCounts} from '@/data/gallery-collections';
import library from '@/ui/data/media-library.json';
describe('retired public gallery collection',()=>{
 it('excludes Urban News from public collection lists, lookups, category groups and counts without deleting source assets',()=>{
  expect(library.assets.some(a=>a.collection==='urban-news')).toBe(true);
  expect(GALLERY_COLLECTIONS.some(c=>c.slug==='urban-news')).toBe(false);
  expect(galleryCollection('urban-news')).toBeUndefined();
  expect(galleryCollectionsByCategory().flatMap(group=>group.collections).some(c=>c.slug==='urban-news')).toBe(false);
  expect(Object.hasOwn(galleryCounts().byCollection,'urban-news')).toBe(false);
  expect(galleryCollection('hosts-commercial')).toBeDefined();
  expect(galleryCollection('tour-archive')).toBeDefined();
  expect(galleryCollection('school-lari')).toBeDefined();
 });
});
