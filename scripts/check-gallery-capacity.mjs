import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
const sources=globalThis.__galleryCapacitySources??{};
const source=async p=>sources[p]??await readFile(p,'utf8');
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const fixture=Array.from({length:10000},(_,i)=>({id:i+1,url:'/fixture/'+i,caption:'Show '+i,category:'Campus',alt_text:'',sort_order:Math.floor(i/50),media_type:i%100===4?'video':i%100===5?'youtube':null,published:i!==1,removed_at:i===2?'removed':null}));
const state=globalThis.__galleryCapacity={configured:true,rows:fixture,fail:false,calls:[],searchFilmCalls:[]};
state.q=async(sql,args)=>{
 state.calls.push({sql,args});
 if(state.fail||!state.configured)throw Error('fixture unavailable');
 assert(!/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE)\s/i.test(sql));
 assert(sql.includes("published IS TRUE")&&sql.includes("removed_at' IS NULL"));
 const published=state.rows.filter(r=>r.published&&!r.removed_at&&r.url);
 if(!args){assert(sql.includes("media_type' IN ('video','youtube')"));return published.filter(r=>['video','youtube'].includes(r.media_type))}
 assert(sql.includes('ORDER BY sort_order,id LIMIT $4'));assert.equal(args[3],41);
 return published.filter(r=>r.sort_order>args[0]||r.sort_order===args[0]&&r.id>args[1])
 .filter(r=>args[4]==='photos'?!r.media_type:args[4]==='films'?['video','youtube'].includes(r.media_type):true)
 .filter(r=>!args[2]||[r.category,r.caption,r.alt_text].join(' ').toLowerCase().includes(args[2].toLowerCase())).slice(0,args[3]);
};
const db=uri('export const q=(...a)=>globalThis.__galleryCapacity.q(...a);export const hasDb=()=>globalThis.__galleryCapacity.configured');
const compile=(s,map)=>stripTypeScriptTypes(Object.entries(map).reduce((v,[a,b])=>v.replaceAll("'"+a+"'",JSON.stringify(b)),s));
const windowUri=uri(compile(await source('lib/server/gallery-window.ts'),{'./db':db}));
const route=await import(uri(compile(await source('app/api/site-data/gallery/route.ts'),{
 '@/lib/server/gallery-window':windowUri,'@/lib/server/db':db,'next/server':uri('export const NextResponse=Response'),
 '@/lib/server/ratelimit':uri('export const rateLimit=()=>true,clientIp=()=>"",PUBLIC_READ_NETWORK_LIMIT=1'),
 '@/lib/gallery-archive':uri('export const GALLERY_ARCHIVE=[{id:"archive",url:"/archive.jpg"}]')
})));
const gallery=await import(uri(compile(await source('lib/server/published-gallery.ts'),{'./db':db,'./gallery-window':windowUri,'./microcache':uri('export const cached=async(k,t,f)=>f()')})));
const req=(suffix='')=>new Request('https://example.test/api/site-data/gallery'+suffix);
function reset(){state.configured=true;state.fail=false;state.rows=fixture;state.calls=[]}
test('default mixed-media feed traverses 10,000 fixture rows with 41-row SQL window',async()=>{
 reset();const seen=new Set();let next=null,pages=0,films=0;
 do{const response=await route.GET(req(next?'?after='+encodeURIComponent(next):''));assert.equal(response.status,200);const body=await response.json();assert.equal(body.verified,true);assert.equal(body.source,'published');assert(body.photos.length<=40);
 for(const p of body.photos){assert.equal(typeof p.id,'number');assert.equal(typeof p.sortOrder,'number');assert(!seen.has(p.id)&&![2,3].includes(p.id));seen.add(p.id);if(p.mediaType)films++}
 next=body.next;pages++;
 }while(next&&pages<251);
 assert.equal(next,null);assert.equal(pages,250);assert.equal(seen.size,9998);assert.equal(films,200);assert.equal(state.calls.length,250);
});
test('photo cursor and string-ID contract preserved; films and literal search bounded',async()=>{
 reset();const p=await (await route.GET(req('?view=photos'))).json();assert.deepEqual(p.photos[0],{id:'1',url:'/fixture/0',caption:'Show 0',category:'Campus',altText:''});assert(p.photos.every(x=>!x.mediaType));assert.equal(p.next,'0:44');
 const second=await(await route.GET(req('?view=photos&after='+encodeURIComponent(p.next)))).json();assert.equal(second.photos[0].id,'45');
 const films=await(await route.GET(req('?view=films'))).json();assert.deepEqual(films.photos.slice(0,2).map(x=>x.mediaType),['video','youtube']);assert(films.next);
 assert.equal((await(await route.GET(req('?view=photos&q=Show%209999'))).json()).photos[0].id,'10000');
});
test('invalid cursor rejected without SQL; archive is not failed-source fallback',async()=>{
 reset();assert.equal((await route.GET(req('?after=bad'))).status,400);assert.equal((await route.GET(req('?view=invalid'))).status,400);assert.equal(state.calls.length,0);
 state.configured=false;assert.equal((await(await route.GET(req())).json()).source,'archive');assert.equal((await route.GET(req('?after=1:2'))).status,503);
 state.configured=true;state.rows=[];assert.deepEqual(await(await route.GET(req())).json(),{ok:true,verified:true,source:'published',photos:[],next:null});
 state.fail=true;const r=await route.GET(req());assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false,error:'gallery_unavailable'});
});
test('film-only search source reads only video/YouTube and rejects failed/absent DB',async()=>{
 reset();const films=await gallery.publishedFilms({strict:true});assert.equal(films.length,200);assert(films.every(p=>p.mediaType));assert.equal(state.calls.length,1);
 state.fail=true;await assert.rejects(gallery.publishedFilms({strict:true}));
 state.configured=false;await assert.rejects(gallery.publishedFilms({strict:true}));
});
test('deprecated array-only gallery helper refuses a large partial list',async()=>{
 reset();await assert.rejects(gallery.publishedGallery({strict:true}),/gallery_window_required/);assert.equal(state.calls.length,1);
});
