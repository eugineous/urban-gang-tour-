import {NEWS_AUTHORS,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';

/**
 * Which signed-in admin is which Urban News host. Only a host may send the
 * public breaking push in their own name, so this is decided on the server
 * from the session's verified Google email, never from a request body.
 *
 * Worker secret/variable URBAN_NEWS_HOST_EMAILS, comma separated:
 *   eugine-micah=owner@example.com,lucy-ogunde=lucy@example.com
 * A host may list more than one email. Unknown slugs and malformed pairs are
 * ignored. Unset means no admin is linked to a host (approvals then set the
 * banner only, and only the owner may decide).
 */
export function newsHostForEmail(email:unknown,env:Record<string,string|undefined>=process.env):NewsAuthorSlug|null{
 if(typeof email!=='string'||!email.includes('@')||email.length>320)return null;
 const wanted=email.trim().toLowerCase();
 for(const pair of String(env.URBAN_NEWS_HOST_EMAILS||'').split(/[,;\s]+/)){
  const at=pair.indexOf('=');if(at<1)continue;
  const slug=pair.slice(0,at).trim().toLowerCase(),address=pair.slice(at+1).trim().toLowerCase();
  if(Object.hasOwn(NEWS_AUTHORS,slug)&&address.includes('@')&&address===wanted)return slug as NewsAuthorSlug;
 }
 return null;
}
