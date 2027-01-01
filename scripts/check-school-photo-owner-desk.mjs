import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSchoolPhotoOwnerDesk} from '../school-photos/owner-desk.mjs';
import {createSchoolPhotoOwnerReview} from '../school-photos/owner-review.mjs';
import {schoolPhotoMainBoundary} from '../school-photos/main-boundary.mjs';
import {patchSchoolPhotoBoundary} from './patch-school-photo-main-boundary.mjs';
import {prepareRestrictedPhoto} from '../school-photos/ingestion-preflight.mjs';
const validAlbum=slug=>['fixture-school','other-school'].includes(slug);
const origin='https://urbangangtour.co.ke',root='/admin/school-photos',secret='synthetic long owner secret never production',album='a'.repeat(32),asset='b'.repeat(32),requestId='c'.repeat(32);
const verifyOwner=async req=>req.headers.get('Cookie')==='owner=synthetic';
const request=(path,owner=true,params=null)=>new Request(origin+path,{headers:{Cookie:owner?'owner=synthetic':'crew=synthetic',...(params?{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'}:{})},...(params?{method:'POST',body:new URLSearchParams(params)}:{})});
function fixture(){
 let state={albums:[{id:album,label:'Synthetic School',gallerySlug:'fixture-school',approvalRef:'fixture',expiresAt:'2027-01-02'}],assets:[{id:asset,albumId:album,albumLabel:'Synthetic School',available:true}],grants:[]},calls=0;const requests=new Set();
 const authority={async ownerState(){return state;},async issue(x){calls++;if(requests.has(x.requestHash))return null;requests.add(x.requestHash);state.grants.push({id:x.id,albumLabel:'Synthetic School',status:'unused',expiresAt:x.expiresAt,assetCount:1});return {id:x.id,expires_at:x.expiresAt,gallery_slug:'fixture-school'};},async revokeGrant(id){const g=state.grants.find(x=>x.id===id);if(!g||g.status==='revoked')return false;g.status='revoked';return true;},async revokeAsset(id){const p=state.assets.find(x=>x.id===id);if(!p||!p.available)return false;p.available=false;return true;}};
 const review=createSchoolPhotoOwnerReview({enabled:true,authority,verifyOwner,secret,validAlbum});
 return {desk:createSchoolPhotoOwnerDesk({enabled:true,authority,review,verifyOwner,validAlbum,qrImage:async()=> 'data:image/png;base64,AAAA'}),state,calls:()=>calls};
}
const issue=[['action','issue'],['album',album],['gallerySlug','fixture-school'],['asset',asset],['hours','24'],['confirm','yes'],['requestId',requestId]];
test('owner desk denies crew, requires explicit confirmation, exposes only one-time code after confirmed write and deduplicates re-submit',async()=>{
 const f=fixture();assert.equal((await f.desk(request(root,false))).status,403);assert.equal((await f.desk(request(root+'/action',false,issue))).status,403);assert.equal(f.calls(),0);
 const page=await f.desk(request(root));assert.equal(page.status,200);assert.match(await page.text(),/Synthetic School/);
 const missing=await f.desk(request(root+'/action',true,issue.filter(x=>x[0]!=='confirm')));assert.equal(missing.status,400);assert.equal(f.calls(),0);
 const issued=await f.desk(request(root+'/action',true,issue));assert.equal(issued.status,201);const html=await issued.text();assert.match(html,/One-time code issued/);assert.match(html,/Gallery album QR code/);assert.match(html,/https:\/\/urbangangtour.co.ke\/gallery\/fixture-school/);assert.ok(!html.includes('#school-code='));
 assert.equal((await f.desk(request(root+'/action',true,issue))).status,409);assert.equal(f.state.grants.length,1);
 const list=await (await f.desk(request(root))).text();assert.ok(!list.includes('#school-code='));const grant=f.state.grants[0].id;
 assert.equal((await f.desk(request(root+'/action',true,[['action','revoke'],['grant',grant],['confirm','yes']]))).status,200);assert.equal(f.state.grants[0].status,'revoked');
 assert.equal((await f.desk(request(root+'/action',true,[['action','withdraw'],['asset',asset],['confirm','yes']]))).status,200);assert.equal(f.state.assets[0].available,false);
});
test('MAIN boundary requires durable v2 exact owner, strips raw cookie and auth, denies public restricted storage path',async()=>{
 let forwarded=0;const live={async fetch(req){forwarded++;assert.equal(req.headers.get('cookie'),'ugt_admin=verified-bridge');assert.equal(req.headers.get('authorization'),null);return new Response('fixture');}};
 const req=new Request(origin+root,{headers:{Cookie:'ugt_admin=raw; foo=bar',Authorization:'Bearer raw'}});
 assert.equal((await schoolPhotoMainBoundary(req,{version:1,email:'owner',token:'bridge'},'owner',live,{},{})).status,403);
 assert.equal((await schoolPhotoMainBoundary(req,{version:2,email:'crew',token:'bridge'},'owner',live,{},{})).status,403);
 assert.equal((await schoolPhotoMainBoundary(req,{version:2,email:'owner',token:'verified-bridge'},'owner',live,{},{})).status,200);
 assert.equal(forwarded,1);assert.equal(await schoolPhotoMainBoundary(new Request(origin+'/gallery'),null,'owner',live,{},{}),null);
 assert.equal((await schoolPhotoMainBoundary(new Request(origin+'/media/school-restricted-v1/'+album+'/'+asset+'/original'),null,'owner',live,{},{})).status,404);
 const base='  const sessionsResult=ownerSessionManagement(req,current,owner);if(sessionsResult)return sessionsResult;';
 assert.match(patchSchoolPhotoBoundary(base,createHash('sha256').update(base).digest('hex')),/schoolPhotoMainBoundary/);
 assert.throws(()=>patchSchoolPhotoBoundary(base,'0'.repeat(64)));
});
test('ingestion preflight stamps and validates exact dimensions, canonical attribution, private immutable hashes; no writes',()=>{
 const credits={title:'School event recap',creator:'Verified creator',copyrightHolder:'Verified owner',source:'https://urbangangtour.co.ke/gallery/fixture-school'};
 const bytes=new Uint8Array([1,2,3]),data={album,asset,gallerySlug:'fixture-school',validAlbum,original:{bytes,mime:'image/png'},thumbnail:{bytes,mime:'image/png'},credits,approvedForChannel:true,measure:()=>({width:10,height:10}),stampSchoolPhoto:()=>({bytes:new Uint8Array([4,5,6]),extension:'png'})};
 const result=prepareRestrictedPhoto(data);assert.match(result.original.key,/^school-restricted-v1\//);assert.equal(result.original.sha256,createHash('sha256').update(result.original.bytes).digest('hex'));assert.equal(result.requiredStorageBytes,6);assert.equal(result.needsSeparateOwnerStorageApproval,true);
 assert.throws(()=>prepareRestrictedPhoto({...data,approvedForChannel:false}));
 assert.throws(()=>prepareRestrictedPhoto({...data,credits:{...credits,source:credits.source+'#secret'}}));
 assert.throws(()=>prepareRestrictedPhoto({...data,measure:b=>({width:b[0],height:10})}));
});
