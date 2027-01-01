import {createHash} from 'node:crypto';
const id='a'.repeat(32),album='b'.repeat(32),key='school-restricted-v1/'+album+'/'+id+'/',bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]),sha256=createHash('sha256').update(bytes).digest('hex');
let session=null,revoked=false,grant=null,codeHash=null;const photo={id,contentType:'image/png',sha256};
export function runtimeQuery(env){return async(sql,p=[])=>{
 if(env.FAIL_DB==='yes')throw Error('fixture_db_unavailable');
 if(sql.startsWith('SELECT EXISTS'))return [{available:true}];
 if(sql.includes('WITH eligible AS (UPDATE')){if(revoked||session||p[0]!==codeHash||p[2]!=='school-koinange')return [];session=p[1];return [{grant_id:grant}];}
 if(sql.includes('WITH eligible AS (SELECT')){if(grant)return [];grant=p[0];codeHash=p[2];return [{id:p[0],expires_at:p[4],gallery_slug:p[6],assigned:p[3].length}];}
 if(sql.startsWith('SELECT id,label,gallery_slug'))return [{id:album,label:'Synthetic album',gallerySlug:'school-koinange',approvalRef:'synthetic-only',expiresAt:'2099-01-01T00:00:00Z'}];
 if(sql.startsWith('SELECT p.id,p.album_id'))return [{id,albumId:album,albumLabel:'Synthetic album',available:true}];
 if(sql.startsWith('SELECT g.id,a.label'))return grant?[{id:grant,albumLabel:'Synthetic album',expiresAt:'2099-01-01T00:00:00Z',status:revoked?'revoked':'unused',assetCount:1}]:[];
 if(sql.startsWith('SELECT p.id,p.thumb_key'))return [{...photo,key:key+'thumbnail'}];
 if(sql.startsWith('UPDATE school_photo_grant')&&p[0]===grant){revoked=true;return [{id:p[0]}];}
 if(sql.startsWith('SELECT a.id AS album_id'))return !revoked&&p[0]===session&&p[1]==='school-koinange'?[{album_id:album,id}]:[];
 if(sql.startsWith('SELECT p.id,CASE'))return !revoked&&p[0]===session&&p[1]===id?[{...photo,key:key+p[2]}]:[];
 throw Error('unsupported_fixture_query');
};}
