import {beforeAll,afterAll,it,expect,vi} from 'vitest';
import {Pool} from 'pg';
const fixture=vi.hoisted(()=>({pool:null as any,enabled:process.env.UGT_ENGAGEMENT_LOCAL_PG==='1'}));
vi.mock('@/lib/server/db',()=>({
 q:async(sql:string,args:unknown[]=[])=>{const r=await fixture.pool.query(sql,args);return r.rows},
 qSchema:async(sql:string[])=>{for(const s of sql)await fixture.pool.query(s)},
 db:()=>({connect:()=>fixture.pool.connect(),end:async()=>{}})
}));
import {album,initEngagement,policy,state,setLike,submitComment,pendingComments,moderateComment,reviewPolicy,downloadEligibleByUrl,MAX_ASSET_REACTIONS,MAX_DAILY_WRITES} from '@/lib/server/gallery-engagement';
const enabled=fixture.enabled;
const a='a'.repeat(64),b='b'.repeat(64);
beforeAll(async()=>{
 if(!enabled)return;
 // No production connection strings permitted by the fixture.
 fixture.pool=new Pool({host:'127.0.0.1',port:5432,database:'ugt_engagement_fixture',user:'postgres',password:'fixture-only',max:5});
 await fixture.pool.query(`CREATE TABLE gallery_photos(id integer PRIMARY KEY,url text,published boolean,removed_at timestamptz,version integer,caption text,category text,media_type text,width integer,height integer);
 INSERT INTO gallery_photos(id,url,published,removed_at,version,caption,category,media_type) VALUES(1,'/media/gallery/a/hash/photo.webp',true,null,1,'Adult production','Campus','photograph'),(2,'/media/gallery/b/hash/photo.webp',false,null,1,'Draft','Campus','photograph'),(3,'https://www.youtube.com/watch?v=fixture',true,null,1,'Provider','Campus','youtube'),(4,'/media/gallery/c/hash/photo.webp',true,now(),1,'Withdrawn','Campus','photograph'),(5,'/media/gallery/d/hash/photo.webp',true,null,1,'Other local','Campus','photograph'),(6,'/media/gallery/e/hash/photo.webp',true,null,1,'School programme','High schools','photograph'),(7,'/media/gallery/video/hash/film.mp4',true,null,1,'School film','High schools','video')`);
 await initEngagement();
},20000);
afterAll(async()=>{if(enabled)await fixture.pool?.end()});
it.skipIf(!enabled)('default deny, ownership/no-minors/release evidence and separate download rights are mandatory',async()=>{
 expect(await state(1,a)).toEqual({ok:true,eligible:false,downloadable:false});
 for(const id of [2,3,4])expect(await policy(id)).toBeNull();
 await expect(reviewPolicy(1,1,true,false,'fixture evidence',true,false,true,true)).rejects.toThrow('review_evidence_required');
 await expect(reviewPolicy(1,1,true,true,'fixture evidence',true,true,true,false)).rejects.toThrow('school_release_evidence_required');
 await reviewPolicy(1,1,true,false,'fixture evidence',true,true,true,false);
 expect(await downloadEligibleByUrl('/media/gallery/a/hash/photo.webp')).toBeNull();
 expect(await state(1,a)).toMatchObject({eligible:true,downloadable:false,likes:0,liked:false,comments:[]});
 const expires='2099-12-31';
 await expect(reviewPolicy(6,1,true,false,'fixture evidence',true,true,true,false)).rejects.toThrow('youth_engagement_disabled');
 await expect(reviewPolicy(6,1,false,true,'',true,false,false,true,true,true,'release ref school','School event','Verified Photographer','Verified Holder','liaison record',expires,false,'school-lari',true)).rejects.toThrow('school_release_evidence_required');
 await expect(reviewPolicy(7,1,false,true,'',true,false,false,true,true,true,'release ref school','School event','Verified Photographer','Verified Holder','liaison record',expires,true,'school-lari',true)).rejects.toThrow('download_school_photo_only');
 await expect(reviewPolicy(6,1,false,true,'',true,false,false,true,true,true,'release ref school','School event','Verified Photographer','Verified Holder','liaison record',expires,true,'school-fake',true)).rejects.toThrow('school_release_evidence_required');
 await expect(reviewPolicy(6,1,false,true,'',true,false,false,true,true,true,'release ref school','School event','Verified Photographer','Verified Holder','liaison record',expires,true,'school-lari',false)).rejects.toThrow('school_release_evidence_required');
 await reviewPolicy(6,1,false,true,'',true,false,false,true,true,true,'release ref school','School event','Verified Photographer','Verified Holder','liaison record',expires,true,'school-lari',true);
 expect(await state(6,a)).toMatchObject({eligible:false,downloadable:true});
 expect(await album('school-lari',null)).toEqual({ok:true,verified:true,photos:[{id:'6',url:'/media/gallery/e/hash/photo.webp',caption:'School event',altText:'Approved Urban Gang Tour school event photograph',downloadable:true}],next:null});
 expect(await album('school-loreto',null)).toMatchObject({photos:[]});
 expect(await downloadEligibleByUrl('/media/gallery/e/hash/photo.webp')).toMatchObject({creatorCredit:'Verified Photographer',copyrightHolder:'Verified Holder'});
 await expect(setLike(6,a,true)).rejects.toThrow('engagement_disabled');
 await fixture.pool.query("UPDATE gallery_engagement_policy SET release_expires_at=now()-interval '1 day' WHERE asset_id=6");expect(await downloadEligibleByUrl('/media/gallery/e/hash/photo.webp')).toBeNull();
});
it.skipIf(!enabled)('concurrent like dedup, unlike idempotence and real aggregate',async()=>{
 await Promise.all([setLike(1,a,true),setLike(1,a,true),setLike(1,b,true)]);
 expect(await state(1,a)).toMatchObject({likes:2,liked:true});
 await Promise.all([setLike(1,a,false),setLike(1,a,false)]);
 expect(await state(1,a)).toMatchObject({likes:1,liked:false});
});
it.skipIf(!enabled)('pending comments are never public, repeated submit dedup, owner approval publishes exact text only',async()=>{
 const results=await Promise.all([submitComment(1,a,'Great show!'),submitComment(1,a,'Great show!')]);expect(results.every(r=>r.status==='pending')).toBe(true);
 expect((await state(1,a)).comments).toEqual([]);const pending=await pendingComments();expect(pending).toHaveLength(1);expect(JSON.stringify(pending)).not.toContain(a);
 await expect(moderateComment(pending[0].id,'approve',false)).rejects.toThrow('moderation_confirmation_required');
 await moderateComment(pending[0].id,'approve',true);const comments=(await state(1,a)).comments;
 expect(comments).toHaveLength(1);expect(comments?.[0].body).toBe('Great show!');
 await expect(submitComment(1,a,'Second comment')).rejects.toThrow('daily_comment_limit');
 await submitComment(1,b,'Good photos!');const other=(await pendingComments())[0];await moderateComment(other.id,'reject',false);
 expect((await state(1,b)).comments).toHaveLength(1);expect((await fixture.pool.query('SELECT body FROM gallery_engagement_comment WHERE id=$1',[other.id])).rows[0].body).toBe('');
});
it.skipIf(!enabled)('global budget and per-asset capacity are enforced atomically, failed inserts leave no action',async()=>{
 await fixture.pool.query("UPDATE gallery_engagement_budget SET writes=$1",[MAX_DAILY_WRITES]);
 await expect(setLike(1,a,true)).rejects.toThrow('daily_capacity_reached');expect((await state(1,a)).liked).toBe(false);
 await fixture.pool.query('UPDATE gallery_engagement_budget SET writes=0');
 await fixture.pool.query("INSERT INTO gallery_engagement_like(asset_id,asset_version,visitor) SELECT 1,1,md5(i::text)||md5(i::text) FROM generate_series(1,$1) i",[MAX_ASSET_REACTIONS-1]);
 expect((await state(1,a)).likes).toBe(MAX_ASSET_REACTIONS);
 await expect(setLike(1,a,true)).rejects.toThrow('capacity_reached');expect((await state(1,a)).liked).toBe(false);
});
it.skipIf(!enabled)('changed version or withdrawal hides previously approved data and direct download',async()=>{
 await fixture.pool.query('UPDATE gallery_photos SET version=2 WHERE id=1');
 expect(await state(1,a)).toEqual({ok:true,eligible:false,downloadable:false});
 expect(await downloadEligibleByUrl('/media/gallery/a/hash/photo.webp')).toBeNull();
 await expect(reviewPolicy(1,1,true,false,'fixture evidence',true,true,true,true)).rejects.toThrow('asset_changed_refresh');
 await reviewPolicy(1,2,true,false,'fixture evidence',true,true,true,true);
 expect(await state(1,a)).toMatchObject({eligible:true,likes:0,comments:[]});
 await fixture.pool.query('UPDATE gallery_photos SET removed_at=now() WHERE id=1');
 expect(await state(1,a)).toEqual({ok:true,eligible:false,downloadable:false});
 expect(await downloadEligibleByUrl('/media/gallery/a/hash/photo.webp')).toBeNull();
});

it.skipIf(!enabled)('exact album membership uses approved assignment only, bounded keyset, withdrawal/expiry/version and privacy',async()=>{
 await fixture.pool.query(`INSERT INTO gallery_photos(id,url,published,version,caption,category,media_type,width,height)
 SELECT i,'/media/gallery/fixture/hash/'||i||'.webp',true,1,'PRIVATE source caption','Unclassified','photograph',960,720 FROM generate_series(10,54) i;
 INSERT INTO gallery_engagement_policy(asset_id,asset_version,asset_url,engagement,downloadable,evidence,school_release_ref,download_title,creator_credit,copyright_holder,school_liaison_ref,release_expires_at,album_slug)
 SELECT id,version,url,false,true,'School download only','PRIVATE release ref','Approved school event','Public photographer','Rights holder','PRIVATE liaison ref','2099-12-31',CASE WHEN id=54 THEN 'school-loreto' ELSE 'school-lari' END FROM gallery_photos WHERE id BETWEEN 10 AND 54;
 UPDATE gallery_photos SET removed_at=now() WHERE id=11;
 UPDATE gallery_photos SET version=2 WHERE id=12;
 UPDATE gallery_engagement_policy SET release_expires_at=now()-interval '1 day' WHERE asset_id=13`);
 const first=await album('school-lari',null);expect(first.photos).toHaveLength(40);expect(first.next).toBe('52');expect(first.photos[0]).toMatchObject({id:'10',width:960,height:720,caption:'Approved school event',downloadable:true});expect(JSON.stringify(first)).not.toContain('PRIVATE');expect(JSON.stringify(first)).not.toContain('Public photographer');
 const next=await album('school-lari',52);expect(next.photos.map(p=>p.id)).toEqual(['53']);expect(next.next).toBeNull();
 expect((await album('school-loreto',null)).photos.map(p=>p.id)).toEqual(['54']);
 await expect(album('school-fake',null)).rejects.toThrow('unknown_school_album');
 // Owner-assigned school membership denies interactions even when the old caption/category are unclassified.
 expect(await state(10,a)).toMatchObject({eligible:false,downloadable:true});
 await expect(reviewPolicy(10,1,true,false,'fixture evidence',true,true,true,false)).rejects.toThrow('youth_engagement_disabled');
});
