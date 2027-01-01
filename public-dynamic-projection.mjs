import {strictContent,validateAboutSnapshot} from './about-projection.mjs';
import {boundedText} from './home-projection.mjs';
const hosts=new Set(['/author/eugine-micah','/author/lucy-ogunde']);
export const dynamicPaths=new Set([...hosts,'/magazine']);
const states=new Set(['announced','published','ongoing','sales_paused','sold_out','postponed','rescheduled','completed']);
const kinds=new Set(['ticketed','school','past','partner']);
const limit=256*1024,own=(o,k)=>Object.hasOwn(o,k);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const string=(v,max)=>{if(typeof v!=='string'||v.length>max||v.includes('\0'))throw Error('invalid_text');return v};
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k));
const safeDate=v=>v===null||typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const id=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v)&&Number(v.slice(0,4))>=2024&&Number(v.slice(0,4))<=2100;
const month=['January','February','March','April','May','June','July','August','September','October','November','December'];
const monthName=v=>month[Number(v.slice(5))-1]+' '+v.slice(0,4);
const size=v=>{if(new TextEncoder().encode(JSON.stringify(v)).length>limit)throw Error('projection_too_large');return v};
const hostFields=['id','slug','kind','name','status','eventDate','dateLabel','venue','city','description','priority','sellable','onlineCheckoutAvailable'];
function partner(v){
 if(v==null)return null;
 if(!plain(v))throw Error('invalid_partner');
 const p={organizer:string(v.organizer,300),role:string(v.role,1200),admission:string(v.admission,20),ticketUrl:string(v.ticketUrl,800),institutions:v.institutions,posters:v.posters,newsSlug:string(v.newsSlug,100),posterCaption:string(v.posterCaption??'',300)};
 if(!['external','free','invitation','unconfirmed'].includes(p.admission)||!Array.isArray(p.institutions)||p.institutions.length>12||!Array.isArray(p.posters)||p.posters.length>8)throw Error('invalid_partner');
 p.institutions=p.institutions.map(x=>string(x,200));p.posters=p.posters.map(x=>({url:string(x?.url,800),caption:string(x?.caption,300)}));
 // Legacy API fields such as contracting party never cross the renderer boundary.
 return p;
}
function event(v){
 if(!plain(v)||!states.has(v.status)||!kinds.has(v.kind)||!safeDate(v.eventDate)||!Number.isFinite(v.priority)||typeof v.sellable!=='boolean'||typeof v.onlineCheckoutAvailable!=='boolean'||v.onlineCheckoutAvailable&&!v.sellable)throw Error('invalid_event');
 const row={id:string(v.id,300),slug:string(v.slug,80),kind:v.kind,name:string(v.name,500),status:v.status,eventDate:v.eventDate,dateLabel:string(v.dateLabel,500),venue:string(v.venue,1000),city:string(v.city,500),description:string(v.description,20000),priority:v.priority,sellable:v.sellable,onlineCheckoutAvailable:v.onlineCheckoutAvailable};
 if(!row.id.trim()||!row.name.trim()||!/^[a-z0-9-]{1,80}$/.test(row.slug))throw Error('invalid_event_key');
 if(v.kind==='partner')row.partnerDetails=partner(v.partnerDetails);
 return row;
}
function events(v){
 if(!Array.isArray(v)||v.length>500)throw Error('invalid_event_list');
 const out=v.map(event);if(new Set(out.map(e=>e.id)).size!==out.length||new Set(out.map(e=>e.slug)).size!==out.length)throw Error('duplicate_event');
 return out;
}
async function publicEvents(service){
 if(!service)throw Error('source_unavailable');
 const url='https://urbangangtour.co.ke/api/site-data/events';
 const r=await service.fetch(new Request(url,{headers:{accept:'application/json'},redirect:'manual',credentials:'omit'}));
 if(r.status!==200||r.redirected||(r.url&&r.url!==url)||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||['location','set-cookie','clear-site-data','content-range'].some(k=>r.headers.has(k)))throw Error('source_unavailable');
 const d=JSON.parse(await boundedText(r));if(!exact(d,['ok','events'])||d.ok!==true)throw Error('invalid_events');return events(d.events);
}
// Only list-card public issue fields. No sections text, storage keys, PDF,
// order records, buyers, drafts, credentials or unpublished rows selected.
export const MAGAZINE_SQL=`SELECT id,title,price_kes,cover->>'headline' AS headline,cover->'image'->>'src' AS image_src,
 EXISTS (SELECT 1 FROM jsonb_array_elements(slides) s WHERE jsonb_typeof(s->'n')='number' AND s->>'n' ~ '^-?[0-9]+$' AND jsonb_typeof(s->'key')='string') AS has_slide,
 4+CASE WHEN jsonb_typeof(sections->'coverStory')='object' THEN 1 ELSE 0 END
  +(SELECT count(*)::int FROM jsonb_array_elements(COALESCE(sections->'features'->'editions','[]'::jsonb)) e WHERE jsonb_array_length(e->'stories')>0)
  +CASE WHEN COALESCE(jsonb_array_length(sections->'charts'->'rows'),0)>0 OR COALESCE(jsonb_array_length(sections->'charts'->'stories'),0)>0 THEN 1 ELSE 0 END
  +CASE WHEN COALESCE(jsonb_array_length(sections->'events'->'recap'),0)>0 OR COALESCE(jsonb_array_length(sections->'events'->'upcoming'),0)>0 THEN 1 ELSE 0 END AS page_count
 FROM magazine_issues WHERE status='published' AND pdf_key IS NOT NULL ORDER BY id DESC LIMIT 60`;
function image(v){if(v===null)return null;const s=string(v,1000);if(!s)return null;if(!/^\/(?:assets|media-library|media|news\/photos|uploads)\/[A-Za-z0-9_./%~-]+$/.test(s)||s.includes('..')||/%(?:2f|5c|2e|25)/i.test(s))throw Error('invalid_public_image');return s}
function list(v){
 if(!Array.isArray(v)||v.length>60)throw Error('invalid_issue_list');
 const out=v.map(r=>{
  if(!exact(r,['id','title','price_kes','headline','image_src','has_slide','page_count'])||!id(r.id)||!Number.isSafeInteger(r.price_kes)||r.price_kes<1||!Number.isSafeInteger(r.page_count)||r.page_count<4||r.page_count>120||typeof r.has_slide!=='boolean')throw Error('invalid_issue');
  return {id:r.id,title:string(r.title,500),monthLabel:monthName(r.id),priceKes:r.price_kes,pageCount:r.page_count,cover:{headline:r.headline===null?'':string(r.headline,1000),image:image(r.image_src),slide:r.has_slide?'/api/magazine/'+r.id+'/slides/1':null}};
 });
 if(out.some((r,i)=>i>0&&out[i-1].id<=r.id))throw Error('duplicate_or_unsorted_issue');return out;
}
function validateIssues(v){
 if(!Array.isArray(v)||v.length>60)throw Error('invalid_issue_list');
 const raw=v.map(r=>{
  if(!exact(r,['id','title','monthLabel','priceKes','pageCount','cover'])||!id(r.id)||r.monthLabel!==monthName(r.id)||!exact(r.cover,['headline','image','slide'])||(r.cover.slide!==null&&r.cover.slide!=='/api/magazine/'+r.id+'/slides/1'))throw Error('invalid_issue');
  return {id:r.id,title:r.title,price_kes:r.priceKes,headline:r.cover.headline,image_src:r.cover.image,has_slide:r.cover.slide!==null,page_count:r.pageCount};
 });return list(raw);
}
export async function readDynamicProjection(path,query,service){
 if(!dynamicPaths.has(path))throw Error('invalid_path');
 if(path==='/magazine')return size({path,issues:list(await query(MAGAZINE_SQL,[]))});
 const [rows,eventList]=await Promise.all([query('SELECT (SELECT published FROM website_pages WHERE path=$1) AS published, (SELECT value FROM settings WHERE key=$2) AS seo',[path,'seo:'+path]),publicEvents(service)]);
 if(!Array.isArray(rows)||rows.length!==1||!own(rows[0],'published')||!own(rows[0],'seo'))throw Error('source_unavailable');
 const p=rows[0],seo={};for(const [k,max] of [['title',200],['description',2000]])if(typeof p.seo?.[k]==='string'&&p.seo[k].trim())seo[k]=string(p.seo[k],max).trim();
 return size({path,...validateAboutSnapshot({published:p.published===null?null:strictContent(p.published),seo}),events:eventList});
}
export function validateDynamicProjection(v,path){
 if(!plain(v)||v.path!==path||!dynamicPaths.has(path))throw Error('invalid_projection');
 if(path==='/magazine'){if(!exact(v,['path','issues']))throw Error('invalid_projection');return size({path,issues:validateIssues(v.issues)})}
 if(!exact(v,['path','published','seo','events']))throw Error('invalid_projection');
 return size({path,...validateAboutSnapshot({published:v.published,seo:v.seo}),events:events(v.events)});
}
