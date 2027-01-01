import {boundedText} from './home-projection.mjs';
import {publicInstagramProjection} from './lib/instagram-public.mjs';
const origin='https://urbangangtour.co.ke';
const text=v=>typeof v==='string'&&v.length<=20000;
const image=v=>typeof v==='string'&&v.length<=2048&&(/^\/(?!\/)[^\\\s]*$/.test(v)||/^https:\/\//.test(v));
const cursor=v=>v===null||typeof v==='string'&&/^-?\d{1,10}:[1-9]\d{0,9}$/.test(v);
function validId(v){return /^[1-9]\d{0,9}$/.test(String(v))&&Number(v)<=2147483647}
async function read(service,path,timeout=4500){
 if(!service)throw Error('missing_public_source');
 const url=origin+path,controller=new AbortController();let timer;
 async function load(){const r=await service.fetch(new Request(url,{headers:{Accept:'application/json'},redirect:'manual',credentials:'omit',signal:controller.signal}));
  if(r.status!==200||r.redirected||(r.url&&r.url!==url)||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||['location','set-cookie','content-range'].some(k=>r.headers.has(k))){r.body?.cancel().catch(()=>{});throw Error('unavailable')}
  return JSON.parse(await boundedText(r));}
 try{return await Promise.race([load(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'))},timeout)})]);}finally{clearTimeout(timer)}
}
async function mediaWindow(service,url,mode){
 const params=new URLSearchParams({view:mode});for(const key of ['after','q']){const value=url.searchParams.get(key);if(value)params.set(key,value);}
 const doc=await read(service,'/api/site-data/gallery?'+params);
 if(doc?.ok!==true||doc.verified!==true||!Array.isArray(doc.photos)||doc.photos.length>40||!cursor(doc.next)||(doc.next!==null&&(!doc.photos.length||doc.next===url.searchParams.get('after'))))throw Error('unverified');
 const rows=doc.photos.map(row=>{
  if(!row||!validId(row.id)||!image(row.url)||!['caption','category','altText'].every(k=>text(row[k])))throw Error('invalid_media');
  const safe={id:mode==='photos'?String(row.id):Number(row.id),url:row.url,caption:row.caption,category:row.category,altText:row.altText};
  if(mode==='films'){if(!['video','youtube'].includes(row.mediaType)||!Number.isSafeInteger(row.sortOrder))throw Error('invalid_film');safe.mediaType=row.mediaType;safe.sortOrder=row.sortOrder;}
  return safe;
 });
 if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('duplicate_media');
 return {photos:rows,next:doc.next};
}
export async function galleryProjection(service,url){
 const index=url.pathname==='/gallery',rawView=url.searchParams.get('type')||'all',view=['all','photos','videos','events'].includes(rawView)?rawView:'all';
 const [photos,films,instagram]=await Promise.all([
  index&&['all','photos'].includes(view)?mediaWindow(service,url,'photos').catch(()=>null):null,
  index&&view==='videos'?mediaWindow(service,url,'films').catch(()=>null):null,
  index||/^\/gallery\/instagram-/.test(url.pathname)?read(service,'/api/instagram-library',2500).then(v=>{const archive=v.ok===true?publicInstagramProjection(v.archive):null;if(!archive)throw Error('archive_invalid');return archive;}).catch(()=>null):null,
 ]);
 return {photos,films,instagram};
}
