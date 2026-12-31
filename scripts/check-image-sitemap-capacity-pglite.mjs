// Optional actual synthetic Postgres test: install/use existing local @electric-sql/pglite only.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const src=readFileSync('lib/server/gallery-sitemap.ts','utf8');
const js=stripTypeScriptTypes(src.replace(/^import .*$/mg,'').replace(/\bexport /g,''));
const oldSql=`SELECT url,COALESCE(NULLIF(caption,''),alt_text,'') AS caption FROM gallery_photos WHERE published=true AND url IS NOT NULL AND to_jsonb(gallery_photos)->>'removed_at' IS NULL AND coalesce(to_jsonb(gallery_photos)->>'media_type','photograph')='photograph' ORDER BY sort_order ASC,id ASC`;
const canonical=x=>{try{const u=new URL(x.trim(),'https://sample.invalid');return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:undefined}catch{return undefined}};
let rows=0,queries=0;
const q=async(sql,args)=>{const r=await db.query(sql,args);rows+=r.rows.length;queries++;return r.rows};
const read=new Function('q',js+';return readGallerySitemapImages;')(q);
const expected=async()=>{const old=(await db.query(oldSql)).rows;const seen=new Set(),out=[];for(const item of old){const u=canonical(item.url);if(u&&!seen.has(u)){seen.add(u);out.push({imageUrl:u,title:item.caption||'Urban Gang Tour Gallery'});if(out.length===1000)break}}return out};
try{
 await db.exec(`CREATE TABLE gallery_photos(id int PRIMARY KEY,sort_order int,url text,caption text,alt_text text,published boolean,removed_at timestamp,media_type text);
 INSERT INTO gallery_photos SELECT n,CASE WHEN n>=9900 THEN NULL ELSE n/3 END,'/photo/'||n,CASE WHEN n=5 THEN '' ELSE 'Title '||n END,'Alt '||n,n<>1,CASE WHEN n=2 THEN now() ELSE NULL END,CASE WHEN n=3 THEN 'video' WHEN n=4 THEN 'youtube' ELSE 'photograph' END FROM generate_series(1,10000) n;`);
 assert.deepEqual(await read(canonical),await expected());assert.equal(rows,1000);assert.equal(queries,4);
 await db.exec(`UPDATE gallery_photos SET url=CASE WHEN id%2=0 THEN '/dup' ELSE 'javascript:alert(1)' END WHERE id<1300`);rows=0;queries=0;assert.deepEqual(await read(canonical),await expected());assert.ok(rows<3000);
 await db.exec('DELETE FROM gallery_photos WHERE id<9700');assert.deepEqual(await read(canonical),await expected());
 console.log('PASS actual PGlite gallery sitemap SQL matches prior ordering/filter/canonical cap, duplicate/invalid and NULL cursor fixtures');
}finally{await db.close()}
