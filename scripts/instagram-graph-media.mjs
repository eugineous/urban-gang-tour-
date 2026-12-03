// Official Instagram API (Instagram API with Instagram Login) discovery for the
// owned urban_newsgang professional account. Used instead of the signed-out
// browser check when the owner adds the INSTAGRAM_ACCESS_TOKEN repository
// secret: a long-lived user access token for urban_newsgang with the
// instagram_business_basic permission. Nothing logs in or scrapes; the token
// only lists the account's own media.
//
// The records are shaped like Instagram's own web JSON so the existing
// ownership/shape checks in extractPublicInstagramPosts() still decide what is
// accepted. Width/height are placeholders for candidate selection only: the
// archiver measures the real dimensions with ffprobe after download.
import {INSTAGRAM_ACCOUNT,extractPublicInstagramPosts,validInstagramCdnUrl} from '../lib/instagram-public.mjs';

const API='https://graph.instagram.com/v23.0';
const FIELDS='id,caption,media_type,media_url,thumbnail_url,permalink,shortcode,timestamp,username';

export class InstagramTokenError extends Error{}

function shortcode(item){
 if(typeof item.shortcode==='string'&&/^[A-Za-z0-9_-]{5,40}$/.test(item.shortcode))return item.shortcode;
 try{const parts=new URL(item.permalink).pathname.split('/').filter(Boolean);const code=parts.at(-1);return /^[A-Za-z0-9_-]{5,40}$/.test(code||'')?code:null}catch{return null}
}
function node(item){
 if(!item||typeof item!=='object'||!/^\d{5,40}$/.test(String(item.id||'')))return null;
 const image=item.media_type==='VIDEO'?item.thumbnail_url:item.media_url;
 const out={pk:String(item.id),media_type:item.media_type==='VIDEO'?2:1,image_versions2:{candidates:validInstagramCdnUrl(image)?[{url:image,width:1080,height:1080}]:[]}};
 if(item.media_type==='VIDEO'){if(!validInstagramCdnUrl(item.media_url))return null;out.video_versions=[{url:item.media_url,width:1080,height:1920}]}
 return out;
}
/** Turns one Graph API media object into the web-JSON shape the extractor accepts. */
export function graphMediaToWebPost(item){
 const code=shortcode(item);if(!code||item.username!==INSTAGRAM_ACCOUNT)return null;
 const time=Date.parse(item.timestamp||'');
 const base={pk:String(item.id),code,user:{username:item.username},caption:{text:typeof item.caption==='string'?item.caption:''},...(Number.isFinite(time)?{taken_at:Math.floor(time/1000)}:{})};
 if(item.media_type==='CAROUSEL_ALBUM'){
  const children=(item.children?.data||[]).map(node);if(!children.length||children.some(child=>!child))return null;
  return{...base,media_type:8,carousel_media_count:children.length,carousel_media:children};
 }
 const single=node(item);return single?{...base,...single,pk:String(item.id)}:null;
}

async function get(url,fetcher){
 const response=await fetcher(url,{signal:AbortSignal.timeout(30000)});
 const body=await response.json().catch(()=>({}));
 if(response.status===400||response.status===401||body?.error?.type==='OAuthException')throw new InstagramTokenError('instagram_access_token_invalid_or_expired');
 if(response.status===429||body?.error?.code===4||body?.error?.code===17)throw Error('instagram_rate_limited_no_bypass');
 if(!response.ok)throw Error('instagram_api_unavailable');
 return body;
}

/** Lists the newest owned posts (max 50) through the official API. */
export async function collectGraphInstagram(token,{knownCodes=new Set(),limit=50,fetcher=fetch}={}){
 if(typeof token!=='string'||token.length<20)throw new InstagramTokenError('instagram_access_token_missing');
 const me=await get(API+'/me?fields=username&access_token='+encodeURIComponent(token),fetcher);
 if(me.username!==INSTAGRAM_ACCOUNT)throw Error('only_owned_instagram_allowed');
 const records=[];let url=API+'/me/media?fields='+encodeURIComponent(FIELDS+',children{id,media_type,media_url,thumbnail_url}')+'&limit=25&access_token='+encodeURIComponent(token);
 for(let page=0;page<4&&url&&records.length<limit;page++){
  const body=await get(url,fetcher);
  for(const item of Array.isArray(body.data)?body.data:[]){const post=graphMediaToWebPost(item);if(post)records.push(post)}
  const next=body.paging?.next;url=typeof next==='string'&&next.startsWith(API.replace('/v23.0',''))?next:null;
 }
 const posts=extractPublicInstagramPosts({items:records.slice(0,limit)});
 const knownVisible=posts.filter(post=>knownCodes.has(post.code)).length;
 return{posts:posts.filter(post=>!knownCodes.has(post.code)),knownVisible,failures:[],coverage:'Official Instagram API: newest owned posts of urban_newsgang.',http:[]};
}
