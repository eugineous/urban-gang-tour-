import {publishedFilms} from '@/lib/server/published-gallery';
import {publicGalleryAccess} from '@/lib/server/gallery-access';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {DisposablePostgres} from './helpers/disposable-postgres';
const adapter=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/server/db',()=>({q:adapter,hasDb:()=>true}));
import {photoCursor,photoWindow,PHOTO_BATCH} from '@/lib/server/gallery-window';
const enabled=process.env.UGT_GALLERY_PG_FIXTURE==='1',fixture=new DisposablePostgres();
beforeAll(async()=>{
 if(!enabled)return;
 fixture.start();await vi.waitFor(()=>expect(fixture.ready()).toBe(true),{timeout:10000});
 await fixture.schema(`CREATE TABLE gallery_photos(id serial PRIMARY KEY,url text,category text,caption text,alt_text text,published boolean,removed_at timestamptz,media_type text,sort_order integer NOT NULL);
 CREATE INDEX photo_order ON gallery_photos(sort_order,id) WHERE published IS TRUE;
 INSERT INTO gallery_photos(url,category,caption,alt_text,published,sort_order)
 SELECT '/'||i,'Campus','Show '||i,'',true,(i/50)-2 FROM generate_series(1,10000) i;
 UPDATE gallery_photos SET published=false WHERE id=2;
 UPDATE gallery_photos SET removed_at=now() WHERE id=3;
 UPDATE gallery_photos SET media_type='video' WHERE id=4;`);
 adapter.mockImplementation((sql,args)=>fixture.query(sql,args));
},20000);
afterAll(()=>fixture.stop(),20000);
it('rejects malformed cursors before SQL',()=>{
 for(const value of ['1:-1','0:0','2147483648:2','-2147483649:1','0:2147483648','one'])expect(()=>photoCursor(value)).toThrow();
});
it.skipIf(!enabled)('pages a ten-thousand-record collection with tied positions and exclusions',async()=>{
 const first=await photoWindow(null,'');
 expect(first.photos).toHaveLength(PHOTO_BATCH);
 expect(first.photos.slice(0,2).map(p=>p.id)).toEqual(['1','5']);
 expect(first.next).toBe('-2:43');
 const second=await photoWindow(first.next,'');
 expect(second.photos[0].id).toBe('44');
 const ids=new Set([...first.photos,...second.photos].map(p=>p.id));
 let next=second.next,pages=2;
 while(next&&pages<251){
   const batch=await photoWindow(next,'');
   expect(batch.photos.length).toBeLessThanOrEqual(PHOTO_BATCH);
   for(const photo of batch.photos)ids.add(photo.id);
   next=batch.next;
   pages++;
 }
 expect(next).toBeNull();
 expect(pages).toBe(250);
 expect(ids.size).toBe(9997);
 expect(ids.has('10000')).toBe(true);
 expect((await photoWindow(null,'SHOW 10000')).photos.map(p=>p.id)).toEqual(['10000']);
 expect((await photoWindow(null,'%')).photos).toEqual([]);
},30000);

it.skipIf(!enabled)('withholds draft and removed bytes even when the published flag is stale',async()=>{
 expect(await fixture.query(publicGalleryAccess,['/1'])).toHaveLength(1);
 for(const item of ['/2','/3','/missing'])expect(await fixture.query(publicGalleryAccess,[item])).toHaveLength(0);
});

it.skipIf(!enabled)('loads only published videos from a large photo library and respects withdrawal',async()=>{
 await fixture.query("UPDATE gallery_photos SET media_type='youtube' WHERE id IN (2,3) RETURNING id");
 expect((await publishedFilms()).map(row=>String(row.id))).toEqual(['4']);
 await fixture.query("UPDATE gallery_photos SET removed_at=now() WHERE id=4 RETURNING id");
 expect(await publishedFilms()).toEqual([]);
});
