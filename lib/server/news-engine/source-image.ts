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

const TAGS=/<[^>]+>/g;
const ENTITIES:Record<string,string>={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—',hellip:'…'};
const plain=(html:string)=>html.replace(TAGS,' ').replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi,(m,code:string)=>code[0]==='#'?String.fromCodePoint(code[1]==='x'||code[1]==='X'?parseInt(code.slice(2),16):Number(code.slice(1))):ENTITIES[code.toLowerCase()]??m).replace(/\s+/g,' ').trim();

/**
 * The facts a report states, for the writer: its own summary (og:description)
 * and its opening paragraphs, as plain text, at most `max` characters. Script,
 * style, navigation and very short lines are skipped. Pure: used by the tests.
 */
export function articleFactsFromHtml(html:string,max=1500):string{
 const page=html.slice(0,MAX_BYTES*2).replace(/<(script|style|noscript|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi,' ');
 const summary=plain(meta(page,['og:description','description','twitter:description']));
 const paragraphs:string[]=[];
 for(const match of page.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)){
  const text=plain(match[1]);
  if(text.length<60||/^(?:read also|related|advertisement|subscribe|follow us|share this|click here)/i.test(text))continue;
  if(summary&&summary.startsWith(text.slice(0,50)))continue;
  paragraphs.push(text);
  if(paragraphs.join(' ').length>=max)break;
 }
 return [summary,...paragraphs].filter(Boolean).join(' ').slice(0,max).trim();
}

async function readPage(url:string,fetcher:typeof fetch):Promise<string>{
 const response=await fetcher(url,{redirect:'follow',signal:AbortSignal.timeout(6000),headers:{Accept:'text/html','User-Agent':'Mozilla/5.0 (compatible; UrbanNewsBot/1.0; +https://urbangangtour.co.ke/editorial-policy)'}});
 if(!response.ok||!/text\/html/i.test(response.headers.get('content-type')||'')||!response.body){await response.body?.cancel().catch(()=>{});return ''}
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let html='';
 try{while(html.length<MAX_BYTES*2){const {value,done}=await reader.read();if(done)break;html+=decoder.decode(value,{stream:true})}}
 finally{await reader.cancel().catch(()=>{})}
 return html;
}

/**
 * Adds each report's own summary and opening paragraphs to its evidence
 * excerpt (first `limit` reports), so the writer works from the facts the
 * report states instead of its headline alone. The provider's overlap check
 * still refuses any draft that copies a report's wording. Never throws; a
 * report that cannot be read keeps its headline-only excerpt.
 */
export async function enrichEvidence(evidence:readonly NewsEvidence[],fetcher:typeof fetch=fetch,limit=3):Promise<NewsEvidence[]>{
 return Promise.all(evidence.map(async(item,index)=>{
  if(index>=limit||!/^https:\/\//.test(item.url))return item;
  try{
   const facts=articleFactsFromHtml(await readPage(item.url,fetcher));
   return facts.length>=80?{...item,excerpt:(item.excerpt+' What the report says: '+facts).slice(0,4000)}:item;
  }catch{return item}
 }));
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
