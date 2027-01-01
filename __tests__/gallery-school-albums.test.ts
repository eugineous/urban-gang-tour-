import {expect,it} from 'vitest';
import {SCHOOL_ALBUMS,validSchoolAlbum} from '@/lib/shared/school-albums';
import {GALLERY_COLLECTIONS} from '@/data/gallery-collections';
it('owner school assignment registry is exactly the existing canonical school album destinations',()=>{
 const actual=GALLERY_COLLECTIONS.filter(c=>c.category==='High schools').map(c=>({slug:c.slug,label:c.title}));
 expect([...SCHOOL_ALBUMS]).toEqual(actual);
 for(const value of ['school-fake','school-lari?code=secret','school-lari/','School-lari','school-lari%2F',''])expect(validSchoolAlbum(value)).toBe(false);
});
