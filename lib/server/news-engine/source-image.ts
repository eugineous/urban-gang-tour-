import type {NewsEvidence,NewsSourceImage} from '@/lib/shared/urban-news';
import {validSourceImage} from '@/lib/shared/urban-news';

/**
 * Owner decision, 3 December 2026: a story without a photo of our own shows the
 * photo from one of the reports it cites, unaltered, with a visible credit that
 * links to that report. The image is never copied, cropped, edited or stripped
 * of marks: readers load the publisher's own file, and the credit names them.
 *
 * Only the page's declared share image (og:image / twitter:image) is used. An
 * image that is plainly a logo, placeholder or icon, or is declared smaller
 * than 1,000px wide, is skipped and the next report is tried.
 */
const MAX_REPORTS=3;
const MAX_BYTES=400_000;
const MIN_WIDTH=1000;
const NOT_A_PHOTO=/(?:logo|placeholder|default[-_.]|favicon|sprite|icon[-_.]|avatar|blank|no[-_]?image|og[-_]default|site[-_]image|social[-_]share)|\.(?:svg|gif|ico)(?:[?#]|$)/i;

const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#0?38;/g,'&').replace(/&quot;/g,'"').replace(/&#x2F;/gi,'/').trim();
function meta(html:string,keys:string[]):string{
 for(const tag of html.matchAll(/<meta\b[^>]*>/gi)){
  const name=/(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag[0])?.[1]?.toLowerCase();
  if(!name||!keys.includes(name))continue;
  const content=/content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag[0]);
  const value=decode(content?.[1]??content?.[2]??'');
  if(value)return value;
 }
 return '';
}

/** The declared share image of one article page, or null. Pure: used by the tests. */
export function shareImageFromHtml(html:string,pageUrl:string):{url:string;width:number|null}|null{
 const head=html.slice(0,MAX_BYTES);
 const raw=meta(head,['og:image:secure_url','og:image','og:image:url','twitter:image','twitter:image:src']);
 if(!raw)return null;
 let url:URL;
 try{url=new URL(raw,pageUrl)}catch{return null}
 if(url.protocol!=='https:'||url.username||url.password||NOT_A_PHOTO.test(url.pathname+url.search))return null;
 const width=Number(meta(head,['og:image:width']));
 if(Number.isFinite(width)&&width>0&&width<MIN_WIDTH)return null;
 return {url:url.href,width:Number.isFinite(width)&&width>0?width:null};
}

async function readHead(url:string,fetcher:typeof fetch):Promise<string>{
 const response=await fetcher(url,{redirect:'follow',signal:AbortSignal.timeout(6000),headers:{Accept:'text/html',  'User-Agent':'Mozilla/5.0 (compatible; UrbanNewsBot/1.0; +https://urbangangtour.co.ke/editorial-policy)'}});
 if(!response.ok||!/text\/html/i.test(response.headers.get('content-type')||'')||!response.body){await response.body?.cancel().catch(()=>{});return ''}
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let html='';
 try{
  while(html.length<MAX_BYTES){
   const {value,done}=await reader.read();
   if(done)break;
   html+=decoder.decode(value,{stream:true});
   // The share tags live in <head>; stop as soon as it closes.
   if(/<\/head>/i.test(html))break;
  }
 }finally{await reader.cancel().catch(()=>{})}
 return html;
}

/**
 * The first usable share image among the story's cited reports (primary
 * sources first), with the credit. Returns null when no report offers one; the
 * story then keeps its Urban News card. Never throws.
 */
export async function findSourceImage(evidence:readonly NewsEvidence[],fetcher:typeof fetch=fetch):Promise<NewsSourceImage|null>{
 const reports=[...evidence].filter(item=>/^https:\/\//.test(item.url)&&item.publisher).sort((a,b)=>Number(b.role==='primary')-Number(a.role==='primary')).slice(0,MAX_REPORTS);
 for(const report of reports){
  try{
   const found=shareImageFromHtml(await readHead(report.url,fetcher),report.url);
   if(!found)continue;
   const image={url:found.url,credit:report.publisher.slice(0,80),sourceUrl:report.url};
   if(validSourceImage(image))return image;
  }catch{/* try the next report */}
 }
 return null;
}
