import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const file=readFileSync(new URL('../app/api/admin/media-library/route.ts',import.meta.url),'utf8');
const fields=file.match(/const photoFields\s*=\s*"([^"]+)"/)[1];
const sql=file.match(/\x60SELECT \$\{photoFields\} FROM gallery_photos[\s\S]*?LIMIT \$8\x60/)[0].slice(1,-1).replace('${photoFields}',fields);
const db=new PGlite();await db.waitReady;
await db.exec(`CREATE TABLE gallery_photos(id int PRIMARY KEY,url text,caption text,category text,alt_text text,width int,height int,published bool,sort_order int,folder_id uuid,version int,removed_at timestamptz,media_type text,created_at timestamptz);
INSERT INTO gallery_photos SELECT i,'synthetic:'||i,CASE WHEN i%13=0 THEN 'blue fixture' ELSE 'red fixture' END,'fixture','fixture',100,100,i%3=0,CASE WHEN i%11=0 THEN NULL ELSE (i%7)-3 END,CASE WHEN i%5=0 THEN '00000000-0000-0000-0000-000000000001'::uuid ELSE NULL END,1,CASE WHEN i%17=0 THEN now() ELSE NULL END,'photo',now() FROM generate_series(1,10000) i`);
async function scan(view='all',folder='all',search=''){
 let cursor=null,out=[],calls=0;for(;;){let rows=(await db.query(sql,[!!cursor,cursor?.sort_order===null,cursor?.sort_order??0,cursor?.id??0,view,folder,search,41])).rows;calls++;assert(rows.length<=41);out.push(...rows.slice(0,40));if(rows.length<=40)break;cursor=rows[39];}
 assert.equal(out.length,new Set(out.map(x=>x.id)).size);for(let i=1;i<out.length;i++){let a=out[i-1],b=out[i];let av=a.sort_order??Infinity,bv=b.sort_order??Infinity;assert(av<bv||av===bv&&a.id<b.id)}
 return {count:out.length,calls};
}
const all=await scan();assert.equal(all.count,10000-Math.floor(10000/17));
const privateV=await scan('private'),pub=await scan('published'),removed=await scan('removed'),legacy=await scan('legacy');assert.equal(privateV.count+pub.count,all.count);assert.equal(removed.count,Math.floor(10000/17));assert.equal(legacy.count,10000);
const filtered=await scan('all','00000000-0000-0000-0000-000000000001','blue');const exact=(await db.query("SELECT count(*)::int AS n FROM gallery_photos WHERE removed_at IS NULL AND folder_id='00000000-0000-0000-0000-000000000001' AND caption='blue fixture'")).rows[0].n;assert.equal(filtered.count,exact);
await db.close();console.log(JSON.stringify({all,privateV,pub,removed,legacy,filtered,assertions:'real isolated PostgreSQL keyset, duplicates, null sorts and global filtering'}));
