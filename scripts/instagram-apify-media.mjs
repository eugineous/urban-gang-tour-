// Owned-post discovery for urban_newsgang through Apify's public Instagram
// scraper (owner decision, 3 Dec 2026: no Instagram API). Apify reads the
// public profile for us; nothing logs in to Instagram from this repository.
// Needs the owner's APIFY_TOKEN repository secret (Apify's free monthly
// credits cover a few runs a day of the newest 50 posts).
//
// Records are reshaped into Instagram's own web-JSON shape so the existing
// ownership and shape checks in extractPublicInstagramPosts() still decide
// what is accepted, exactly as for the other discovery paths.
import {INSTAGRAM_ACCOUNT,INSTAGRAM_PROFILE,extractPublicInstagramPosts,validInstagramCdnUrl} from '../lib/instagram-public.mjs';

export const APIFY_ACTOR_URL='https://api.apify.com/v2/acts/apify~instagram-scraper/run-sync-get-dataset-items';
export class ApifyTokenError extends Error{}

const CODE=/^[A-Za-z0-9_-]{5,40}$/;
function media(item){
 const id=String(item?.id??'');
 if(!/^\d{5,40}$/.test(id))return null;
 const video=item.type==='Video'||!!item.videoUrl;
 const image=item.displayUrl;
 const out={pk:id,media_type:video?2:1,image_versions2:{candidates:validInstagramCdnUrl(image)?[{url:image,width:1080,height:1080}]:[]}};
 if(video){if(!validInstagramCdnUrl(item.videoUrl))return null;out.video_versions=[{url:item.videoUrl,width:1080,height:1920}]}
 else if(!out.image_versions2.candidates.length)return null;
 return out;
}
/** One Apify Instagram post in the web-JSON shape the extractor accepts; null for anything not owned or malformed. */
export function apifyPostToWebPost(item){
 if(!item||typeof item!=='object'||item.ownerUsername!==INSTAGRAM_ACCOUNT||!CODE.test(String(item.shortCode||'')))return null;
 const time=Date.parse(item.timestamp||'');
 const base={code:item.shortCode,user:{username:item.ownerUsername},caption:{text:typeof item.caption==='string'?item.caption:''},...(Number.isFinite(time)?{taken_at:Math.floor(time/1000)}:{})};
 if(item.type==='Sidecar'&&Array.isArray(item.childPosts)&&item.childPosts.length){
  const children=item.childPosts.map(media);if(children.some(child=>!child))return null;
  return{...base,pk:String(item.id),media_type:8,carousel_media_count:children.length,carousel_media:children};
 }
 const single=media(item);return single?{...base,...single}:null;
}

/** The newest owned posts (max `limit`) through Apify; known shortcodes are reported, not re-imported. */
export async function collectApifyInstagram(token,{knownCodes=new Set(),limit=50,fetcher=fetch}={}){
 if(typeof token!=='string'||token.length<20)throw new ApifyTokenError('apify_token_missing');
 const response=await fetcher(APIFY_ACTOR_URL,{method:'POST',signal:AbortSignal.timeout(280_000),
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({directUrls:[INSTAGRAM_PROFILE],resultsType:'posts',resultsLimit:limit,addParentData:false})});
 const body=await response.json().catch(()=>null);
 if(response.status===401||response.status===403)throw new ApifyTokenError('apify_token_invalid');
 if(response.status===402)throw Error('apify_credits_exhausted');
 if(response.status===429)throw Error('instagram_rate_limited_no_bypass');
 if(!response.ok||!Array.isArray(body))throw Error('apify_unavailable');
 const records=body.map(apifyPostToWebPost).filter(Boolean).slice(0,limit);
 const posts=extractPublicInstagramPosts({items:records});
 const knownVisible=posts.filter(post=>knownCodes.has(post.code)).length;
 return{posts:posts.filter(post=>!knownCodes.has(post.code)),knownVisible,failures:[],coverage:'Apify public Instagram scraper: newest posts of urban_newsgang.',http:[]};
}
