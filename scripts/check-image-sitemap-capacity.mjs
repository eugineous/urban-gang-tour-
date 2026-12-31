import test from 'node:test';import assert from 'node:assert/strict';import {stripTypeScriptTypes} from 'node:module';import {readFileSync} from 'node:fs';
const files=globalThis.__sitemapCapacitySources??Object.fromEntries(['lib/server/gallery-sitemap.ts','app/image-sitemap.xml/route.ts'].map(p=>[p,readFileSync(p,'utf8')]));
const plain=src=>stripTypeScriptTypes(src.replace(/^import .*$/mg,'').replace(/\bexport /g,''));
const canonicalize=raw=>{try{const url=new URL(raw.trim(),'https://example.invalid');return /^https?:$/.test(url.protocol)&&!url.username&&!url.password?url.href:undefined}catch{return undefined}};
const compare=(a,b)=>(a.sort_order===null?Infinity:a.sort_order)-(b.sort_order===null?Infinity:b.sort_order)||a.id-b.id;
const isPublic=r=>r.published&&!r.removed&&r.media_type==='photograph'&&r.url!==null;
const sample=(n=10000,variant=false)=>Array.from({length:n},(_,i)=>({id:i+1,sort_order:i>=n-100?null:Math.floor(i/4),url:variant&&i<1300?i%3===0?'javascript:alert(1)':i%3===1?'/dup':'https://example.invalid/dup':'/images/'+i,caption:'Photo '+i,published:i!==2,removed:i===3,media_type:i===4?'video':'photograph'})).filter(isPublic).sort(compare);
function fixture(rows,failAt=Infinity){
 let count=0,transferred=0;const calls=[];
 const q=async(sql,args)=>{
  if(!sql.includes('gallery_photos'))return [];
  count++;calls.push(sql);if(count===failAt)throw Error('source unavailable');
  if(!args)return rows;
  assert.equal(args[3],250);assert.ok(sql.includes('ORDER BY sort_order ASC NULLS LAST,id ASC LIMIT $4'));assert.ok(sql.includes('published=true')&&sql.includes("removed_at' IS NULL")&&sql.includes("='photograph'"));
  const [started,sort,id,size]=args;
  const found=rows.filter(r=>!started||(sort===null?r.sort_order===null&&r.id>id:r.sort_order===null||r.sort_order>sort||r.sort_order===sort&&r.id>id)).slice(0,size);transferred+=found.length;return found;
 };
 return {q,count:()=>count,transferred:()=>transferred};
}
function expected(rows){const seen=new Set(),items=[];for(const row of rows){const u=canonicalize(row.url);if(u&&!seen.has(u)){seen.add(u);items.push({imageUrl:u,title:row.caption||'Urban Gang Tour Gallery'});if(items.length===1000)break}}return items}
function read(q){return new Function('q',plain(files['lib/server/gallery-sitemap.ts'])+';return readGallerySitemapImages;')(q)}
function route(q,readGallerySitemapImages){return new Function('q','readGallerySitemapImages','hasDb','SITE','retiredColorBlastIds','mediaLibrary','publicRoutes','discoveryImageUrl','PRESENTER_DISCOVERY_IMAGES','PUBLIC_EVENT_STATUSES','isPubliclyVisible','publicPartnerDetails',plain(files['app/image-sitemap.xml/route.ts'])+';return GET;')(q,readGallerySitemapImages,()=>true,{domain:'https://example.invalid'},[],{assets:[]},[],canonicalize,{'/author/test':'/portrait.jpg'},[],()=>true,()=>null)}
test('10,000 published candidate rows transfer only the first 1,000 accepted unique URLs',async()=>{const rows=sample(),f=fixture(rows);assert.deepEqual(await read(f.q)(canonicalize),expected(rows));assert.equal(f.count(),4);assert.equal(f.transferred(),1000)});
test('duplicates, canonicalized aliases and invalid URLs do not underfill the cap',async()=>{const rows=sample(10000,true),f=fixture(rows);assert.deepEqual(await read(f.q)(canonicalize),expected(rows));assert.ok(f.transferred()<3000);assert.equal(expected(rows).length,1000)});
test('short list including nullable sort order produces exactly the old ordered output',async()=>{const rows=sample(375),f=fixture(rows);assert.deepEqual(await read(f.q)(canonicalize),expected(rows));assert.equal(f.count(),2)});
test('actual image sitemap route never emits a partial DB gallery after an intermediate failure',async()=>{const f=fixture(sample(),2);const result=await route(f.q,read(f.q))();const xml=await result.text();assert.equal(result.status,200);assert.match(xml,/portrait\.jpg/);assert.doesNotMatch(xml,/\/images\//);assert.equal(f.count(),2)});
test('actual image sitemap route retains old cap with unique photos and no private rows',async()=>{const rows=sample(),f=fixture(rows);const result=await route(f.q,read(f.q))();const xml=await result.text();const image=Array.from(xml.matchAll(/<image:loc>(https:\/\/example\.invalid\/images\/\d+)<\/image:loc>/g)).map(m=>m[1]);assert.deepEqual(image,expected(rows).map(x=>x.imageUrl));assert.doesNotMatch(xml,/\/images\/[234]<\//)});
