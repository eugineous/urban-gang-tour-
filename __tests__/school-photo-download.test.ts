import {expect,it} from 'vitest';
import sharp from 'sharp';
import {stampSchoolPhoto,schoolDownloadResponse,readPhotoResponse,MAX_SCHOOL_PHOTO_BYTES} from '@/lib/server/school-photo-download';
const credits={title:'Example School Festival',creator:'Verified Photographer',copyrightHolder:'Verified Rights Holder',source:'https://urbangangtour.co.ke/gallery/school-lari'};
const source=()=>sharp({create:{width:640,height:480,channels:3,background:'#ad0061'}});
for(const type of ['jpeg','png','webp'] as const)it('stamps '+type+' with exact rights/creator/source and preserves decoded pixels',async()=>{
 const original=await source().toFormat(type).toBuffer();
 const result=stampSchoolPhoto(new Uint8Array(original),'image/'+type,credits);
 const m=await sharp(result.bytes).metadata();expect(m.width).toBe(640);expect(m.height).toBe(480);
 expect(await sharp(result.bytes).raw().toBuffer()).toEqual(await sharp(original).raw().toBuffer());
 const text=new TextDecoder().decode(result.bytes);
 for(const v of ['Verified Photographer','Verified Rights Holder','Urban Gang Tour','Example School Festival','https://urbangangtour.co.ke/gallery/school-lari','http://iptc.org/std/Iptc4xmpExt/2008-02-29/','xmpRights:UsageTerms'])expect(text).toContain(v);
 expect(text).not.toContain('© Urban Gang Tour');expect(m.exif).toBeUndefined();
});
it('rejects unsupported format, oversized media, malformed bytes, noncanonical source and EXIF orientation that would alter presentation',async()=>{
 for(const type of ['image/gif','video/mp4','image/jpeg','image/webp','image/png'])expect(()=>stampSchoolPhoto(new Uint8Array(32),type,credits)).toThrow();
 expect(()=>stampSchoolPhoto(new Uint8Array(MAX_SCHOOL_PHOTO_BYTES+1),'image/png',credits)).toThrow('photo_size_limit');
 const rotated=await source().withMetadata({orientation:6}).jpeg().toBuffer();expect(()=>stampSchoolPhoto(rotated,'image/jpeg',credits)).toThrow('orientation_requires_review');
 for(const invalid of ['https://example.test/photo','https://urbangangtour.co.ke/gallery/school-lari?code=PRIVATE','https://urbangangtour.co.ke/gallery/school-fake','https://urbangangtour.co.ke/school-photos','https://urbangangtour.co.ke/media/gallery/sample/hash/photo.webp'])expect(()=>stampSchoolPhoto(rotated,'image/jpeg',{...credits,source:invalid})).toThrow('invalid_credit_metadata');
});
it('strips previous EXIF and XMP private content rather than copying it',async()=>{
 const original=await source().withExif({IFD0:{Artist:'PRIVATE_FIXTURE_NAME'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'1/1 2/1 3/1'}}).jpeg().toBuffer();
 const stamped=stampSchoolPhoto(original,'image/jpeg',credits).bytes;
 expect(new TextDecoder().decode(stamped)).not.toContain('PRIVATE_FIXTURE_NAME');expect((await sharp(stamped).metadata()).exif).toBeUndefined();
});
it('approved school download only produces attachment with exact metadata or explicit error, never fallback original',async()=>{
 const img=await source().webp().toBuffer();const p={id:42,url:'/media/gallery/sample/hash/photo.webp',downloadable:true,albumSlug:'school-lari',downloadTitle:credits.title,creatorCredit:credits.creator,copyrightHolder:credits.copyrightHolder};
 const r=schoolDownloadResponse(p,img,'image/webp');expect(r.status).toBe(200);expect(r.headers.get('Content-Disposition')).toBe('attachment; filename="UGT-school-photo-42.webp"');expect(r.headers.get('Cache-Control')).toBe('private, no-store');expect(new TextDecoder().decode(await r.arrayBuffer())).toContain('Verified Photographer');
 expect(schoolDownloadResponse({...p,downloadable:false},img,'image/webp').status).toBe(404);
 expect(schoolDownloadResponse(p,new Uint8Array(32),'image/webp').status).toBe(422);
 await expect(readPhotoResponse(new Response(new Uint8Array(4),{headers:{'Content-Type':'image/webp','Content-Length':String(MAX_SCHOOL_PHOTO_BYTES+1)}}))).rejects.toThrow('photo_size_limit');
});
