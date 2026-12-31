import assert from 'node:assert/strict';
import {build,transform} from 'esbuild';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
const cwd=process.cwd();
const mock={
 db:true,down:false,rows:[],queries:[],staleFlags:[],
};
globalThis.__gallerySourceFixture=mock;
const modules={
 'next/server':"export const NextResponse={json:(body,init)=>Response.json(body,init)};",
 '@/lib/server/ratelimit':"export const rateLimit=()=>true,clientIp=()=>'',PUBLIC_READ_NETWORK_LIMIT=1;",
 '@/lib/server/gallery-window':"export const photoWindow=async()=>{const m=globalThis.__gallerySourceFixture;if(m.down)throw new Error('provider_capacity');return {photos:m.rows,next:null}};",
 '@/lib/gallery-archive':"export const GALLERY_ARCHIVE=[{id:'archive',url:'/archive.jpg'}];",
 '@/lib/server/db':"export const hasDb=()=>globalThis.__gallerySourceFixture.db;",
 './db':"export const hasDb=()=>globalThis.__gallerySourceFixture.db;export const q=async sql=>{const m=globalThis.__gallerySourceFixture;m.queries.push(sql);if(m.down)throw new Error('provider_capacity');return m.rows};",
 './microcache':"export const cached=async (key,ttl,fn,stale)=>{globalThis.__gallerySourceFixture.staleFlags.push(stale);return fn()};"
};
const plugin={name:'fixture-public-gallery-source',setup(b){
 b.onResolve({filter:/./},args=>{
  if(args.path==='@/lib/server/published-gallery')return {path:path.join(cwd,'lib/server/published-gallery.ts')};
  if(Object.prototype.hasOwnProperty.call(modules,args.path))return {path:args.path,namespace:'fixture'};
  if(args.path==='./ops')throw Error('Unexpected schema bootstrap from public gallery');
  return null;
 });
 b.onLoad({filter:/./,namespace:'fixture'},args=>({contents:modules[args.path],loader:'js'}));
}};
const compiled=await build({entryPoints:['app/api/site-data/gallery/route.ts'],bundle:true,format:'esm',platform:'node',write:false,plugins:[plugin]});
const {GET}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const request=s=>new Request('https://urbangangtour.co.ke/api/site-data/gallery'+(s||''));
mock.down=true;
let r=await GET(request());assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false,error:'gallery_unavailable'});
r=await GET(request('?view=photos'));assert.equal(r.status,503);
mock.down=false;mock.rows=[];
r=await GET(request());assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,verified:true,source:'published',photos:[]});
r=await GET(request('?view=photos'));assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,verified:true,photos:[],next:null});
mock.rows=[{id:1,url:'/x.jpg',caption:'School',category:'school',alt_text:'photo',sort_order:1}];
r=await GET(request());assert.deepEqual((await r.json()).photos,[{id:1,url:'/x.jpg',caption:'School',category:'school',altText:'photo',sortOrder:1}]);
assert(mock.queries.every(sql=>/SELECT id,url/.test(sql)&&!/(?:CREATE|INSERT|UPDATE|DELETE|ALTER)\b/.test(sql)));
assert(mock.staleFlags.every(v=>v===false));
mock.db=false;r=await GET(request());assert.equal((await r.json()).source,'archive');
await transform(await readFile('app/_components/PublishedGallery.tsx','utf8'),{loader:'tsx'});
console.log('PASS source integration: actual route and strict reader with isolated mocked provider, no schema bootstrap, no stale-on-error, verified empty vs 503, preserved archive and valid rows, TSX syntax.');
