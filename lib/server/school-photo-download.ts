import {validSchoolAlbum} from '../shared/school-albums';
import {validEventTitle} from './gallery-engagement-core';
export const MAX_SCHOOL_PHOTO_BYTES=1024*1024;
const utf8=new TextEncoder(),ascii=(s:string)=>utf8.encode(s),eq=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const concat=(chunks:Uint8Array[])=>{const len=chunks.reduce((n,b)=>n+b.length,0);if(len>MAX_SCHOOL_PHOTO_BYTES+8192)throw Error('photo_size_limit');const out=new Uint8Array(len);let i=0;for(const b of chunks){out.set(b,i);i+=b.length}return out};
const view=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const be=(n:number)=>{const b=new Uint8Array(4);view(b).setUint32(0,n);return b};
const le=(n:number)=>{const b=new Uint8Array(4);view(b).setUint32(0,n,true);return b};
const name=(b:Uint8Array)=>String.fromCharCode(...b);
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
export type Credits={title:string;creator:string;copyrightHolder:string;source:string};
export function xmpPacket(c:Credits){
 if(!validEventTitle(c.title)||!validEventTitle(c.creator)||!validEventTitle(c.copyrightHolder)||!c.source.startsWith('https://urbangangtour.co.ke/gallery/')||!validSchoolAlbum(c.source.slice('https://urbangangtour.co.ke/gallery/'.length)))throw Error('invalid_credit_metadata');
 const {title,creator,copyrightHolder,source}=Object.fromEntries(Object.entries(c).map(([k,v])=>[k,xml(v)]));
 return ascii(`<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmpRights:Marked="True" photoshop:Credit="Urban Gang Tour" photoshop:Source="Urban Gang Tour"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>${creator}</rdf:li></rdf:Seq></dc:creator><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© ${copyrightHolder}. Authorized school photo download via Urban Gang Tour.</rdf:li></rdf:Alt></dc:rights><dc:source>${source}</dc:source><xmpRights:WebStatement>https://urbangangtour.co.ke/terms</xmpRights:WebStatement><xmpRights:UsageTerms><rdf:Alt><rdf:li xml:lang="x-default">Approved school photo copy; no additional rights granted. Respect privacy and copyright.</rdf:li></rdf:Alt></xmpRights:UsageTerms><Iptc4xmpExt:Event>${title}</Iptc4xmpExt:Event></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`);
}
function exifOrientation(tiff:Uint8Array){
 if(tiff.length<8)throw Error('invalid_exif');
 const order=name(tiff.subarray(0,2)),little=order==='II';if(!little&&order!=='MM')throw Error('invalid_exif');
 const v=view(tiff);if(v.getUint16(2,little)!==42)throw Error('invalid_exif');const offset=v.getUint32(4,little);
 if(offset+2>tiff.length)throw Error('invalid_exif');const count=v.getUint16(offset,little);if(offset+2+count*12>tiff.length)throw Error('invalid_exif');
 for(let i=0;i<count;i++){const p=offset+2+i*12;if(v.getUint16(p,little)===0x112){if(v.getUint16(p+2,little)!==3||v.getUint32(p+4,little)!==1||v.getUint16(p+8,little)!==1)throw Error('orientation_requires_review')}}
}
function jpeg(b:Uint8Array,xmp:Uint8Array){
 if(b.length<6||b[0]!==255||b[1]!==216)throw Error('invalid_jpeg');
 const packet=concat([ascii('http://ns.adobe.com/xap/1.0/\0'),xmp]);if(packet.length+2>65535)throw Error('xmp_size');
 const size=packet.length+2;const out=[b.subarray(0,2),new Uint8Array([255,225,size>>8,size&255]),packet];
 let p=2,scans=0,seenFrame=false,segments=0;
 while(p<b.length){
  if(++segments>512)throw Error('photo_structure_limit');
  const start=p;if(b[p++]!==255)throw Error('invalid_jpeg_marker');while(b[p]===255)p++;
  const marker=b[p++];if(marker===217){if(!seenFrame||!scans||p!==b.length)throw Error('invalid_jpeg_end');out.push(b.subarray(start,p));return concat(out)}
  if(marker===0||marker===216||marker===1||marker>=208&&marker<=215||p+2>b.length)throw Error('invalid_jpeg_marker');
  const len=view(b).getUint16(p);if(len<2||p+len>b.length)throw Error('invalid_jpeg_length');const data=b.subarray(p+2,p+len);p+=len;
  if(marker===225&&eq(data.subarray(0,6),ascii('Exif\0\0')))exifOrientation(data.subarray(6));
  if(marker>=192&&marker<=207&&![196,200,204].includes(marker))seenFrame=true;
  // Keep coding markers, ICC color profile and Adobe color transform only. Strip all prior Exif/XMP/IPTC/COM and embedded thumbnails.
  const app=marker>=224&&marker<=239;
  if(!app&&marker!==254||marker===226&&eq(data.subarray(0,12),ascii('ICC_PROFILE\0'))||marker===238&&eq(data.subarray(0,5),ascii('Adobe')))out.push(b.subarray(start,p));
  if(marker===218){scans++;const scan=p;let next=-1;while(p<b.length-1){if(b[p]!==255){p++;continue}const ff=p;while(b[p]===255)p++;const m=b[p];if(m===0||m>=208&&m<=215){p++;continue}next=ff;break}if(next<0)throw Error('invalid_jpeg_scan');out.push(b.subarray(scan,next));p=next}
 }
 throw Error('invalid_jpeg_end');
}
const crcTable=new Uint32Array(256);for(let v=0;v<256;v++){let c=v;for(let n=0;n<8;n++)c=c&1?(c>>>1)^0xedb88320:c>>>1;crcTable[v]=c>>>0}
function crc32(bytes:Uint8Array){let c=0xffffffff;for(const v of bytes)c=(c>>>8)^crcTable[(c^v)&255];return (c^0xffffffff)>>>0}
const PNG=new Uint8Array([137,80,78,71,13,10,26,10]);
function pngChunk(tag:string,payload:Uint8Array){const body=concat([ascii(tag),payload]);return concat([be(payload.length),body,be(crc32(body))])}
function png(b:Uint8Array,xmp:Uint8Array){
 if(!eq(b.subarray(0,8),PNG))throw Error('invalid_png');
 const out:Uint8Array[]=[PNG];let p=8,ihdr=false,idat=false,segments=0;
 while(p+12<=b.length){
  if(++segments>512)throw Error('photo_structure_limit');
  const n=view(b).getUint32(p),end=p+n+12;if(n>MAX_SCHOOL_PHOTO_BYTES||end>b.length)throw Error('invalid_png_chunk');
  const tag=name(b.subarray(p+4,p+8)),data=b.subarray(p+8,p+8+n);
  if(crc32(b.subarray(p+4,p+8+n))!==view(b).getUint32(p+8+n))throw Error('invalid_png_crc');
  if(!ihdr&&tag!=='IHDR')throw Error('invalid_png_header');
  if(tag==='IHDR'){if(ihdr||n!==13)throw Error('invalid_png_header');ihdr=true;out.push(b.subarray(p,end));out.push(pngChunk('iTXt',concat([ascii('XML:com.adobe.xmp'),new Uint8Array([0,0,0,0,0]),xmp])))}
  else if(tag==='IEND'){if(n!==0||!idat||end!==b.length)throw Error('invalid_png_end');out.push(b.subarray(p,end));return concat(out)}
  else if(tag==='eXIf')exifOrientation(data);
  else if(['acTL','fcTL','fdAT'].includes(tag))throw Error('animated_photo_unsupported');
  else if(['PLTE','IDAT','tRNS','gAMA','cHRM','sRGB','iCCP','sBIT','pHYs'].includes(tag)){if(tag==='IDAT')idat=true;out.push(b.subarray(p,end))}
  else if((b[p+4]&32)===0)throw Error('unknown_png_critical_chunk');
  p=end;
 }
 throw Error('invalid_png_end');
}
function riffChunk(tag:string,payload:Uint8Array){return concat([ascii(tag),le(payload.length),payload,...(payload.length&1?[new Uint8Array(1)]:[])])}
const u24=(n:number)=>[n&255,(n>>8)&255,(n>>16)&255];
function vp8Size(tag:string,b:Uint8Array){
 if(tag==='VP8 '){if(b.length<10||!eq(b.subarray(3,6),new Uint8Array([157,1,42])))throw Error('invalid_webp_vp8');return{w:view(b).getUint16(6,true)&16383,h:view(b).getUint16(8,true)&16383,alpha:false}}
 if(b.length<5||b[0]!==47)throw Error('invalid_webp_vp8l');const bits=view(b).getUint32(1,true);if(bits>>>29)throw Error('invalid_webp_version');return{w:(bits&16383)+1,h:((bits>>>14)&16383)+1,alpha:Boolean(bits&0x10000000)};
}
function webp(b:Uint8Array,xmp:Uint8Array){
 if(b.length<20||name(b.subarray(0,4))!=='RIFF'||name(b.subarray(8,12))!=='WEBP'||view(b).getUint32(4,true)+8!==b.length)throw Error('invalid_webp');
 let p=12,segments=0,extended:Uint8Array|null=null,im:ReturnType<typeof vp8Size>|null=null,alpha=false,icc=false;const chunks:Uint8Array[]=[];
 while(p+8<=b.length){
  if(++segments>64)throw Error('photo_structure_limit');
  const tag=name(b.subarray(p,p+4)),n=view(b).getUint32(p+4,true),end=p+8+n+(n&1);if(n>MAX_SCHOOL_PHOTO_BYTES||end>b.length)throw Error('invalid_webp_chunk');const payload=b.subarray(p+8,p+8+n);
  if(tag==='VP8X'){if(extended||p!==12||n!==10||payload[0]&2)throw Error('invalid_or_animated_webp');extended=new Uint8Array(payload)}
  else if(tag==='VP8 '||tag==='VP8L'){if(im)throw Error('multiple_webp_frames');im=vp8Size(tag,payload);chunks.push(riffChunk(tag,payload))}
  else if(tag==='ICCP'){if(icc)throw Error('duplicate_icc');icc=true;chunks.push(riffChunk(tag,payload))}
  else if(tag==='ALPH'){if(alpha)throw Error('duplicate_alpha');alpha=true;chunks.push(riffChunk(tag,payload))}
  else if(tag==='EXIF'){exifOrientation(eq(payload.subarray(0,6),ascii('Exif\0\0'))?payload.subarray(6):payload)}
  else if(tag==='ANIM'||tag==='ANMF')throw Error('animated_photo_unsupported');
  p=end;
 }
 if(p!==b.length||!im||!im.w||!im.h)throw Error('invalid_webp_frame');
 const flags=(icc?32:0)|(alpha||im.alpha?16:0)|4;
 const vp8x=new Uint8Array([flags,0,0,0,...u24(im.w-1),...u24(im.h-1)]);
 if(extended&&!eq(extended.subarray(4),vp8x.subarray(4)))throw Error('invalid_webp_canvas');
 const data=concat([ascii('WEBP'),riffChunk('VP8X',vp8x),...chunks,riffChunk('XMP ',xmp)]);
 return concat([ascii('RIFF'),le(data.length),data]);
}
export function stampSchoolPhoto(bytes:Uint8Array,mime:string,credits:Credits){
 if(bytes.length<12||bytes.length>MAX_SCHOOL_PHOTO_BYTES)throw Error('photo_size_limit');
 const xmp=xmpPacket(credits);
 if(mime==='image/jpeg')return {bytes:jpeg(bytes,xmp),extension:'jpg'};
 if(mime==='image/png')return {bytes:png(bytes,xmp),extension:'png'};
 if(mime==='image/webp')return {bytes:webp(bytes,xmp),extension:'webp'};
 throw Error('unsupported_photo_type');
}

export type DownloadPolicy={id:number;url:string;albumSlug:string|null;downloadable:boolean;downloadTitle:string|null;creatorCredit:string|null;copyrightHolder:string|null};
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export const unavailableSchoolPhoto=(status=422)=>Response.json({ok:false,error:status===404?'download_not_approved':status===503?'download_unavailable':'photo_cannot_be_stamped'},{status,headers});
export function schoolDownloadResponse(policy:DownloadPolicy,bytes:Uint8Array,mime:string){
 if(!policy.downloadable||!validSchoolAlbum(policy.albumSlug)||!policy.downloadTitle||!policy.creatorCredit||!policy.copyrightHolder)return unavailableSchoolPhoto(404);
 try{
  const file=stampSchoolPhoto(bytes,mime,{title:policy.downloadTitle,creator:policy.creatorCredit,copyrightHolder:policy.copyrightHolder,source:'https://urbangangtour.co.ke/gallery/'+policy.albumSlug});
  return new Response(file.bytes,{headers:{...headers,'Content-Type':mime,'Content-Length':String(file.bytes.length),'Content-Disposition':'attachment; filename="UGT-school-photo-'+policy.id+'.'+file.extension+'"'}});
 }catch{return unavailableSchoolPhoto()}
}
export async function readPhotoResponse(response:Response){
 if(!response.ok||response.status!==200||!response.body)throw Error('photo_unavailable');
 const raw=response.headers.get('content-length');if(raw!==null&&(!/^\d+$/.test(raw)||Number(raw)>MAX_SCHOOL_PHOTO_BYTES)){await response.body.cancel();throw Error('photo_size_limit')}
 const mime=response.headers.get('Content-Type')?.split(';')[0].trim()||'';
 if(!['image/jpeg','image/png','image/webp'].includes(mime)){await response.body.cancel();throw Error('unsupported_photo_type')}
 const reader=response.body.getReader();let size=0;const chunks:Uint8Array[]=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_SCHOOL_PHOTO_BYTES)throw Error('photo_size_limit');chunks.push(value)}}
 finally{await reader.cancel().catch(()=>{})}
 if(raw!==null&&Number(raw)!==size)throw Error('photo_size_mismatch');return {mime,bytes:concat(chunks)};
}
