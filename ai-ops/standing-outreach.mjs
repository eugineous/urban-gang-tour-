import {createHash,randomUUID} from 'node:crypto';
import {mac} from '../control-approval.mjs';
import {delegatedCloudKey} from './delegated-cloud.mjs';
import {deliverFrozenOutreach,outreachDomainKey} from './outreach.mjs';
export const standingVersion='verified-first-party-v1';
export const operatorAttestedVersion='operator-attested-public-v1';
const policies=new Set([standingVersion,operatorAttestedVersion]);
export const standingFrom='admin@urbangangtour.co.ke';
const day=()=>new Date(Date.now()+10800000).toISOString().slice(0,10),FRESH=15*60000,MAX=64*1024,REGISTRY_TTL=7*86400000;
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
 return p&&record.epoch===epoch?{enabled:!record.revoked&&!p.revoked&&policies.has(p.version)&&record.expires>now&&p.expires>now,expires:p.expires,mailbox:p.mailbox,version:p.version,delegationId:record.id}:null;
}
function input(v){
 if(!exact(v,['mailbox_id','kind','organization','recipient','contact_url','qualification_url'])||typeof v.mailbox_id!=='string'||!v.mailbox_id||v.mailbox_id.length>100||!kinds.has(v.kind)||typeof v.organization!=='string'||v.organization!==v.organization.trim()||!/^\p{L}[\p{L}\p{N} .&'()/-]{2,119}$/u.test(v.organization)||!norm(v.organization)||typeof v.recipient!=='string'||v.recipient!==v.recipient.toLowerCase()||v.recipient.length>254)fail();
 const [local,domain,...extra]=v.recipient.split('@');if(extra.length||!role.test(local)||!domainShape.test(domain||'')||forbiddenDomain.test(domain))fail();
 const url=value=>{if(typeof value!=='string'||value.length>500)fail();let u;try{u=new URL(value)}catch{fail()}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||![domain,'www.'+domain].includes(u.hostname)||u.pathname!=='/'&&!allowedPath.test(u.pathname)||/(?:^|\/)(?:api|admin|account|login|logout|unsubscribe|delete|redirect|download|checkout|payment)(?:\/|$)/i.test(u.pathname)||/%(?:2f|5c|2e|00)/i.test(u.pathname))fail();return u.href;
 };
 return {...v,contact_url:url(v.contact_url),qualification_url:url(v.qualification_url)};
}
const focusList=[['creative arts','creative',/\bcreative arts\b/],['performing arts','creative',/\bperforming arts\b/],['artistic expression','creative',/\bartistic expression\b/],['music','creative',/\bmusic\b/],['drama','creative',/\bdrama\b/],['theatre','creative',/\btheatre\b/],['digital skills','digital',/\bdigital skills\b/],['media literacy','digital',/\bmedia literacy\b/],['filmmaking','digital',/\bfilmmaking\b/],['film making','digital',/\bfilm making\b/],['co curricular','creative',/\bco curricular\b/],['student talent','creative',/\bstudent talent\b/],['extracurricular','creative',/\bextracurricular\b/],['mentorship','education',/\bmentorship\b/],['youth development','education',/\byouth development\b/],['environmental education','environment',/\benvironmental education\b/],['sustainability','environment',/\bsustainability\b/],['tree planting','environment',/\btree planting\b/],['stem','digital',/\bstem\b/],['science and technology','digital',/\bscience and technology\b/],['scholarships','education',/\bscholarships\b/],['scholarship','education',/\bscholarship\b/],['student support','education',/\bstudent support\b/],['education','education',/\beducation\b/]];
const sectorPitch={creative:'student performance and creative skills development',digital:'a student creativity showcase with practical digital skills and mentorship',environment:'an environmental learning and student creativity activation',education:'student talent recognition and mentorship'};
// Trusted deployment-provisioned registry, never written or supplied through MCP.
 // Attestations are independently visually verified by a trusted reviewer outside this Worker;
 // no arbitrary URL fetch or HTML parser is used, and URLs are provenance only.
 export async function verifyStandingSource(raw,registry){
 const v=input(raw);if(typeof registry!=='string'||registry.length>MAX||!registry)fail();let parsed;try{parsed=JSON.parse(registry)}catch{fail()}
 if(!exact(parsed,['version','entries'])||parsed.version!=='verified-visible-v1'||!Array.isArray(parsed.entries)||parsed.entries.length>100)fail();
 const matches=parsed.entries.filter(r=>r?.recipient===v.recipient||norm(r?.organization)===norm(v.organization));
 if(matches.length!==1)fail();const r=matches[0],now=Date.now();
 if(!exact(r,['kind','organization','recipient','contact_url','qualification_url','focus','contactHash','qualificationHash','verifiedAt','expires','visibleVerified'])||r.kind!==v.kind||r.organization!==v.organization||r.recipient!==v.recipient||r.contact_url!==v.contact_url||r.qualification_url!==v.qualification_url||r.visibleVerified!==true||!Number.isSafeInteger(r.verifiedAt)||!Number.isSafeInteger(r.expires)||r.verifiedAt>now||r.expires<=now||r.expires<=r.verifiedAt||r.expires-r.verifiedAt>REGISTRY_TTL||!/^([a-f0-9]{64})$/.test(r.contactHash)||!/^([a-f0-9]{64})$/.test(r.qualificationHash))fail();
 const focus=focusList.find(([f])=>f===r.focus);if(!focus)fail();
 return {kind:r.kind,organization:r.organization,recipient:r.recipient,contact_url:r.contact_url,qualification_url:r.qualification_url,focus:r.focus,sector:focus[1],contactHash:r.contactHash,qualificationHash:r.qualificationHash,sourceVerifiedAt:r.verifiedAt,sourceExpires:r.expires,registryHash:digest(JSON.stringify(r)),verifiedAt:now};
 }
export function verifyOperatorAttestedSource(raw,now=Date.now()){
 const keys=['mailbox_id','kind','organization','recipient','contact_url','qualification_url','contact_excerpt','qualification_excerpt','observed_at'];
 if(!exact(raw,keys))fail();const {contact_excerpt,qualification_excerpt,observed_at,...fields}=raw,v=input(fields);
 const validExcerpt=x=>typeof x==='string'&&x.length>=8&&x.length<=1200&&x===x.trim()&&!/[\u0000-\u001f\u007f<>]/.test(x);
 if(!validExcerpt(contact_excerpt)||!validExcerpt(qualification_excerpt)||typeof observed_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(observed_at))fail();const observedAt=Date.parse(observed_at);if(!Number.isFinite(observedAt)||new Date(observedAt).toISOString()!==(observed_at.includes('.')?observed_at:observed_at.replace('Z','.000Z'))||observedAt>now||observedAt<now-60*60000)fail();
 const emails=contact_excerpt.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi)||[];if(!emails.some(e=>e.toLowerCase()===v.recipient))fail();const text=norm(qualification_excerpt);if(!(' '+text+' ').includes(' '+norm(v.organization)+' '))fail();
 const isSchool=/\binternational school\b|\binternational curriculum\b|\binternational baccalaureate\b|\bbritish curriculum\b|\bcambridge curriculum\b|\bigcse\b/.test(text)&&/\bschool\b|\bstudents\b/.test(text);
 const isCompany=/\bfoundation\b|\bcorporate social investment\b|\bcorporate social responsibility\b|\bsponsorship\b|\bpartnerships?\b|\bcommunity investment\b/.test(text)&&/\byouth\b|\beducation\b|\bcreative\b|\bmentorship\b|\bstudents\b/.test(text);
 if(v.kind==='international-school'?!isSchool:!isCompany||isSchool)fail();const matched=focusList.find(([, ,re])=>re.test(text));if(!matched)fail();
 return {...v,contact_excerpt,qualification_excerpt,observed_at,focus:matched[0],sector:matched[1],contactHash:digest(contact_excerpt),qualificationHash:digest(qualification_excerpt),sourceMode:operatorAttestedVersion,registryHash:digest(JSON.stringify([v.mailbox_id,v.kind,v.organization,v.recipient,v.contact_url,v.qualification_url,contact_excerpt,qualification_excerpt,observed_at])),attestedAt:now};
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
async function authority(tx,h,mailbox,policy){
 const {get,config,grant,hash,verifyCloud}=h;const auth=await get(tx,'oauth-access:'+hash),record=await get(tx,delegatedCloudKey),latest=await get(tx,'config'),watch=await get(tx,'watch'),p=record?.standingOutreach;
 if(!grant||auth?.cloudRelay!==true||auth.epoch!==config.hash||auth.expires<=Date.now()||!await verifyCloud(tx,auth)||latest?.hash!==config.hash||watch?.paused?.includes('Communications')||!p||record.id!==auth.delegationId||record.epoch!==config.hash||record.revoked||p.revoked||p.version!==policy||!policies.has(policy)||p.expires<=Date.now()||p.mailbox!==mailbox||!latest.mailboxes?.some(m=>m.id===mailbox&&supported(m)))fail();
 const daily=await get(tx,'outreach:grant'),proposal=await get(tx,'outreach:proposal');if(daily?.day===day()||proposal?.status==='pending'&&proposal.day===day()&&proposal.expires>Date.now())fail();return {record,p};
}
async function liveMailbox(h,mailbox){const live=(await h.mailCatalogue()).find(m=>m.id===mailbox&&m.provider==='zoho'&&m.email===standingFrom&&m.addresses.includes(standingFrom));if(!live)fail();}
export async function standingPrepare(h,raw,policy=standingVersion){
 const isAttested=policy===operatorAttestedVersion,evidence=isAttested?verifyOperatorAttestedSource(raw):await verifyStandingSource(raw,h.env.UGT_STANDING_EVIDENCE_REGISTRY);const v=isAttested?input(Object.fromEntries(['mailbox_id','kind','organization','recipient','contact_url','qualification_url'].map(k=>[k,raw[k]]))):input(raw),{storage,get,put,key,audit}=h;const recipientKey='outreach:recipient:'+mac(key,v.recipient),orgKey='outreach:org:'+mac(key,norm(v.organization)),domainKey=outreachDomainKey(key,v.recipient);
 const preparedRecipient='outreach:standing-prepared-recipient:'+mac(key,v.recipient),preparedOrg='outreach:standing-prepared-org:'+mac(key,norm(v.organization));
 const existing=async tx=>{const a=await get(tx,preparedRecipient),b=await get(tx,preparedOrg);if(![a,b].some(p=>p?.expires>Date.now()))return null;if(a?.id!==b?.id||a?.expires<=Date.now()||b?.expires<=Date.now())fail();const item=await get(tx,'work:'+a.id),e=item?.standing?.evidence;if(!item||item.status!=='pending'||item.standingFingerprint!==fingerprint(key,item)||item.standing.version!==policy||item.standing.delegationId!==h.grant?.delegationId||item.mailbox!==v.mailbox_id||e.kind!==v.kind||e.organization!==v.organization||e.recipient!==v.recipient||e.contact_url!==v.contact_url||e.qualification_url!==v.qualification_url||e.registryHash!==evidence.registryHash)fail();return item;};
 const result=item=>({id:item.id,status:'pending',kind:item.standing.evidence.kind,organization:item.standing.evidence.organization,focus:item.standing.evidence.focus,sourceMode:policy,...(isAttested?{attestedAt:item.standing.evidence.attestedAt,observedAt:item.standing.evidence.observed_at}:{verifiedAt:item.standing.evidence.verifiedAt}),expires:item.created+FRESH});
 const old=await storage.transaction(async tx=>{await authority(tx,h,v.mailbox_id,policy);if(await get(tx,recipientKey)||await get(tx,orgKey)||await get(tx,domainKey))fail();if((await get(tx,'outreach:count:'+day()+':'+v.kind)||0)>=5)fail();const prior=await existing(tx);if(prior)return prior;const k='outreach:standing-verify:'+day()+':'+v.kind,count=await get(tx,k)||0;if(count>=20)fail();await put(tx,k,count+1);return null;});if(old)return result(old);
 await liveMailbox(h,v.mailbox_id);
 const letter=standingLetter(evidence);
 const out=await storage.transaction(async tx=>{const {record}=await authority(tx,h,v.mailbox_id,policy);if(await get(tx,recipientKey)||await get(tx,orgKey)||await get(tx,domainKey))fail();
  if((await get(tx,'outreach:count:'+day()+':'+v.kind)||0)>=5)fail();const prior=await existing(tx);if(prior)return {item:prior,reused:true};
  const created=Date.now(),id=created+'-'+randomUUID(),item={id,created,department:'Communications',type:'email',status:'pending',source:isAttested?'Operator-attested public outreach':'Verified registry standing outreach',mailbox:v.mailbox_id,from:standingFrom,to:v.recipient,subject:letter.subject,body:letter.body,standing:{version:policy,delegationId:record.id,evidence}};
  item.standingFingerprint=fingerprint(key,item);const countKey='count:'+new Date().toISOString().slice(0,10),count=await get(tx,countKey)||0;if(count>=50)fail();await put(tx,countKey,count+1);await put(tx,'work:'+id,item);const mark={id,expires:created+FRESH};await put(tx,preparedRecipient,mark);await put(tx,preparedOrg,mark);return {item,reused:false};
 });if(!out.reused)await audit(isAttested?'Operator-attested outreach queued':'Standing outreach verified & queued',out.item.id);return result(out.item);
}
export async function standingSend(h,data){
 const {storage,get,put,key,audit}=h;if(!exact(data,['work_id','confirm'])||typeof data.work_id!=='string'||data.work_id.length>100||data.confirm!==true)fail();const id=data.work_id;
 const current=async tx=>{const item=await get(tx,'work:'+id);if(!item?.standing||!policies.has(item.standing.version)||item.standingFingerprint!==fingerprint(key,item)||(item.standing.evidence.attestedAt??item.standing.evidence.verifiedAt)+FRESH<=Date.now()||item.from!==standingFrom||item.ref)fail();const e=item.standing.evidence,policy=item.standing.version,fields={mailbox_id:item.mailbox,kind:e.kind,organization:e.organization,recipient:e.recipient,contact_url:e.contact_url,qualification_url:e.qualification_url};const checked=policy===operatorAttestedVersion?verifyOperatorAttestedSource({...fields,contact_excerpt:e.contact_excerpt,qualification_excerpt:e.qualification_excerpt,observed_at:e.observed_at}):await verifyStandingSource(fields,h.env.UGT_STANDING_EVIDENCE_REGISTRY);if(checked.registryHash!==e.registryHash)fail();const state=await authority(tx,h,item.mailbox,policy);if(state.record.id!==item.standing.delegationId)fail();return {item,...state}};
 const claim=await storage.transaction(async tx=>{const {item,record}=await current(tx);if(item.status!=='pending')fail();const e=item.standing.evidence,k='outreach:count:'+day()+':'+e.kind,count=await get(tx,k)||0,rk='outreach:recipient:'+mac(key,item.to),ok='outreach:org:'+mac(key,norm(e.organization)),dk=outreachDomainKey(key,item.to);if(count>=5||await get(tx,rk)||await get(tx,ok)||await get(tx,dk))fail();await put(tx,k,count+1);await put(tx,rk,{id,day:day()});await put(tx,ok,{id,day:day()});await put(tx,dk,{id,day:day()});await put(tx,'work:'+id,{...item,status:'outreach-reserved'});return {item,record}});
 const finish=async(status,jobId=null)=>{await storage.transaction(async tx=>{const work=await get(tx,'work:'+id);if(work?.status==='outreach-reserved')await put(tx,'work:'+id,{...work,status,...(jobId?{job:jobId}:{})});});await audit((claim.item.standing.version===operatorAttestedVersion?'Operator-attested outreach ':'Standing outreach ')+status,id);return {id,status,jobId};};
 return deliverFrozenOutreach(h,{item:claim.item,sessionKey:claim.record.id+':standing',current:()=>current(storage),finish});
}
