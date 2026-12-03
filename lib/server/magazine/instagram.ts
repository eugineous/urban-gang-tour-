// Instagram carousel auto-post via the Instagram Graph API (container per slide
// -> CAROUSEL container -> media_publish). Runs ONLY when an Instagram user id
// and a Meta access token are configured as Worker secrets:
//   INSTAGRAM_USER_ID (or the existing META_IG_USER_ID)
//   META_ACCESS_TOKEN (or the existing META_IG_TOKEN)
// Tokens travel only in request bodies / the Authorization header, never in a
// URL, and are never logged; failures are reduced to short codes.
import {MAGAZINE_SITE,formatKes,type MagazineIssue} from '@/lib/shared/magazine';
import {claimInstagramPost,saveInstagramState} from './store';

const GRAPH='https://graph.facebook.com/v21.0';
function credentials():{user:string;token:string}|null{
 const user=process.env.INSTAGRAM_USER_ID||process.env.META_IG_USER_ID||'';
 const token=process.env.META_ACCESS_TOKEN||process.env.META_IG_TOKEN||'';
 return /^\d{5,30}$/.test(user)&&token.length>=20&&!/[\s\r\n]/.test(token)?{user,token}:null;
}
export const instagramAutopostConfigured=()=>credentials()!==null;

export function carouselCaption(issue:MagazineIssue):string{
 const lines=issue.cover.coverLines.slice(0,3).map(line=>'• '+line).join('\n');
 return [`The ${issue.monthLabel} issue of Urban News Magazine is out.`,issue.cover.headline,lines,`Buy the full issue (${formatKes(issue.priceKes)}) at urbangangtour.co.ke/magazine`,'#UrbanNews #UrbanGangTour #Nairobi #KenyanMusic #Entertainment']
  .filter(Boolean).join('\n\n').slice(0,2100);
}
type Fetch=typeof fetch;
async function graph(fetcher:Fetch,path:string,body:Record<string,string>,token:string):Promise<string>{
 const response=await fetcher(GRAPH+'/'+path,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(20_000)});
 const data=await response.json().catch(()=>({})) as {id?:unknown;error?:{code?:unknown}};
 if(!response.ok||typeof data.id!=='string'||!/^\d{1,40}$/.test(data.id))throw Error('instagram_'+(typeof data.error?.code==='number'?'graph_'+data.error.code:'http_'+response.status));
 return data.id;
}
async function waitReady(fetcher:Fetch,id:string,token:string){
 for(let i=0;i<10;i++){
  const response=await fetcher(GRAPH+'/'+id+'?fields=status_code',{redirect:'manual',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10_000)});
  const data=await response.json().catch(()=>({})) as {status_code?:unknown};
  if(data.status_code==='FINISHED')return;
  if(data.status_code==='ERROR'||data.status_code==='EXPIRED')throw Error('instagram_container_failed');
  await new Promise(resolve=>setTimeout(resolve,3000));
 }
 throw Error('instagram_container_timeout');
}
/**
 * Posts the issue's slides as one carousel. Idempotent through the issue's
 * instagram state (claimInstagramPost); returns the stored outcome.
 */
export async function postIssueCarousel(issue:MagazineIssue,options:{force?:boolean;fetcher?:Fetch}={}):Promise<{status:string;code?:string}>{
 const creds=credentials();
 if(!creds){await saveInstagramState(issue.id,{status:'not_configured'}).catch(()=>{});return {status:'not_configured'}}
 if(issue.status!=='published'||issue.slides.length<2)return {status:'skipped',code:'issue_not_ready'};
 if(!await claimInstagramPost(issue.id,options.force===true))return {status:'skipped',code:'already_posted_or_in_flight'};
 const fetcher=options.fetcher??fetch;
 try{
  const children:string[]=[];
  for(const slide of issue.slides.slice(0,10)){
   children.push(await graph(fetcher,creds.user+'/media',{image_url:`${MAGAZINE_SITE}/api/magazine/${issue.id}/slides/${slide.n}`,is_carousel_item:'true'},creds.token));
  }
  for(const child of children)await waitReady(fetcher,child,creds.token);
  const carousel=await graph(fetcher,creds.user+'/media',{media_type:'CAROUSEL',children:children.join(','),caption:carouselCaption(issue)},creds.token);
  await waitReady(fetcher,carousel,creds.token);
  const mediaId=await graph(fetcher,creds.user+'/media_publish',{creation_id:carousel},creds.token);
  await saveInstagramState(issue.id,{status:'posted',mediaId,at:new Date().toISOString()});
  return {status:'posted'};
 }catch(error){
  const code=error instanceof Error&&/^instagram_[a-z0-9_]{1,40}$/.test(error.message)?error.message:'instagram_unavailable';
  console.warn('[magazine] instagram carousel failed',code);
  await saveInstagramState(issue.id,{status:'failed',code,at:new Date().toISOString()}).catch(()=>{});
  return {status:'failed',code};
 }
}
