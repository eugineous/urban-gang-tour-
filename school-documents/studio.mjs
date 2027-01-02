// Editorial preview only. Existing authorized public assets, embedded for offline print/export.
import {studioLogo,studioFontCss} from './studio-public-assets.mjs';
// Browser-only document design studio. No persistence, signature, QR, issuance,
// event lookup, credentials, grants, or provider calls. All inputs are demo only.
const templates=[
 ['concept','Concept letter','Prepare a sample school proposal.','REQUEST FOR SCHOOL CULTURAL DAY','Dear School Administrator,\nUrban Gang Tour proposes an agreed programme of youth talent, mentorship and creative activities, subject to school approval.'],
 ['parent','Parent notice + consent','Draft a two-page school announcement and blank consent choice.','PARENT / GUARDIAN NOTICE','Dear Parent / Guardian,\nThe school proposes a talent and cultural day with selected creative activities. The event schedule and participation terms require school approval. Photography and recording, including any agreed public sharing, require separate informed media permission. Declining media permission does not exclude a student from the programme.'],
 ['quotation','Quotation','Present sample package terms.','QUOTATION','The proposed programme, production requirements and selected activities are subject to a confirmed written quotation. No offer is made by this sample.'],
 ['contract','Agreement','Preview scope and approval sections.','DRAFT SERVICE AGREEMENT','Proposed scope, date, responsibilities, payment terms and cancellation terms require written agreement by both parties. No contract is concluded by this preview.'],
 ['budget','Internal budget','Estimate programme expenditure privately.','INTERNAL EVENT BUDGET','Estimate production, travel, awards and staffing costs. All figures are illustrative, not an approved expense or financial record.'],
 ['programme','Programme','Preview the selected running order.','EVENT PROGRAMME','08:30–09:00 Nganya Showdown\n09:00–09:40 Talk show\n09:40–10:00 Tree planting\n10:00–14:40 Opening and selected talent finals\n14:40–15:05 Color Blast\n15:05–16:35 Guest performances\n16:35–17:00 Awards and close'],
 ['award','Certificate','Explore sample award and placement layouts.','CERTIFICATE OF PARTICIPATION','']
];
export const studioStyle=studioFontCss+`
#documents-studio{margin:0 0 18px;display:grid;gap:14px;min-width:0;scroll-margin-top:110px}
#documents-studio *{min-width:0}
.studio-shell{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
.studio-tabs{display:flex;gap:6px;padding:5px;background:#eae5e9;border:1px solid #ddd3da;border-radius:13px}
.studio-tabs button{min-height:44px;flex:1 1 0;min-width:44px;border:1px solid transparent;border-radius:9px;background:transparent;font:700 14px/1.2 Inter,Arial,sans-serif;color:#51464f;cursor:pointer}
.studio-tabs button[aria-selected="true"]{color:#9c0759;background:#fff;border-color:#dfc8d8;box-shadow:0 1px 3px #35182415}
.studio-tabs button:focus-visible,.studio-actions button:focus-visible{outline:3px solid #ad1264;outline-offset:3px}
.studio-panel{background:#fff;border:1px solid #e2dbe0;border-radius:21px;padding:clamp(14px,2vw,22px);min-width:0}
.studio-panel-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:15px}
.studio-panel-head h2{margin:0 0 3px}.studio-panel-head p{margin:0}
.studio-chip{border-radius:999px;border:1px solid #ead1df;background:#fff2f9;color:#821046;padding:5px 9px;font-size:12px;font-weight:800}
.studio-label{display:block;font-size:13px;font-weight:750;margin:0 0 6px}
.studio-select,.studio-field{width:100%;background:#fff;border:1px solid #d4c8d0;border-radius:10px;color:#151515;min-height:46px;font:16px/1.35 Inter,Arial,sans-serif;padding:10px 11px;outline:none}
.studio-select:focus,.studio-field:focus{border-color:#ad1264;box-shadow:0 0 0 3px #f4d5e7}
.studio-field[rows]{resize:vertical;min-height:110px;line-height:1.5}
.studio-fields{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:16px}
.studio-field-wrap{display:flex;flex-direction:column;min-width:0}
.studio-field-wrap[hidden]{display:none!important}.studio-field-wrap.wide{grid-column:1/-1}
.studio-tip{font-size:13px;color:#5d535a;line-height:1.45;margin-top:10px}
.studio-divider{border:none;border-top:1px solid #eee5e9;margin:16px 0}
.studio-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.studio-preview>.studio-actions{margin-top:14px}
.studio-actions button{font:inherit;font-size:14px;font-weight:750;cursor:pointer;min-height:44px;min-width:44px}
.studio-actions button[disabled]{background:#f5f4f4;color:#6a6167;border-color:#ded6db;cursor:not-allowed;opacity:1}
.studio-stage{background:#eeecee;border-radius:14px;padding:clamp(8px,2vw,22px);min-width:0}
.studio-paper{min-width:0;width:100%;min-height:420px;background:#fff;color:#242022;border:1px solid #ded9dc;box-shadow:0 3px 12px #2916210c;display:flex;flex-direction:column;overflow-wrap:anywhere;font-family:UGT Studio Poppins,Arial,sans-serif;font-size:13px}
.studio-paper-header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:clamp(14px,2.4vw,28px);margin:0;border-bottom:1px solid #bca66d}
.studio-paper-logo{display:block;width:clamp(72px,12vw,116px);height:auto;object-fit:contain;flex:none}
.studio-paper-brand{text-align:right;font-weight:600;font-size:12px;line-height:1.3;color:#282224}
.studio-paper-kicker{font-size:10px;letter-spacing:.03em;color:#6d6268}
.studio-watermark{font-size:10px;font-weight:600;letter-spacing:0;text-transform:uppercase;color:#9c0759;padding:8px 12px 0;text-align:center}
.studio-paper-body{padding:clamp(14px,2.4vw,30px);flex:1;display:flex;flex-direction:column;min-width:0}
.studio-paper h3{font-family:UGT Studio Serif,Georgia,serif;font-weight:400;font-size:clamp(21px,2.4vw,29px);letter-spacing:-.01em;line-height:1.15;margin:0 0 15px;overflow-wrap:anywhere;color:#242022}
.studio-paper p{font-size:clamp(12px,1.2vw,14px);line-height:1.6;white-space:pre-wrap;margin:0 0 16px;overflow-wrap:anywhere}
.studio-meta{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;font-size:11px;color:#4f474d;margin:0 0 18px;padding:11px;background:#f7f5f6;border-radius:5px;line-height:1.4}
.studio-meta div{display:flex;gap:6px;flex-wrap:wrap;align-items:baseline}.studio-meta dt{font-weight:600;color:#6d6268}.studio-meta dd{margin:0;font-weight:600;color:#242022}
.studio-paper-amount{font-size:13px;font-weight:700;color:#83104a;background:#faf3f7;padding:10px 12px;margin:10px 0;border-radius:5px}
.studio-paper-recipient{font-family:UGT Studio Serif,Georgia,serif;font-size:clamp(30px,4.2vw,52px);font-weight:400;line-height:1.04;margin:12px 0 12px;color:#242022;overflow-wrap:anywhere}
.studio-paper-placement{font-family:UGT Studio Poppins,Arial,sans-serif;font-size:clamp(14px,1.9vw,22px);font-weight:700;line-height:1.3;color:#8c124f;letter-spacing:.01em;margin:0 0 12px}
.studio-paper-signatures{display:flex;flex-wrap:wrap;gap:7px 16px;margin-top:auto;padding-top:16px;justify-content:space-between}
.studio-paper-signatures span{display:block;color:#655b63;font-size:10px;line-height:1.4}
.studio-paper-footer{color:#655b63;padding:10px 14px;display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:10px;line-height:1.4}
.studio-paper-footer strong{font-weight:600;color:#8c124f}
.studio-paper.award{min-height:0}
.studio-paper.award .studio-paper-header{justify-content:center;text-align:center;padding:20px 16px 14px}
.studio-paper.award .studio-paper-logo{width:clamp(78px,12vw,125px)}
.studio-paper.award .studio-paper-brand{display:none}
.studio-paper.award .studio-paper-body{text-align:center;padding:clamp(17px,4vw,42px);justify-content:center}
.studio-paper.award h3{font-size:clamp(22px,2.9vw,36px);margin:0 0 16px}
.studio-paper.award .studio-meta{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 15px;padding:0;background:none;margin:0 0 8px}
.studio-paper.award .studio-meta dt{display:none}
.studio-paper.award .studio-paper-signatures{margin-top:10px;justify-content:center}
.studio-paper.award .studio-paper-footer{justify-content:center}
.studio-paper [hidden]{display:none!important}
.studio-consent-sheet{margin-top:18px;background:#fff;padding:clamp(14px,2.4vw,30px);border-top:1px solid #d6ccd2}
.studio-consent-sheet h3{font-size:clamp(20px,2.3vw,28px)}
.studio-consent-sheet .studio-watermark{padding:0 0 10px;text-align:left}
.studio-consent-context{font-size:11px;background:#f7f5f6;border-radius:5px;padding:10px;font-weight:600;line-height:1.4;margin-bottom:12px}
.studio-choice{display:flex;gap:8px;align-items:flex-start;font-size:12px;line-height:1.5;margin:12px 0}
.studio-choice-mark{width:13px;height:13px;border:1px solid #494046;flex:none;margin-top:2px;background:white}
.studio-consent-fields{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;margin-top:14px}
.studio-consent-fields div{border:1px solid #e4dfe2;min-height:46px;padding:7px;font-size:10px;color:#6d6268}
.studio-status{font-size:13px;color:#5b5357;margin:10px 0 0;min-height:1.45em}
.studio-archive{margin-top:14px}
@media(min-width:740px){.studio-fields{grid-template-columns:repeat(2,minmax(0,1fr))}.studio-meta{grid-template-columns:repeat(2,minmax(0,1fr))}.studio-consent-fields{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(min-width:980px){.studio-paper.award{aspect-ratio:1.414}.studio-shell{grid-template-columns:minmax(290px,.84fr) minmax(0,1.25fr)}.studio-tabs,#studio-view-preview{display:none!important}}
@media(max-width:979px){#documents-studio[data-view="edit"] .studio-preview,#documents-studio[data-view="preview"] .studio-editor{display:none}.studio-panel-head{margin-bottom:12px}}
@media(max-width:480px){.studio-panel{padding:12px;border-radius:15px}.studio-stage{padding:6px;border-radius:10px}.studio-paper{min-height:0}.studio-paper-header{padding:12px}.studio-actions button{flex:1 1 auto}.studio-watermark{letter-spacing:0;font-size:10px}}
@media(max-width:240px){.studio-panel{padding:9px}.studio-panel-head{gap:5px}.studio-field,.studio-select{padding:7px 6px}.studio-paper-body{padding:8px}.studio-paper-header{padding:8px}.studio-archive{padding:9px}}
@media print{
 @page{size:A4 portrait;margin:12mm}
 @page award{size:A4 landscape;margin:12mm}
 html,body{background:white!important}body>*:not(main){display:none!important}
 main{max-width:none!important;width:100%!important;padding:0!important;margin:0!important}
 main>*:not(#documents-studio),#documents-studio .studio-editor,#documents-studio .studio-tabs,#documents-studio .studio-panel-head,#documents-studio .studio-actions,#documents-studio .studio-status{display:none!important}
 #documents-studio,.studio-shell,.studio-preview,.studio-stage{display:block!important;padding:0!important;margin:0!important;border:0!important;background:white!important;border-radius:0!important}
 .studio-paper{box-shadow:none!important;min-height:0!important;width:100%!important;border:0;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .studio-paper.parent{display:block!important;break-inside:auto}.studio-paper.parent .studio-consent-sheet{break-before:page;border:0;margin:0;padding:18pt}
 .studio-paper.award{page:award;aspect-ratio:auto;min-height:161mm!important}
 .studio-paper-logo{width:32mm}.studio-paper.award .studio-paper-logo{width:38mm}
 .studio-paper p{font-size:11pt}.studio-paper h3{font-size:23pt}.studio-paper.award h3{font-size:25pt}.studio-paper .studio-paper-recipient{font-size:35pt}
 .studio-watermark{font-size:9pt;letter-spacing:0}.studio-paper-placement{font-size:16pt}.studio-paper-body{padding:20pt}
 .studio-consent-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`;
function studioClient(){
 const t=document.querySelector('#documents-studio'),q=id=>document.getElementById(id);
 const config=JSON.parse(q('studio-config').textContent),kind=q('studio-template'),fields=q('studio-fields'),paper=q('studio-paper'),status=q('studio-status');
 const modes={
  participation:['Certificate of Participation','Participation','Recognises participation in'],
  achievement:['Certificate of Achievement','Achievement','Recognises achievement in'],
  excellence:['Certificate of Excellence','Excellence','Recognises excellence in'],
  winner:['Certificate of Achievement','Winner · 1st Place','Awarded for first place in'],
  first_runner_up:['Certificate of Achievement','First Runner-up · 2nd Place','Awarded for second place in'],
  second_runner_up:['Certificate of Achievement','Second Runner-up · 3rd Place','Awarded for third place in'],
  school_title:['Certificate of Achievement','School title','Recognises the school modelling title in'],
  most_innovative:['Certificate of Excellence','Most Innovative Student','Recognises innovation in'],
  custom:['Certificate of Recognition','Custom distinction','Recognises the stated distinction in'],
  appreciation:['Certificate of Appreciation','Appreciation','In appreciation of valuable contribution to']
 };
 const value=id=>q(id).value.trim(),set=(id,v)=>{q(id).textContent=v};
 function show(id,on){q(id).hidden=!on;}
 function activateView(view,scroll=false){
  t.dataset.view=view;
  for(const [id,k] of [['studio-edit-tab','edit'],['studio-preview-tab','preview']]){
   const tab=q(id);tab.setAttribute('aria-selected',String(k===view));tab.tabIndex=k===view?0:-1;
  }
  if(scroll){q(view==='edit'?'studio-edit-tab':'studio-preview-tab').focus({preventScroll:true});t.scrollIntoView({block:'start',behavior:'auto'});}
 }
 for(const [id,view] of [['studio-edit-tab','edit'],['studio-preview-tab','preview']]){
  q(id).addEventListener('click',()=>activateView(view));
  q(id).addEventListener('keydown',e=>{
   if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();activateView(e.key==='Home'?'edit':e.key==='End'?'preview':view==='edit'?'preview':'edit',true);}
  });
 }
 q('studio-view-preview').addEventListener('click',()=>activateView('preview',true));
 function render(){
  const k=kind.value,award=k==='award',money=['parent','quotation','contract','budget'].includes(k),school=value('studio-school')||'Sample School',event=value('studio-event')||'School Cultural Day',date=value('studio-date')||'Date to be set';
  paper.classList.toggle('award',award);paper.classList.toggle('parent',k==='parent');
  show('studio-consent-sheet',k==='parent');
  show('studio-award-fields',award);show('studio-recipient-wrap',award);show('studio-body-wrap',!award);show('studio-title-wrap',!award);show('studio-amount-wrap',money);
  const mode=q('studio-award-mode').value,appreciation=mode==='appreciation';
  show('studio-award-category-wrap',award&&!appreciation);show('studio-appreciation-role-wrap',award&&appreciation);
  show('studio-title-kind-wrap',award&&mode==='school_title');show('studio-custom-wrap',award&&mode==='custom');
  const heading=award?modes[mode][0]:(value('studio-title')||config.find(row=>row[0]===k)[3]);
  const placement=mode==='school_title'?value('studio-title-kind')+' '+school:mode==='custom'?(value('studio-custom')||'Custom distinction'):appreciation?value('studio-appreciation-role'):modes[mode][1];
  set('studio-paper-title',heading);
  show('studio-paper-placement',award);set('studio-paper-placement',placement);
  set('studio-paper-school',school);set('studio-paper-event',event);set('studio-paper-date',date);
  set('studio-consent-meta',school+' · '+event+' · '+date);
  show('studio-paper-recipient',award);set('studio-paper-recipient',value('studio-recipient')||(appreciation?'Sample Recipient':'Sample Student'));
  const category=value('studio-award-category');
  set('studio-paper-body-copy',award?(appreciation?modes[mode][2]+' '+event+' as '+value('studio-appreciation-role')+'.':modes[mode][2]+' '+category+' at '+event+'.'):value('studio-body'));
  const amount=value('studio-amount');
  show('studio-paper-amount',money&&amount!=='');set('studio-paper-amount','Illustrative amount: KES '+amount);
  set('studio-template-description',config.find(row=>row[0]===k)[2]);
  status.textContent='Unsaved local preview · No document issued.';
 }
 function reset(){
  const row=config.find(row=>row[0]===kind.value);
  q('studio-title').value=row[3];q('studio-school').value='Sample School';q('studio-event').value='School Cultural Day';q('studio-date').value='2027-03-12';q('studio-body').value=row[4];q('studio-amount').value='';q('studio-recipient').value='Sample Student';q('studio-award-mode').value='participation';q('studio-award-category').value='Dance';q('studio-title-kind').value='Miss';q('studio-custom').value='';q('studio-appreciation-role').value='Principal';
  render();
 }
 kind.addEventListener('change',reset);fields.addEventListener('input',render);fields.addEventListener('change',render);
 q('studio-reset').addEventListener('click',reset);
 q('studio-print').addEventListener('click',()=>window.print());
 q('studio-download').addEventListener('click',()=>{
  const copy=paper.cloneNode(true);
  copy.querySelectorAll('[hidden]').forEach(e=>e.remove());
  const css=q('studio-export-style').textContent;
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UGT demo document</title><meta name="robots" content="noindex,nofollow"><style>'+css+'</style></head><body><main><section id="documents-studio" data-view="preview"><div class="studio-shell"><section class="studio-panel studio-preview"><div class="studio-stage">'+copy.outerHTML+'</div></section></div></section></main></body></html>';
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download='ugt-demo-'+kind.value+'.html';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  status.textContent='Preview download requested · demo HTML, not an issued document.';
 });
 activateView('edit');reset();
}
export function studioMarkup(nonce){
 const choices=rows=>rows.map(row=>'<option value="'+row[0]+'">'+row[1]+'</option>').join('');
 const options='<optgroup label="School packs">'+choices(templates.slice(0,2))+'</optgroup><optgroup label="Agreements &amp; budgets">'+choices(templates.slice(2,5))+'</optgroup><optgroup label="Programmes">'+choices(templates.slice(5,6))+'</optgroup><optgroup label="Awards &amp; certificates">'+choices(templates.slice(6))+'</optgroup>';
 const categories=['Dance','Singing','Modelling','Comedy','Spoken word','Rap','Drama','Acrobatics','Public speaking','News reading','Painting','Drawing'];
 const categoryOptions=categories.map(v=>'<option>'+v+'</option>').join('');
 const modes=[['participation','Participation'],['achievement','Achievement'],['excellence','Excellence'],['winner','Winner / 1st place'],['first_runner_up','First runner-up / 2nd place'],['second_runner_up','Second runner-up / 3rd place'],['school_title','Mr / Miss school title'],['most_innovative','Most Innovative'],['custom','Custom distinction'],['appreciation','Appreciation (unranked)']];
 const modeOptions=modes.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('');
 const row=(name,id,control,wide=false,hidden=false)=>'<div class="studio-field-wrap'+(wide?' wide':'')+'" id="'+id+'-wrap"'+(hidden?' hidden':'')+'><label class="studio-label" for="'+id+'">'+name+'</label>'+control+'</div>';
 const input=(id,max,value='',type='text')=>'<input class="studio-field" id="'+id+'" type="'+type+'" maxlength="'+max+'" value="'+value+'" autocomplete="off">';
 return `<section id="documents-studio" aria-label="Documents Studio" data-view="edit">
  <div class="studio-tabs" role="tablist" aria-label="Studio view"><button id="studio-edit-tab" type="button" role="tab" aria-controls="studio-editor-panel" aria-selected="true" tabindex="0">Edit</button><button id="studio-preview-tab" type="button" role="tab" aria-controls="studio-preview-panel" aria-selected="false" tabindex="-1">Preview</button></div>
  <div class="studio-shell">
   <section id="studio-editor-panel" class="studio-panel studio-editor" role="tabpanel" aria-labelledby="studio-edit-heading">
    <div class="studio-panel-head"><div><h2 id="studio-edit-heading">1. Choose and edit a template</h2><p class="sub">Change the sample fields below.</p></div><span class="studio-chip">LOCAL DRAFT</span></div>
    <label class="studio-label" for="studio-template">Document type</label><select class="studio-select" id="studio-template">${options}</select>
    <p id="studio-template-description" class="studio-tip">Prepare a sample school proposal.</p>
    <div id="studio-fields" class="studio-fields">
     ${row('Document heading','studio-title',input('studio-title',120,'REQUEST FOR SCHOOL CULTURAL DAY'),true)}
     ${row('School (sample)','studio-school',input('studio-school',80,'Sample School'))}
     ${row('Event (sample)','studio-event',input('studio-event',100,'School Cultural Day'))}
     ${row('Event date','studio-date',input('studio-date',10,'2027-03-12','date'))}
     ${row('Amount (KES, illustrative)','studio-amount',input('studio-amount',16),false,true)}
     ${row('Award type','studio-award-fields','<select class="studio-select" id="studio-award-mode">'+modeOptions+'</select>',true,true).replace('id="studio-award-fields-wrap"','id="studio-award-fields"').replace('for="studio-award-fields"','for="studio-award-mode"')}
     ${row('Category','studio-award-category','<select class="studio-select" id="studio-award-category">'+categoryOptions+'</select>',false,true)}
     ${row('Recipient / institution (demo only)','studio-recipient',input('studio-recipient',100,'Sample Student'),true,true)}
     ${row('Appreciation role','studio-appreciation-role','<select class="studio-select" id="studio-appreciation-role"><option>Principal</option><option>Deputy principal</option><option>Coordinating teacher</option><option>Partner school</option></select>',true,true)}
     ${row('School title','studio-title-kind','<select class="studio-select" id="studio-title-kind"><option>Miss</option><option>Mr</option></select>',true,true)}
     ${row('Distinction label','studio-custom',input('studio-custom',100),true,true)}
     ${row('Editable copy','studio-body','<textarea class="studio-field" id="studio-body" rows="6" maxlength="3500">Dear School Administrator,</textarea>',true)}
    </div>
    <p class="studio-tip">Use synthetic details only. This editorial sample uses existing public brand assets. Approved masters, authentic signatures and verified QR codes have not been connected.</p>
    <hr class="studio-divider"><div class="studio-actions"><button class="action primary" type="button" id="studio-view-preview">View preview</button><button class="action" type="button" id="studio-reset">Reset sample</button><button class="action" type="button" disabled aria-describedby="studio-unavailable">Save draft</button></div>
    <p id="studio-unavailable" class="studio-tip">Persistence, approval, sending and issuance are unavailable. Switching template types or reloading clears these changes.</p>
   </section>
   <section id="studio-preview-panel" class="studio-panel studio-preview" role="tabpanel" aria-labelledby="studio-preview-heading">
    <div class="studio-panel-head"><div><h2 id="studio-preview-heading">2. Live preview</h2><p class="sub">Editorial sample · updates as you type</p></div><span class="studio-chip">NOT ISSUED</span></div>
    <div class="studio-stage"><article id="studio-paper" class="studio-paper">
     <header class="studio-paper-header"><img class="studio-paper-logo" src="${studioLogo}" width="420" height="250" alt="Urban Gang Tour"><div class="studio-paper-brand">School documents<div class="studio-paper-kicker">Urban Gang Tour · 2027</div></div></header>
     <div class="studio-watermark">DEMO / Not valid / Not issued</div>
     <div class="studio-paper-body">
      <h3 id="studio-paper-title">REQUEST FOR SCHOOL CULTURAL DAY</h3>
      <dl id="studio-paper-meta" class="studio-meta"><div><dt>School</dt><dd id="studio-paper-school">Sample School</dd></div><div><dt>Event</dt><dd id="studio-paper-event">School Cultural Day</dd></div><div><dt>Date</dt><dd id="studio-paper-date">2027-03-12</dd></div></dl>
      <div id="studio-paper-recipient" class="studio-paper-recipient" hidden>Sample Student</div>
      <div id="studio-paper-placement" class="studio-paper-placement" hidden></div>
      <p id="studio-paper-body-copy">Dear School Administrator,</p>
      <div id="studio-paper-amount" class="studio-paper-amount" hidden></div>
      <div class="studio-paper-signatures"><span>UGT approval pending (unsigned)</span><span>School / authorised signer pending (unsigned)</span></div>
     </div><div class="studio-paper-footer"><strong>PREVIEW ONLY</strong><span>No certificate ID or verification QR</span></div>
     <section id="studio-consent-sheet" class="studio-consent-sheet" hidden>
      <div class="studio-watermark">DEMO / Not valid / Not issued</div>
      <h3>Parent / Guardian Media Consent</h3>
      <div id="studio-consent-meta" class="studio-consent-context">Sample School · School Cultural Day · 2027-03-12</div>
      <p>Please review the school notice and the intended recording and publication uses before choosing. This draft does not collect consent. The school must provide the exact agreed channels, retention and withdrawal contact before asking a parent or guardian to decide.</p>
      <p><strong>No choice has been selected.</strong> Students who do not consent may still participate with a school-supervised camera-free option.</p>
      <div class="studio-choice"><span class="studio-choice-mark" aria-hidden="true"></span><span>I consent to identifiable photography and recording, and only the agreed publication uses described by the school.</span></div>
      <div class="studio-choice"><span class="studio-choice-mark" aria-hidden="true"></span><span>I do not consent to identifiable photography, recording or publication.</span></div>
      <div class="studio-consent-fields"><div>Parent / guardian name</div><div>Date</div><div>Parent / guardian signature (unsigned)</div><div>School contact / withdrawal process</div></div>
      <div class="studio-paper-footer"><strong>PREVIEW ONLY</strong><span>Consent not collected</span></div>
     </section>
    </article></div>
    <div class="studio-actions"><button id="studio-print" class="action primary" type="button">Print / Save PDF</button><button id="studio-download" class="action" type="button">Download preview (HTML)</button></div>
    <p id="studio-status" class="studio-status" role="status">Unsaved local preview · No document issued.</p>
   </section>
  </div>
  <noscript><p class="notice">Enable JavaScript for local template editing. No records are loaded.</p></noscript>
  </section>
  <script type="application/json" nonce="${nonce}" id="studio-config">${JSON.stringify(templates).replace(/</g,'\\u003c')}</script>
  <script type="application/json" nonce="${nonce}" id="studio-export-style">${studioStyle.replace(/</g,'\\u003c')} body{margin:16px} .studio-shell{display:block} .studio-paper{max-width:900px;margin:0 auto}</script>
  <script nonce="${nonce}">(${studioClient.toString()})();</script>`;
}
