import {boundedText} from './home-projection.mjs';
const origin='https://urbangangtour.co.ke';
const states=new Set(['announced','published','ongoing','sales_paused','sold_out','postponed','rescheduled','completed']);
const kinds=new Set(['ticketed','partner','school','past']);
const text=v=>typeof v==='string';
const nonempty=v=>text(v)&&v.trim().length>0;
const safeImage=v=>text(v)&&(!v||/^\/(?!\/)[^\\\s]*$/.test(v)||/^https:\/\//.test(v));
const date=v=>v===null||text(v)&&/^\d{4}-\d\d-\d\d$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const amount=v=>Number.isSafeInteger(v)&&v>=0;
function eventRow(row){
 if(!row||!nonempty(row.id)||!text(row.slug)||!(/^[a-z0-9-]{1,80}$/).test(row.slug)||!nonempty(row.name)||!states.has(row.status)||!kinds.has(row.kind)||
    !date(row.eventDate)||!safeImage(row.image)||!['eventTime','venue','city','dateLabel','description'].every(k=>text(row[k]))||
    typeof row.sellable!=='boolean'||typeof row.onlineCheckoutAvailable!=='boolean'||row.onlineCheckoutAvailable&&!row.sellable||
    !Array.isArray(row.tiers)||!row.tiers.every(t=>nonempty(t?.name)&&amount(t.price))||
    (row.sellable&&!row.tiers.some(t=>t.sellable===true)))throw Error('invalid_events');
 if(row.category!=null&&(!nonempty(row.category.id)||!nonempty(row.category.name)))throw Error('invalid_category');
 const result={id:row.id,slug:row.slug,name:row.name,kind:row.kind,status:row.status,eventDate:row.eventDate,dateLabel:row.dateLabel,eventTime:row.eventTime,venue:row.venue,city:row.city,image:row.image,description:row.description,
  accent:text(row.accent)?row.accent:'',logo:text(row.logo)?row.logo:'',testimonial:text(row.testimonial)?row.testimonial:'',priority:Number.isFinite(row.priority)?row.priority:0,
  tiers:row.tiers.map(t=>({name:t.name,price:t.price,sellable:t.sellable===true})),category:row.category?{id:row.category.id,name:row.category.name}:null,sellable:row.sellable,onlineCheckoutAvailable:row.onlineCheckoutAvailable};
 // The retained public API may still carry a legacy contracting-party field.
 // Never pass it into the isolated page's serialized projection.
 if(row.kind==='partner'&&row.partnerDetails){const p=row.partnerDetails;result.partnerDetails={organizer:p.organizer,role:p.role,admission:p.admission,ticketUrl:p.ticketUrl,institutions:p.institutions,posters:Array.isArray(p.posters)?p.posters.map(x=>({url:x?.url,caption:x?.caption})):[],newsSlug:p.newsSlug,posterCaption:p.posterCaption};}
 return result;
}
async function read(service,path,timeout){
 const url=origin+path,controller=new AbortController();let timer;
 async function load(){
   const r=await service.fetch(new Request(url,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',credentials:'omit',signal:controller.signal}));
   if(r.status!==200||r.redirected||(r.url&&r.url!==url)||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||['location','set-cookie','content-range'].some(k=>r.headers.has(k))){r.body?.cancel().catch(()=>{});throw Error('public_projection_unavailable')}
   return JSON.parse(await boundedText(r));
 }
 try{return await Promise.race([load(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'))},timeout)})])}finally{clearTimeout(timer)}
}
function publicCampaignRows(body,now){
 if(!body||!Array.isArray(body.campaigns)||!Number.isFinite(body.serverTime)||!Number.isFinite(body.validForMs)||body.validForMs<0||body.validForMs>15000||body.validForMs===0||body.serverTime+body.validForMs<=now)return [];
 return body.campaigns.filter(c=>c&&['id','headline','description','image','href','ctaLabel','status'].every(k=>text(c[k]))&&Array.isArray(c.targets)&&c.targets.every(text)&&typeof c.sponsored==='boolean')
  .map(c=>({id:c.id,headline:c.headline,description:c.description,image:c.image,href:c.href,ctaLabel:c.ctaLabel,status:c.status,targets:c.targets,startsAt:c.startsAt??null,endsAt:c.endsAt??null,priority:Number.isFinite(c.priority)?c.priority:0,sponsored:c.sponsored}));
}
export async function eventsProjection(service,timeout=6000){
 if(!service)throw Error('missing_live_catalogue');
 const [doc,campaignDoc]=await Promise.all([read(service,'/api/site-data/events',timeout),read(service,'/api/campaigns',Math.min(timeout,3000)).catch(()=>null)]);
 if(doc?.ok!==true||Object.keys(doc).some(k=>k!=='ok'&&k!=='events')||!Array.isArray(doc.events))throw Error('invalid_events');
 const events=doc.events.map(eventRow);
 if(new Set(events.map(e=>e.id)).size!==events.length||new Set(events.map(e=>e.slug)).size!==events.length)throw Error('duplicate_events');
 return {events,campaigns:publicCampaignRows(campaignDoc,Date.now())};
}
