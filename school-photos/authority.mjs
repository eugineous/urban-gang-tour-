// Existing DB q() and UGT_MEDIA binding adapters. Source review only; no schema
// initialization, provider calls, write retries or alternate authority fallback.
const active="s.revoked_at IS NULL AND s.expires_at>now() AND g.revoked_at IS NULL AND g.expires_at>now() AND a.revoked_at IS NULL AND a.expires_at>now() AND a.approval='approved'";
const access="school_photo_session s JOIN school_photo_grant g ON g.id=s.grant_id JOIN school_photo_album a ON a.id=g.album_id";
const approved="p.album_id=a.id AND p.approval='approved' AND p.withdrawn_at IS NULL AND EXISTS (SELECT 1 FROM school_photo_grant_asset ga WHERE ga.grant_id=g.id AND ga.asset_id=p.id)";
export function sqlSchoolPhotoAuthority(q){
 return {
  async availability(slug){
   const rows=await q("SELECT EXISTS(SELECT 1 FROM school_photo_album a JOIN school_photo_asset p ON p.album_id=a.id WHERE a.gallery_slug=$1 AND a.public_unlock_entry=true AND a.approval='approved' AND a.revoked_at IS NULL AND a.expires_at>now() AND p.approval='approved' AND p.withdrawn_at IS NULL) AS available",[slug]);
   if(rows.length!==1||typeof rows[0].available!=='boolean')throw Error('school_photo_availability_unverified');return rows[0].available;
  },
  async redeem(codeHash,sessionHash,slug){
   const rows=await q(`WITH eligible AS (UPDATE school_photo_grant g SET redeemed_at=now() FROM school_photo_album a WHERE g.code_hash=$1 AND g.album_id=a.id AND a.gallery_slug=$3 AND g.redeemed_at IS NULL AND g.revoked_at IS NULL AND g.expires_at>now() AND a.expires_at>now() AND a.revoked_at IS NULL AND a.approval='approved' RETURNING g.id,g.expires_at,a.expires_at AS album_expiry) INSERT INTO school_photo_session(hash,grant_id,expires_at) SELECT $2,id,LEAST(expires_at,album_expiry,now()+interval '30 minutes') FROM eligible RETURNING grant_id`,[codeHash,sessionHash,slug]);return rows.length===1;
  },
  async list(sessionHash,slug){
   const rows=await q(`SELECT a.id AS album_id,p.id FROM ${access} LEFT JOIN school_photo_asset p ON ${approved} WHERE s.hash=$1 AND a.gallery_slug=$2 AND ${active} ORDER BY p.id LIMIT 501`,[sessionHash,slug]);
   return rows.length?rows.filter(r=>r.id!==null).map(r=>({id:r.id})):null;
  },
  async asset(sessionHash,id,variant){
   if(!['thumbnail','original'].includes(variant))return null;
   const rows=await q(`SELECT p.id,CASE WHEN $3='thumbnail' THEN p.thumb_key ELSE p.original_key END AS key,CASE WHEN $3='thumbnail' THEN p.thumb_mime ELSE p.original_mime END AS "contentType",CASE WHEN $3='thumbnail' THEN p.thumb_sha256 ELSE p.original_sha256 END AS sha256 FROM ${access} JOIN school_photo_asset p ON ${approved} WHERE s.hash=$1 AND p.id=$2 AND ${active} LIMIT 1`,[sessionHash,id,variant]);return rows[0]||null;
  },
  async issue({id,album,codeHash,assetIds,expiresAt,requestHash}){
   const rows=await q(`WITH eligible AS (SELECT p.id FROM school_photo_asset p JOIN school_photo_album a ON a.id=p.album_id WHERE a.id=$2 AND a.public_unlock_entry=true AND a.approval='approved' AND a.revoked_at IS NULL AND a.expires_at>now() AND p.approval='approved' AND p.withdrawn_at IS NULL AND p.id=ANY($4::text[])), grant_row AS (INSERT INTO school_photo_grant(id,album_id,code_hash,expires_at,issue_request_hash) SELECT $1,$2,$3,LEAST($5::timestamptz,a.expires_at),$6 FROM school_photo_album a WHERE a.id=$2 AND a.public_unlock_entry=true AND a.expires_at>now() AND a.revoked_at IS NULL AND a.approval='approved' AND $5::timestamptz>now() AND $5::timestamptz<=now()+interval '7 days' AND (SELECT count(*) FROM eligible)=cardinality($4::text[]) AND cardinality($4::text[]) BETWEEN 1 AND 500 ON CONFLICT(issue_request_hash) DO NOTHING RETURNING id,expires_at,album_id), assigned AS (INSERT INTO school_photo_grant_asset(grant_id,asset_id) SELECT g.id,p.id FROM grant_row g CROSS JOIN eligible p RETURNING grant_id) SELECT g.id,g.expires_at,a.gallery_slug,(SELECT count(*) FROM assigned) AS assigned FROM grant_row g JOIN school_photo_album a ON a.id=g.album_id`,[id,album,codeHash,assetIds,expiresAt,requestHash]);
   return rows.length===1&&rows[0].id===id&&Number(rows[0].assigned)===assetIds.length?rows[0]:null;
  },
  async ownerAsset(id){
   const rows=await q("SELECT p.id,p.thumb_key AS key,p.thumb_mime AS \"contentType\",p.thumb_sha256 AS sha256 FROM school_photo_asset p JOIN school_photo_album a ON a.id=p.album_id WHERE p.id=$1 AND p.approval='approved' AND p.withdrawn_at IS NULL AND a.approval='approved' AND a.revoked_at IS NULL AND a.expires_at>now() LIMIT 1",[id]);return rows[0]||null;
  },
  async ownerState(){
   const albums=await q("SELECT id,label,gallery_slug AS \"gallerySlug\",approval_evidence_ref AS \"approvalRef\",expires_at::text AS \"expiresAt\" FROM school_photo_album WHERE public_unlock_entry=true AND approval='approved' AND revoked_at IS NULL AND expires_at>now() ORDER BY label,id LIMIT 101");
   const assets=await q("SELECT p.id,p.album_id AS \"albumId\",a.label AS \"albumLabel\",(p.approval='approved' AND p.withdrawn_at IS NULL AND a.approval='approved' AND a.revoked_at IS NULL AND a.expires_at>now()) AS available FROM school_photo_asset p JOIN school_photo_album a ON a.id=p.album_id ORDER BY a.label,p.id LIMIT 501");
   const grants=await q("SELECT g.id,a.label AS \"albumLabel\",g.expires_at::text AS \"expiresAt\",CASE WHEN g.revoked_at IS NOT NULL OR a.revoked_at IS NOT NULL THEN 'revoked' WHEN g.expires_at<=now() OR a.expires_at<=now() THEN 'expired' WHEN g.redeemed_at IS NOT NULL THEN 'redeemed' ELSE 'unused' END AS status,(SELECT count(*)::int FROM school_photo_grant_asset ga WHERE ga.grant_id=g.id) AS \"assetCount\" FROM school_photo_grant g JOIN school_photo_album a ON a.id=g.album_id ORDER BY g.expires_at DESC,g.id LIMIT 501");
   if(albums.length>100||assets.length>500||grants.length>500)throw Error('school_photo_state_limit');return {albums,assets,grants};
  },
  async revokeGrant(id){const rows=await q('UPDATE school_photo_grant SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL RETURNING id',[id]);return rows.length===1;},
  async revokeAsset(id){const rows=await q('UPDATE school_photo_asset SET withdrawn_at=now() WHERE id=$1 AND withdrawn_at IS NULL RETURNING id',[id]);return rows.length===1;},
  async revokeSession(sessionHash){await q('UPDATE school_photo_session SET revoked_at=now() WHERE hash=$1 AND revoked_at IS NULL',[sessionHash]);}
 };
}
export function privateSchoolPhotoObjects(kv){
 return {async get(key){
  if(!/^school-restricted-v1\/[a-f0-9]{32}\/[a-f0-9]{32}\/(thumbnail|original)$/.test(key))return null;
  const result=await kv.getWithMetadata(key,'arrayBuffer');return result?.value?new Uint8Array(result.value):null;
 }};
}
export function sqlSchoolPhotoRate(q){
 return {async take(network,minute){
  // rotating HMAC network bucket, no raw address stored. Dedicated bounded
  // retention cleanup is an operator prerequisite; no live cleanup performed.
  const rows=await q(`INSERT INTO school_photo_rate(bucket,minute,count) VALUES ($1,$2,1) ON CONFLICT(bucket,minute) DO UPDATE SET count=LEAST(school_photo_rate.count+1,121) RETURNING count`,[network,minute]);return rows.length===1&&Number(rows[0].count)<=120;
 }};
}
