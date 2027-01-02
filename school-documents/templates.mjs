// Manifest-driven, private DRAFT mapping only. No actual master/artwork/font
// is committed or loaded here. Geometry must arrive from a trusted private
// provider and is pinned by its exact raw SHA-256; no URL/path input.
import {createHash} from 'node:crypto';
import {SchoolDocumentError} from './repository-errors.mjs';
const fail=code=>{throw new SchoolDocumentError(code)};
const keys=['01-School-Letterhead','02-Parent-Letter','03-Parent-and-Media-Consent','04-Official-Programme','05-Quotation','06-Event-Services-Contract','07-Event-Budget','08-Participation','09-Achievement','10-Excellence','12-Judging-Scorecard'];
const keySet=new Set(keys),types=new Set(['text','paragraph','image','mark']);
const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const shaOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const allowedKinds={
 school_pack:new Set(['01-School-Letterhead','parent-pack']),
 agreement:new Set(['05-Quotation','06-Event-Services-Contract','07-Event-Budget']),
 programme:new Set(['04-Official-Programme']),
 award_certificate:new Set(['08-Participation','09-Achievement','10-Excellence','12-Judging-Scorecard']),
};
const parentNotice=new Set(['School','Date of letter','Letter and notice','Event date and time','Venue','What students should bring','Contribution, if applicable (KES)','Response instructions and contact']);
const parentConsent=new Set(['School','Event date','Venue, event hours and arrangements','Purpose, intended audience and publication channels','Organisation holding the recordings','Retention period','Contact for questions or withdrawal of permission']);
const protectedLabel=/(?:signature|signatory|date signed|signed by|\bseal\b|\bstamp\b|\bqr\b|barcode|verification|\bserial\b|certificate\s*(?:number|no\.?|code|id)\b|\bconsent mark\b)/i;
export const schoolTemplateKeys=Object.freeze([...keys]);
export function parsePrivateTemplateManifest(raw,expectedSha256){
 if(!shaOk(expectedSha256)||typeof raw!=='string'||Buffer.byteLength(raw)>500000)fail('template_manifest_invalid');
 const sha256=createHash('sha256').update(raw,'utf8').digest('hex');
 if(sha256!==expectedSha256)fail('template_manifest_mismatch');
 let source;try{source=JSON.parse(raw)}catch{fail('template_manifest_invalid')}
 if(!exact(source,keys))fail('template_manifest_invalid');
 let count=0;
 const templates=Object.create(null);
 for(const key of keys){
  const inputPages=source[key];
  if(!Array.isArray(inputPages)||inputPages.length!==(key==='06-Event-Services-Contract'?2:1))fail('template_manifest_invalid');
  templates[key]=inputPages.map((p,pageIndex)=>{
   if(!exact(p,['width','height','fields'])||!Number.isFinite(p.width)||!Number.isFinite(p.height)||p.width<180||p.height<180||p.width>1800||p.height>1800||!Array.isArray(p.fields)||!p.fields.length||p.fields.length>120)fail('template_manifest_invalid');
   const fields=p.fields.map((f,fieldIndex)=>{
    count++;
    if(!exact(f,['name','box','size','type'])||typeof f.name!=='string'||!f.name.trim()||f.name.length>180||/[<>\u0000-\u001f\u007f]/.test(f.name)||
       !types.has(f.type)||!Array.isArray(f.box)||f.box.length!==4||!f.box.every(Number.isFinite)||!Number.isFinite(f.size)||f.size<0||f.size>160||
       (['text','paragraph'].includes(f.type)&&f.size<4))fail('template_manifest_invalid');
    const [l,t,r,b]=f.box;if(l<0||t<0||r<=l||b<=t||r>p.width+0.001||b>p.height+0.001)fail('template_manifest_invalid');
    return {slotId:key+':'+pageIndex+':'+fieldIndex,name:f.name,type:f.type,box:[l,t,r,b],size:f.size,key,pageIndex,fieldIndex};
   });
   return {key,pageIndex,width:p.width,height:p.height,fields};
  });
 }
 if(count>900)fail('template_manifest_invalid');
 return {sha256,templates};
}
function pagesFor(manifest,key){
 if(key==='parent-pack')return [...manifest.templates['02-Parent-Letter'],...manifest.templates['03-Parent-and-Media-Consent']];
 return keySet.has(key)?manifest.templates[key]:null;
}
function mayPopulate(field){
 if(!['text','paragraph'].includes(field.type)||protectedLabel.test(field.name))return false;
 if(['08-Participation','09-Achievement','10-Excellence'].includes(field.key)&&/^reference$/i.test(field.name.trim()))return false;
 const label=field.name.trim();
 if(field.key==='02-Parent-Letter')return parentNotice.has(label);
 if(field.key==='03-Parent-and-Media-Consent')return parentConsent.has(label);
 return true;
}
function validText(value,type){
 if(typeof value!=='string'||!value||value.trim()!==value||value.length>(type==='paragraph'?2500:200)||/[<>]/.test(value))return false;
 // Standard-font synthetic proof supports Latin and ordinary plain text;
 // do not silently substitute missing Unicode glyphs. The private original
 // master/font renderer needs its own coverage/visual acceptance later.
 return type==='paragraph'?/^[\x20-\x7e\u00a0-\u00ff\n]+$/.test(value):/^[\x20-\x7e\u00a0-\u00ff]+$/.test(value);
}
export function validateTemplateDraft(kind,input,manifest,awardContext){
 if(!exact(input,['templateKey','manifestSha256','values'])||!Object.hasOwn(allowedKinds,kind)||!allowedKinds[kind].has(input.templateKey)||!Array.isArray(input.values)||input.values.length>240)fail('template_invalid');
 if(!manifest||input.manifestSha256!==manifest.sha256||!shaOk(input.manifestSha256))fail('template_manifest_mismatch');
 const pages=pagesFor(manifest,input.templateKey);
 if(!pages)fail('template_invalid');
 const fields=new Map(pages.flatMap(p=>p.fields).map(f=>[f.slotId,f]));
 const certClasses={'08-Participation':'participation','09-Achievement':'achievement','10-Excellence':'excellence'};
 const certClass=certClasses[input.templateKey];
 if(certClass){
  if(!awardContext||awardContext.certificateClass!==certClass||typeof awardContext.distinctionTitle!=='string'||typeof awardContext.placementLabel!=='string')fail('template_invalid');
  const hasPlacement=[...fields.values()].some(f=>/^placement(?: or distinction)?$/i.test(f.name.trim())&&mayPopulate(f));
  const ranked=['winner','first_runner_up','second_runner_up'].includes(awardContext.placement);
  // Original Achievement artwork hardcodes first place; do not map it
  // to other results unless a new manifest declares an independent placement
  // field. Final actual artwork still requires separate reviewed version.
  if(certClass==='achievement'&&awardContext.placement!=='winner'&&!hasPlacement||
     certClass==='excellence'&&ranked&&!hasPlacement)fail('template_award_artwork_incompatible');
 }
 const seen=new Set(),values=[];
 for(const v of input.values){
  if(!exact(v,['slotId','value'])||typeof v.slotId!=='string'||seen.has(v.slotId)||!fields.has(v.slotId))fail('template_invalid');
  const field=fields.get(v.slotId);if(!mayPopulate(field))fail('template_field_forbidden');
  if(!validText(v.value,field.type))fail('template_invalid');
  if(certClass){
   const label=field.name.trim().toLowerCase();
   if(/^placement(?: or distinction)?$/.test(label)&&v.value!==awardContext.placementLabel||
      (label==='title or distinction'||label==='activity or performance')&&v.value!==awardContext.distinctionTitle||
      label==='winning category'&&v.value.toLowerCase().replaceAll(' ','_')!==awardContext.category)fail('template_award_label_mismatch');
  }
  seen.add(v.slotId);values.push({slotId:v.slotId,value:v.value});
 }
 // Canonical order by manifest slot order, not browser order or field label.
 const positions=new Map([...fields.keys()].map((k,i)=>[k,i]));
 values.sort((a,b)=>positions.get(a.slotId)-positions.get(b.slotId));
 if(Buffer.byteLength(JSON.stringify(values))>20000)fail('template_invalid');
 return {templateKey:input.templateKey,manifestSha256:manifest.sha256,values};
}
export async function loadPrivateTemplateManifest(resolveManifest,sha256){
 if(!shaOk(sha256))fail('template_invalid');
 if(typeof resolveManifest!=='function')fail('template_manifest_unavailable');
 let value;try{value=await resolveManifest(sha256)}catch{fail('template_manifest_unavailable')}
 if(!value||typeof value.json!=='string'||value.sha256!==sha256)fail('template_manifest_unavailable');
 return parsePrivateTemplateManifest(value.json,sha256);
}
function fit(doc,field,value){
 const [l,t,r,b]=field.box,w=r-l,h=b-t,pad=2;
 if(w<=pad*2||h<=pad*2)fail('template_field_overflow');
 const min=Math.max(5,Math.ceil(field.size*.60*4)/4);
 for(let size=Math.floor(field.size*4)/4;size>=min;size-=.25){
  doc.setFontSize(size);
  const lines=field.type==='paragraph'?value.split('\n').flatMap(line=>line?doc.splitTextToSize(line,w-2*pad):['']):[value];
  const maxWidth=Math.max(0,...lines.map(l=>doc.getTextWidth(l))),lineHeight=size*1.18,height=lines.length*lineHeight;
  if(maxWidth<=w-2*pad+.001&&height<=h-2*pad+.001)return {lines,size,lineHeight,width:maxWidth,height};
 }
 fail('template_field_overflow');
}
// Synthetic geometry/text proof, not the real artwork renderer. Uses current
// dependency and built-in Latin font; no signature, stamp, QR or images.
export async function renderSyntheticTemplatePreview(kind,input,manifest,awardContext){
 const draft=validateTemplateDraft(kind,input,manifest,awardContext),pages=pagesFor(manifest,draft.templateKey);
 const {jsPDF}=await import('jspdf');
 const values=new Map(draft.values.map(v=>[v.slotId,v.value]));
 const direction=p=>p.width>p.height?'landscape':'portrait';
 const first=pages[0],doc=new jsPDF({unit:'pt',format:[first.width,first.height],orientation:direction(first),compress:true});
 doc.setProperties({title:'UGT private synthetic template draft',subject:'DRAFT PREVIEW — NOT ISSUED',creator:'Urban Gang Tour synthetic preview'});
 const placements=[];
 for(let i=0;i<pages.length;i++){
  const p=pages[i];if(i)doc.addPage([p.width,p.height],direction(p));
  if(Math.abs(doc.internal.pageSize.getWidth()-p.width)>.01||Math.abs(doc.internal.pageSize.getHeight()-p.height)>.01)fail('template_manifest_invalid');
  doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(140,0,73);doc.text('DRAFT PREVIEW - NOT ISSUED',12,12);
  doc.setFont('helvetica','normal');doc.setTextColor(20,20,20);
  const occupied=[];
  for(const field of p.fields){
   if(!values.has(field.slotId))continue;
   const [l,t,r,b]=field.box;
   if(occupied.some(q=>Math.min(r,q[2])-Math.max(l,q[0])>0&&Math.min(b,q[3])-Math.max(t,q[1])>0))fail('template_field_overlap');
   const proof=fit(doc,field,values.get(field.slotId));occupied.push(field.box);
   doc.setFontSize(proof.size);
   proof.lines.forEach((line,j)=>{if(line)doc.text(line,l+2,t+2+proof.size+j*proof.lineHeight)});
   placements.push({slotId:field.slotId,page:i,box:field.box,size:proof.size,width:proof.width,height:proof.height});
  }
 }
 return {bytes:new Uint8Array(doc.output('arraybuffer')),pageCount:doc.getNumberOfPages(),placements};
}
