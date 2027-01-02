import {createHash,randomUUID} from 'node:crypto';
import {mac} from '../control-approval.mjs';
import {delegatedCloudKey} from './delegated-cloud.mjs';
import {deliverFrozenOutreach,outreachDomainKey} from './outreach.mjs';
export const standingVersion='verified-first-party-v1';
export const standingFrom='admin@urbangangtour.co.ke';
const day=()=>new Date(Date.now()+10800000).toISOString().slice(0,10),FRESH=15*60000,MAX=192*1024;
const fail=()=>{throw Error('Standing outreach denied. Verify owner scope, public first-party evidence, recipient, prior activity and daily limits.');};
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const kinds=new Set(['company','international-school']);
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const digest=s=>createHash('sha256').update(s).digest('hex');
const role=/^(info|admin|administration|admissions?|contact|enquiries|inquiries|partnerships?|corporate[.-]?affairs|communications?|marketing|foundation|reception|office|sponsorship|business[.-]?development)$/i;
const forbiddenDomain=/(?:^|\.)(?:gmail\.com|yahoo\.com|outlook\.com|hotmail\.com|icloud\.com|aol\.com|proton\.me|example|invalid|localhost|local|internal|test|onion)$/i;
const domainShape=/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const allowedPath=/(?:^|\/|[-_])(?:contact|contacts|about|foundation|csr|community|partnerships?|program(?:me)?s?|school|learning|admissions?|impact|sustainability|social-investment|who-we-are|our-work|education|activities|corporate-responsibility)(?:\/|[-_]|$)/i;
const supported=m=>m?.provider==='zoho'&&m?.email===standingFrom&&m?.from===standingFrom&&m?.canRead===true;
export function standingSelection(boxes){const found=(boxes||[]).filter(supported);return found.length===1?found[0]:null;}
export function standingView(record,epoch,now=Date.now()){
 const p=record?.standingOutreach;
 return p&&record.epoch===epoch?{enabled:!record.revoked&&!p.revoked&&p.version===standingVersion&&record.expires>now&&p.expires>now,expires:p.expires,mailbox:p.mailbox,version:p.version,delegationId:record.id}:null;
}
function input(v){
 if(!exact(v,['mailbox_id','kind','organization','recipient','contact_url','qualification_url'])||typeof v.mailbox_id!=='string'||!v.mailbox_id||v.mailbox_id.length>100||!kinds.has(v.kind)||typeof v.organization!=='string'||v.organization!==v.organization.trim()||!/^\p{L}[\p{L}\p{N} .&'()/-]{2,119}$/u.test(v.organization)||!norm(v.organization)||typeof v.recipient!=='string'||v.recipient!==v.recipient.toLowerCase()||v.recipient.length>254)fail();
 const [local,domain,...extra]=v.recipient.split('@');if(extra.length||!role.test(local)||!domainShape.test(domain||'')||forbiddenDomain.test(domain))fail();
 const url=value=>{if(typeof value!=='string'||value.length>500)fail();let u;try{u=new URL(value)}catch{fail()}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||![domain,'www.'+domain].includes(u.hostname)||u.pathname!=='/'&&!allowedPath.test(u.pathname)||/(?:^|\/)(?:api|admin|account|login|logout|unsubscribe|delete|redirect|download|checkout|payment)(?:\/|$)/i.test(u.pathname)||/%(?:2f|5c|2e|00)/i.test(u.pathname))fail();return u.href;
 };
 return {...v,contact_url:url(v.contact_url),qualification_url:url(v.qualification_url)};
}
function publicV4(s){if(!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s))return false;const [a,b,c,d]=s.split('.').map(Number);if([a,b,c,d].some(x=>x>255))return false;return a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&(b===0||b===168))&&!(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113);}
function publicV6(s){if(!/^[23][0-9a-f]{3}:[0-9a-f:]+$/i.test(s)||/^2001:(?:0:|db8:|10:|20:)|^2002:|^3fff:/i.test(s)||s.includes('.'))return false;const parts=s.split('::');if(parts.length>2)return false;const groups=parts.flatMap(p=>p?p.split(':'):[]);return groups.every(p=>/^[0-9a-f]{1,4}$/i.test(p))&&(parts.length===2?groups.length<8:groups.length===8);}
async function readBounded(response,mime,max){if(!response.ok||response.status!==200||String(response.headers.get('content-type')||'').toLowerCase().split(';')[0].trim()!==mime)fail();const length=response.headers.get('content-length');if(length&&(!/^\d+$/.test(length)||Number(length)>max))fail();if(!response.body)fail();let size=0;const chunks=[],reader=response.body.getReader();try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>max){await reader.cancel();fail()}chunks.push(r.value)}}finally{reader.releaseLock()}return Buffer.concat(chunks).toString('utf8');}
async function dnsCheck(host,fetcher){
 let count=0;
 for(const [q,t] of [['A',1],['AAAA',28]]){const u=new URL('https://cloudflare-dns.com/dns-query');u.searchParams.set('name',host);u.searchParams.set('type',q);const r=await fetcher(u.href,{method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',headers:{Accept:'application/dns-json'},signal:AbortSignal.timeout(5000)});const d=JSON.parse(await readBounded(r,'application/dns-json',32768));if(d.Status!==0||d.TC===true||!Array.isArray(d.Answer??[]))fail();for(const a of d.Answer||[]){if(a.type===5){const cname=String(a.data||'').toLowerCase().replace(/\.$/,'');if(!domainShape.test(cname)||forbiddenDomain.test(cname))fail();continue;}if(a.type!==t||typeof a.data!=='string'||!(t===1?publicV4(a.data):publicV6(a.data)))fail();count++}}
 if(!count)fail();
}
const decode=s=>s.replace(/&#(?:64|x40);/gi,'@').replace(/&#(?:46|x2e);/gi,'.').replace(/&commat;/gi,'@').replace(/&period;/gi,'.').replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ');
function pageContent(raw){const noScript=raw.replace(/<!--[^]*?-->/g,' ').replace(/<(script|style|template|noscript)\b[^>]*>[^]*?<\/\1\s*>/gi,' ');const emails=new Set();for(const m of noScript.matchAll(/href\s*=\s*["']mailto:([^"'?\s<>]+)(?:\?[^"']*)?["']/gi))emails.add(decode(m[1]).toLowerCase());const visible=decode(noScript.replace(/<[^>]*>/g,' '));for(const m of visible.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi))emails.add(m[0].toLowerCase());return {emails,visible:norm(visible)};}
const focusList=[['creative arts','creative',/\bcreative arts\b/],['performing arts','creative',/\bperforming arts\b/],['artistic expression','creative',/\bartistic expression\b/],['music','creative',/\bmusic\b/],['drama','creative',/\bdrama\b/],['theatre','creative',/\btheatre\b/],['digital skills','digital',/\bdigital skills\b/],['media literacy','digital',/\bmedia literacy\b/],['filmmaking','digital',/\bfilmmaking\b/],['film making','digital',/\bfilm making\b/],['co curricular','creative',/\bco curricular\b/],['student talent','creative',/\bstudent talent\b/],['extracurricular','creative',/\bextracurricular\b/],['mentorship','education',/\bmentorship\b/],['youth development','education',/\byouth development\b/],['environmental education','environment',/\benvironmental education\b/],['sustainability','environment',/\bsustainability\b/],['tree planting','environment',/\btree planting\b/],['stem','digital',/\bstem\b/],['science and technology','digital',/\bscience and technology\b/],['scholarships','education',/\bscholarships\b/],['scholarship','education',/\bscholarship\b/],['student support','education',/\bstudent support\b/],['education','education',/\beducation\b/]];
const sectorPitch={creative:'student performance and creative skills development',digital:'a student creativity showcase with practical digital skills and mentorship',environment:'an environmental learning and student creativity activation',education:'student talent recognition and mentorship'};
export async function verifyStandingSource(raw,fetcher=globalThis.fetch){
 const v=input(raw),urls=[...new Set([v.contact_url,v.qualification_url])],pages=new Map();
 for(const host of new Set(urls.map(u=>new URL(u).hostname)))await dnsCheck(host,fetcher);
 for(const u of urls){const r=await fetcher(u,{method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',headers:{Accept:'text/html'},signal:AbortSignal.timeout(8000)});const html=await readBounded(r,'text/html',MAX);pages.set(u,{...pageContent(html),hash:digest(html)});}
 const contact=pages.get(v.contact_url),qual=pages.get(v.qualification_url),name=norm(v.organization),text=qual.visible;
 if(!contact.emails.has(v.recipient)||!(' '+text+' ').includes(' '+name+' '))fail();
 const isSchool=/\binternational school\b|\binternational curriculum\b|\binternational baccalaureate\b|\bbritish curriculum\b|\bcambridge curriculum\b|\bigcse\b/.test(text)&&/\bschool\b|\bstudents\b/.test(text);
 const isCompany=/\bfoundation\b|\bcorporate social investment\b|\bcorporate social responsibility\b|\bsponsorship\b|\bpartnerships?\b|\bcommunity investment\b/.test(text)&&/\byouth\b|\beducation\b|\bcreative\b|\bmentorship\b|\bstudents\b/.test(text);
 if(v.kind==='international-school'?!isSchool:!isCompany||isSchool)fail();
 const matched=focusList.find(([, ,re])=>re.test(text));if(!matched)fail();const [focus,sector]=matched;
 return {kind:v.kind,organization:v.organization,recipient:v.recipient,contact_url:v.contact_url,qualification_url:v.qualification_url,focus,sector,contactHash:contact.hash,qualificationHash:qual.hash,verifiedAt:Date.now()};
}
export function standingLetter(evidence){
 const name=evidence.organization,focus=evidence.focus;
 const school=evidence.kind==='international-school';
 const subject=school?'Exploring a student talent programme with '+name:'Exploring a youth creativity partnership with '+name;
 const opening=school?'Dear '+name+' Administration,':'Dear '+name+' Team,';
 const pitch=sectorPitch[evidence.sector];if(!pitch)fail();const relevance=school?'Your public information mentions '+focus+'. We would love to explore a school-approved cultural and talent programme that complements this focus through '+pitch+'.':'Your public information mentions '+focus+'. Urban Gang Tour would like to explore a school-approved collaboration around '+pitch+', with meaningful brand visibility.';
 const request=school?'Would your co-curricular or relevant programme team be available for a short introductory meeting to explore what might work for your students?':'Would your partnerships or community investment team be available for a short introductory meeting to learn your priorities and share a possible collaboration?';
 return {subject,body:[opening,'I am reaching out from Urban Gang Tour, a Kenyan youth experiences and events company.',relevance,request,'Kind regards,\nEugine Micah\nFounder & Executive Producer\nUrban Gang Merch t/a Urban Gang Tour\nhttps://urbangangtour.co.ke'].join('\n\n')};
}
const fingerprint=(key,item)=>mac(key,JSON.stringify([item.id,item.mailbox,item.from,item.to,item.subject,item.body,item.standing]));
async function authority(tx,h,mailbox){
 const {get,config,grant,hash,verifyCloud}=h;const auth=await get(tx,'oauth-access:'+hash),record=await get(tx,delegatedCloudKey),latest=await get(tx,'config'),watch=await get(tx,'watch'),p=record?.standingOutreach;
 if(!grant||auth?.cloudRelay!==true||auth.epoch!==config.hash||auth.expires<=Date.now()||!await verifyCloud(tx,auth)||latest?.hash!==config.hash||watch?.paused?.includes('Communications')||!p||record.id!==auth.delegationId||record.epoch!==config.hash||record.revoked||p.revoked||p.version!==standingVersion||p.expires<=Date.now()||p.mailbox!==mailbox||!latest.mailboxes?.some(m=>m.id===mailbox&&supported(m)))fail();
 const daily=await get(tx,'outreach:grant'),proposal=await get(tx,'outreach:proposal');if(daily?.day===day()||proposal?.status==='pending'&&proposal.day===day()&&proposal.expires>Date.now())fail();return {record,p};
}
async function liveMailbox(h,mailbox){const live=(await h.mailCatalogue()).find(m=>m.id===mailbox&&m.provider==='zoho'&&m.email===standingFrom&&m.addresses.includes(standingFrom));if(!live)fail();}
export async function standingPrepare(h,raw){
 const v=input(raw),{storage,get,put,key,audit}=h;const recipientKey='outreach:recipient:'+mac(key,v.recipient),orgKey='outreach:org:'+mac(key,norm(v.organization)),domainKey=outreachDomainKey(key,v.recipient);
 const preparedRecipient='outreach:standing-prepared-recipient:'+mac(key,v.recipient),preparedOrg='outreach:standing-prepared-org:'+mac(key,norm(v.organization));
 const existing=async tx=>{const a=await get(tx,preparedRecipient),b=await get(tx,preparedOrg);if(![a,b].some(p=>p?.expires>Date.now()))return null;if(a?.id!==b?.id||a?.expires<=Date.now()||b?.expires<=Date.now())fail();const item=await get(tx,'work:'+a.id),e=item?.standing?.evidence;if(!item||item.status!=='pending'||item.standingFingerprint!==fingerprint(key,item)||item.standing.delegationId!==h.grant?.delegationId||item.mailbox!==v.mailbox_id||e.kind!==v.kind||e.organization!==v.organization||e.recipient!==v.recipient||e.contact_url!==v.contact_url||e.qualification_url!==v.qualification_url)fail();return item;};
 const result=item=>({id:item.id,status:'pending',kind:item.standing.evidence.kind,organization:item.standing.evidence.organization,focus:item.standing.evidence.focus,verifiedAt:item.standing.evidence.verifiedAt,expires:item.created+FRESH});
 const old=await storage.transaction(async tx=>{await authority(tx,h,v.mailbox_id);if(await get(tx,recipientKey)||await get(tx,orgKey)||await get(tx,domainKey))fail();if((await get(tx,'outreach:count:'+day()+':'+v.kind)||0)>=5)fail();const prior=await existing(tx);if(prior)return prior;const k='outreach:standing-verify:'+day()+':'+v.kind,count=await get(tx,k)||0;if(count>=20)fail();await put(tx,k,count+1);return null;});if(old)return result(old);
 await liveMailbox(h,v.mailbox_id);
 const evidence=await verifyStandingSource(v,h.fetcher||globalThis.fetch),letter=standingLetter(evidence);
 const out=await storage.transaction(async tx=>{const {record}=await authority(tx,h,v.mailbox_id);if(await get(tx,recipientKey)||await get(tx,orgKey)||await get(tx,domainKey))fail();
  if((await get(tx,'outreach:count:'+day()+':'+v.kind)||0)>=5)fail();const prior=await existing(tx);if(prior)return {item:prior,reused:true};
  const created=Date.now(),id=created+'-'+randomUUID(),item={id,created,department:'Communications',type:'email',status:'pending',source:'Verified standing outreach',mailbox:v.mailbox_id,from:standingFrom,to:v.recipient,subject:letter.subject,body:letter.body,standing:{version:standingVersion,delegationId:record.id,evidence}};
  item.standingFingerprint=fingerprint(key,item);const countKey='count:'+new Date().toISOString().slice(0,10),count=await get(tx,countKey)||0;if(count>=50)fail();await put(tx,countKey,count+1);await put(tx,'work:'+id,item);const mark={id,expires:created+FRESH};await put(tx,preparedRecipient,mark);await put(tx,preparedOrg,mark);return {item,reused:false};
 });if(!out.reused)await audit('Standing outreach verified & queued',out.item.id);return result(out.item);
}
export async function standingSend(h,data){
 const {storage,get,put,key,audit}=h;if(!exact(data,['work_id','confirm'])||typeof data.work_id!=='string'||data.work_id.length>100||data.confirm!==true)fail();const id=data.work_id;
 const current=async tx=>{const item=await get(tx,'work:'+id);if(!item?.standing||item.standing.version!==standingVersion||item.standingFingerprint!==fingerprint(key,item)||item.standing.evidence.verifiedAt+FRESH<=Date.now()||item.from!==standingFrom||item.ref)fail();const state=await authority(tx,h,item.mailbox);if(state.record.id!==item.standing.delegationId)fail();return {item,...state}};
 const claim=await storage.transaction(async tx=>{const {item,record}=await current(tx);if(item.status!=='pending')fail();const e=item.standing.evidence,k='outreach:count:'+day()+':'+e.kind,count=await get(tx,k)||0,rk='outreach:recipient:'+mac(key,item.to),ok='outreach:org:'+mac(key,norm(e.organization)),dk=outreachDomainKey(key,item.to);if(count>=5||await get(tx,rk)||await get(tx,ok)||await get(tx,dk))fail();await put(tx,k,count+1);await put(tx,rk,{id,day:day()});await put(tx,ok,{id,day:day()});await put(tx,dk,{id,day:day()});await put(tx,'work:'+id,{...item,status:'outreach-reserved'});return {item,record}});
 const finish=async(status,jobId=null)=>{await storage.transaction(async tx=>{const work=await get(tx,'work:'+id);if(work?.status==='outreach-reserved')await put(tx,'work:'+id,{...work,status,...(jobId?{job:jobId}:{})});});await audit('Standing outreach '+status,id);return {id,status,jobId};};
 return deliverFrozenOutreach(h,{item:claim.item,sessionKey:claim.record.id+':standing',current:()=>current(storage),finish});
}
