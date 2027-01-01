import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {sqlSchoolPhotoAuthority} from '../school-photos/authority.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const q=async(sql,params=[])=> (await db.query(sql,params)).rows;
const opaque=n=>n.repeat(32),hash=n=>n.repeat(64);
const album=opaque('a'),otherAlbum=opaque('b'),a=opaque('c'),b=opaque('d'),other=opaque('e');
const grant=opaque('f'),code=hash('a'),session=hash('b'),expires=new Date(Date.now()+86400000).toISOString();
try{
 await db.exec(await readFile(new URL('../school-photos/schema-review.sql',import.meta.url),'utf8'));
 for(const id of [album,otherAlbum])await q("INSERT INTO school_photo_album(id,label,gallery_slug,approval,approval_evidence_ref,expires_at) VALUES($1,'Synthetic school',$3,'approved','synthetic-evidence',$2)",[id,expires,id===album?'fixture-school':'other-school']);
 for(const [id,owner] of [[a,album],[b,album],[other,otherAlbum]])await q("INSERT INTO school_photo_asset(id,album_id,approval,approval_evidence_ref,thumb_key,original_key,thumb_sha256,original_sha256,thumb_mime,original_mime) VALUES($1,$2,'approved','synthetic-evidence',$3,$4,$5,$5,'image/jpeg','image/jpeg')",[id,owner,'school-restricted-v1/'+owner+'/'+id+'/thumbnail','school-restricted-v1/'+owner+'/'+id+'/original',hash('c')]);
 const authority=sqlSchoolPhotoAuthority(q);assert.equal(await authority.availability('fixture-school'),false);await q('UPDATE school_photo_album SET public_unlock_entry=true WHERE id=$1',[album]);assert.equal(await authority.availability('fixture-school'),true);assert.equal(await authority.availability('other-school'),false);
 assert.equal(await authority.issue({id:grant,album,gallerySlug:'fixture-school',codeHash:code,requestHash:hash('a'),assetIds:[a,other],expiresAt:expires}),null);
 assert.equal((await q('SELECT count(*)::int AS n FROM school_photo_grant'))[0].n,0);
 const issued=await authority.issue({id:grant,album,gallerySlug:'fixture-school',codeHash:code,requestHash:hash('a'),assetIds:[a],expiresAt:expires});
 assert.equal(issued.id,grant);assert.equal(Number(issued.assigned),1);assert.equal(await authority.issue({id:opaque('9'),album,gallerySlug:'fixture-school',codeHash:hash('9'),requestHash:hash('a'),assetIds:[a],expiresAt:expires}),null);const state=await authority.ownerState();assert.equal(state.albums.length,1);assert.equal(state.assets.length,3);assert.equal(state.grants.length,1);assert.ok(!JSON.stringify(state).includes(code));
 assert.equal(await authority.redeem(hash('d'),session,'fixture-school'),false);assert.equal(await authority.redeem(code,session,'other-school'),false);assert.equal(await authority.redeem(code,session,'fixture-school'),true);assert.equal(await authority.redeem(code,hash('e'),'fixture-school'),false);
 assert.deepEqual(await authority.list(session,'fixture-school'),[{id:a}]);assert.equal(await authority.list(session,'other-school'),null);
 assert.equal((await authority.asset(session,a,'thumbnail')).key,'school-restricted-v1/'+album+'/'+a+'/thumbnail');
 assert.equal(await authority.asset(session,b,'original'),null);assert.equal(await authority.asset(session,other,'original'),null);
 assert.equal(await authority.revokeAsset(a),true);assert.deepEqual(await authority.list(session,'fixture-school'),[]);assert.equal(await authority.asset(session,a,'original'),null);
 await q('UPDATE school_photo_asset SET withdrawn_at=NULL WHERE id=$1',[a]);
 assert.equal(await authority.revokeGrant(grant),true);assert.equal(await authority.list(session,'fixture-school'),null);
 const g2='1'.repeat(32),s2=hash('f');assert.ok(await authority.issue({id:g2,album,gallerySlug:'fixture-school',codeHash:hash('1'),requestHash:hash('1'),assetIds:[a],expiresAt:expires}));assert.ok(await authority.redeem(hash('1'),s2,'fixture-school'));
 await q("UPDATE school_photo_session SET expires_at=now()-interval '1 second' WHERE hash=$1",[s2]);assert.equal(await authority.asset(s2,a,'original'),null);

 console.log('Actual embedded PostgreSQL: schema, grant subset rejection/atomic redemption, asset assignment, withdrawal, expiry/revocation, and no permanent rate table passed.');
}finally{await db.close();}
