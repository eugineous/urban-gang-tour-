// Browser-only document design studio. No persistence, signature, QR, issuance,
// event lookup, credentials, grants, or provider calls. All inputs are demo only.
const templates=[
 ['concept','Concept letter','Prepare a sample school proposal.','REQUEST FOR SCHOOL CULTURAL DAY','Dear School Administrator,\nUrban Gang Tour proposes an agreed programme of youth talent, mentorship and creative activities, subject to school approval.'],
 ['parent','Parent notice','Draft a parent / guardian announcement.','PARENT / GUARDIAN NOTICE','Dear Parent / Guardian,\nThe school proposes a talent and cultural day. Participation and media permissions remain subject to school approval and separate informed consent.'],
 ['quotation','Quotation','Present sample package terms.','QUOTATION','The proposed programme, production requirements and selected activities are subject to a confirmed written quotation. No offer is made by this sample.'],
 ['contract','Agreement','Preview scope and approval sections.','DRAFT SERVICE AGREEMENT','Proposed scope, date, responsibilities, payment terms and cancellation terms require written agreement by both parties. No contract is concluded by this preview.'],
 ['budget','Internal budget','Estimate programme expenditure privately.','INTERNAL EVENT BUDGET','Estimate production, travel, awards and staffing costs. All figures are illustrative, not an approved expense or financial record.'],
 ['programme','Programme','Preview the selected running order.','EVENT PROGRAMME','08:30–09:00 Nganya Showdown\n09:00–09:40 Talk show\n09:40–10:00 Tree planting\n10:00–14:40 Opening and selected talent finals\n14:40–15:05 Color Blast\n15:05–16:35 Guest performances\n16:35–17:00 Awards and close'],
 ['award','Certificate','Explore sample award and placement layouts.','CERTIFICATE OF PARTICIPATION','']
];
export const studioStyle=`
#documents-studio{margin:0 0 18px;display:grid;gap:16px;min-width:0}
#documents-studio *{min-width:0}
.studio-shell{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.studio-panel{background:#fff;border:1px solid #e2dbe0;border-radius:24px;padding:clamp(14px,2vw,22px);min-width:0}
.studio-panel-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:15px}
.studio-panel-head h2{margin:0 0 3px}.studio-panel-head p{margin:0}
.studio-chip{border-radius:999px;border:1px solid #ead1df;background:#fff2f9;color:#821046;padding:5px 9px;font-size:12px;font-weight:800}
.studio-label{display:block;font-size:13px;font-weight:750;margin:0 0 6px}
.studio-select,.studio-field{width:100%;background:#fff;border:1px solid #d4c8d0;border-radius:10px;color:#151515;min-height:46px;font:16px/1.35 Inter,Arial,sans-serif;padding:10px 11px;outline:none}
.studio-select:focus,.studio-field:focus{border-color:#ad1264;box-shadow:0 0 0 3px #f4d5e7}
.studio-field[rows]{resize:vertical;min-height:124px;line-height:1.5}
.studio-fields{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;margin-top:18px}
.studio-field-wrap{display:flex;flex-direction:column;min-width:0}
.studio-field-wrap[hidden]{display:none!important}.studio-field-wrap.wide{grid-column:1/-1}
.studio-tip{font-size:13px;color:#5d535a;line-height:1.45;margin-top:10px}
.studio-divider{border:none;border-top:1px solid #eee5e9;margin:17px 0}
.studio-preview>.studio-actions{margin-top:14px}\n.studio-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.studio-actions button{font:inherit;font-size:14px;font-weight:750;cursor:pointer;min-height:44px;min-width:44px}
.studio-actions button:focus-visible{outline:3px solid #ad1264;outline-offset:3px}
.studio-actions button[disabled]{background:#f5f4f4;color:#6a6167;border-color:#ded6db;cursor:not-allowed;opacity:1}
.studio-stage{background:#eee9ed;border:1px solid #ded5db;border-radius:18px;padding:clamp(10px,2vw,24px);min-width:0}
.studio-paper{position:relative;min-width:0;width:100%;min-height:440px;background:white;color:#151515;border:1px solid #e4dcdf;box-shadow:0 8px 20px #29162112;display:flex;flex-direction:column;overflow-wrap:anywhere;font-family:Inter,Arial,sans-serif}
.studio-paper-header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin:0;align-items:center;background:#c60073;color:#fff;padding:clamp(12px,2vw,24px);position:relative}
.studio-paper-brand{font-weight:900;letter-spacing:-.04em;font-size:clamp(16px,2vw,24px);line-height:1.15}
.studio-paper-kicker{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.studio-watermark{font-size:12px;font-weight:900;text-transform:uppercase;color:#9e1159;letter-spacing:.07em;padding:8px 12px;text-align:center;background:#fff2f8;border-bottom:1px dashed #d99ab9}
.studio-paper-body{padding:clamp(14px,2vw,30px);flex:1;display:flex;flex-direction:column;min-width:0}
.studio-paper h3{font-size:clamp(19px,2.3vw,30px);letter-spacing:-.035em;line-height:1.14;margin:0 0 12px;overflow-wrap:anywhere}
.studio-paper p{font-size:clamp(12px,1.2vw,14px);line-height:1.5;white-space:pre-wrap;margin:0 0 13px;overflow-wrap:anywhere}
.studio-meta{font-size:12px;color:#5b5357;border-bottom:1px solid #ddd1d9;padding-bottom:8px;margin-bottom:12px;line-height:1.45}
.studio-paper-amount{font-size:17px;font-weight:800;color:#8e0f51;border-top:1px solid #e8dce4;padding-top:10px;margin:10px 0}
.studio-paper-recipient{font-family:Georgia,serif;font-size:clamp(20px,3.4vw,40px);font-weight:700;line-height:1.12;margin:8px 0 14px;color:#151515;overflow-wrap:anywhere;word-break:normal}
.studio-paper-signatures{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;margin-top:auto;padding-top:18px}
.studio-paper-signatures span{border-top:1px solid #aaa;padding-top:6px;display:block;color:#6d6269;font-size:10px;line-height:1.4}
.studio-paper-footer{background:#181318;color:#fff;padding:10px 12px;display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:10px;line-height:1.5}
.studio-paper.award{border:6px solid #c60073;min-height:0}
.studio-paper.award .studio-paper-body{text-align:center;padding:clamp(14px,3vw,34px)}
.studio-paper.award .studio-paper-header{background:white;color:#151515;justify-content:center;text-align:center}
.studio-paper.award .studio-watermark{border-top:1px solid #e9d3df}
.studio-paper.award .studio-paper-signatures{margin-top:10px}
.studio-paper.award .studio-paper-signatures span{font-size:10px}
.studio-paper.award .studio-meta{margin:0 0 10px}
.studio-paper [hidden]{display:none!important}
.studio-status{font-size:13px;color:#5b5357;margin:10px 0 0;min-height:1.45em}
.studio-archive{margin-top:14px}
@media(min-width:740px){.studio-fields{grid-template-columns:repeat(2,minmax(0,1fr))}.studio-paper-signatures{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(min-width:980px){.studio-shell{grid-template-columns:minmax(290px,.84fr) minmax(0,1.25fr)}}
@media(max-width:480px){.studio-panel{padding:12px;border-radius:16px}.studio-stage{padding:7px;border-radius:12px}.studio-paper{min-height:0}.studio-paper-header{padding:12px}.studio-actions button{flex:1 1 auto}.studio-paper.award{border-width:4px}.studio-watermark{letter-spacing:0;font-size:10px}}
@media(max-width:240px){.studio-panel{padding:9px}.studio-panel-head{gap:5px}.studio-field,.studio-select{padding:7px 6px}.studio-paper-body{padding:8px}.studio-paper-header{padding:8px}.studio-archive{padding:9px}}
@media print{
 @page{size:A4 portrait;margin:12mm}
 @page award{size:A4 landscape;margin:12mm}
 html,body{background:white!important}body>*:not(main){display:none!important}
 main{max-width:none!important;width:100%!important;padding:0!important;margin:0!important}
 main>*:not(#documents-studio),#documents-studio .studio-editor,#documents-studio .studio-panel-head,#documents-studio .studio-actions,#documents-studio .studio-status{display:none!important}
 #documents-studio,.studio-shell,.studio-preview,.studio-stage{display:block!important;padding:0!important;margin:0!important;border:0!important;background:white!important;border-radius:0!important}
 .studio-paper{box-shadow:none!important;min-height:0!important;width:100%!important;border:1px solid #b8aab3;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .studio-paper.award{page:award;min-height:165mm!important}
 .studio-paper p{font-size:11pt}.studio-paper h3{font-size:20pt}.studio-paper .studio-paper-recipient{font-size:29pt}
 .studio-paper-body{padding:20pt}.studio-paper-signatures{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`;
function studioClient(){
 const t=document.querySelector('#documents-studio'),q=id=>document.getElementById(id);
 const config=JSON.parse(q('studio-config').textContent),kind=q('studio-template'),fields=q('studio-fields'),paper=q('studio-paper'),status=q('studio-status');
 const modes={
  participation:['Certificate of Participation','Recognises participation in'],
  achievement:['Certificate of Achievement','Recognises achievement in'],
  excellence:['Certificate of Excellence','Recognises excellence in'],
  winner:['Winner · 1st Place','Awarded for first place in'],
  first_runner_up:['First Runner-up · 2nd Place','Awarded for second place in'],
  second_runner_up:['Second Runner-up · 3rd Place','Awarded for third place in'],
  school_title:['School title','Recognises the school modelling title in'],
  most_innovative:['Most Innovative Student','Recognises innovation in'],
  custom:['Custom distinction','Recognises the stated distinction in']
 };
 const value=id=>q(id).value.trim();
 const set=(id,v)=>{q(id).textContent=v};
 function show(id,on){q(id).hidden=!on;}
 function render(){
  const k=kind.value,award=k==='award',money=['parent','quotation','contract','budget'].includes(k),school=value('studio-school')||'Sample School',event=value('studio-event')||'School Cultural Day',date=value('studio-date')||'Date to be set';
  paper.classList.toggle('award',award);
  show('studio-award-fields',award);show('studio-award-category-wrap',award);show('studio-recipient-wrap',award);show('studio-body-wrap',!award);show('studio-title-wrap',!award);show('studio-amount-wrap',money);
  const mode=q('studio-award-mode').value;
  show('studio-title-kind-wrap',award&&mode==='school_title');show('studio-custom-wrap',award&&mode==='custom');
  const heading=award?(mode==='school_title'?value('studio-title-kind')+' '+school:mode==='custom'?(value('studio-custom')||'Custom distinction'):modes[mode][0]):(value('studio-title')||config.find(row=>row[0]===k)[3]);
  set('studio-paper-title',heading);
  set('studio-paper-meta',school+' · '+event+' · '+date);
  show('studio-paper-recipient',award);set('studio-paper-recipient',value('studio-recipient')||'Sample Student');
  const category=value('studio-award-category');
  set('studio-paper-body-copy',award?modes[mode][1]+' '+category+' at '+event+'.':value('studio-body'));
  const amount=value('studio-amount');
  show('studio-paper-amount',money&&amount!=='');set('studio-paper-amount','Illustrative amount: KES '+amount);
  set('studio-template-description',config.find(row=>row[0]===k)[2]);
  status.textContent='Unsaved local preview · No document issued.';
 }
 function reset(){
  const row=config.find(row=>row[0]===kind.value);
  q('studio-title').value=row[3];q('studio-school').value='Sample School';q('studio-event').value='School Cultural Day';q('studio-date').value='2027-03-12';q('studio-body').value=row[4];q('studio-amount').value='';q('studio-recipient').value='Sample Student';q('studio-award-mode').value='participation';q('studio-award-category').value='Dance';q('studio-title-kind').value='Miss';q('studio-custom').value='';
  render();
 }
 kind.addEventListener('change',reset);fields.addEventListener('input',render);fields.addEventListener('change',render);
 q('studio-reset').addEventListener('click',reset);
 q('studio-print').addEventListener('click',()=>window.print());
 q('studio-download').addEventListener('click',()=>{
  // Export only rendered, text-safe paper (never inputs, private IDs or scripts).
  const copy=paper.cloneNode(true);
  copy.querySelectorAll('[hidden]').forEach(e=>e.remove());
  const css=q('studio-export-style').textContent;
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UGT demo document</title><meta name="robots" content="noindex,nofollow"><style>'+css+'</style></head><body><main><section id="documents-studio"><div class="studio-shell"><section class="studio-panel studio-preview"><div class="studio-stage">'+copy.outerHTML+'</div></section></div></section></main></body></html>';
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download='ugt-demo-'+kind.value+'.html';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  status.textContent='Preview download requested · demo HTML, not an issued document.';
 });
 reset();
}
export function studioMarkup(nonce){
 const choices=rows=>rows.map(row=>'<option value="'+row[0]+'">'+row[1]+'</option>').join('');
 const options='<optgroup label="School packs">'+choices(templates.slice(0,2))+'</optgroup><optgroup label="Agreements &amp; budgets">'+choices(templates.slice(2,5))+'</optgroup><optgroup label="Programmes">'+choices(templates.slice(5,6))+'</optgroup><optgroup label="Awards &amp; certificates">'+choices(templates.slice(6))+'</optgroup>';
 const categories=['Dance','Singing','Modelling','Comedy','Spoken word','Rap','Drama','Acrobatics','Public speaking','News reading','Painting','Drawing'];
 const categoryOptions=categories.map(v=>'<option>'+v+'</option>').join('');
 const modes=[['participation','Participation'],['achievement','Achievement'],['excellence','Excellence'],['winner','Winner / 1st place'],['first_runner_up','First runner-up / 2nd place'],['second_runner_up','Second runner-up / 3rd place'],['school_title','Mr / Miss school title'],['most_innovative','Most Innovative'],['custom','Custom distinction']];
 const modeOptions=modes.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('');
 const row=(name,id,control,wide=false,hidden=false)=>'<div class="studio-field-wrap'+(wide?' wide':'')+'" id="'+id+'-wrap"'+(hidden?' hidden':'')+'><label class="studio-label" for="'+id+'">'+name+'</label>'+control+'</div>';
 const input=(id,max,value='',type='text')=>'<input class="studio-field" id="'+id+'" type="'+type+'" maxlength="'+max+'" value="'+value+'" autocomplete="off">';
 return `<section id="documents-studio" aria-label="Documents Studio">
  <div class="studio-shell">
   <section class="studio-panel studio-editor" aria-labelledby="studio-edit-heading">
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
     ${row('Recipient (demo only)','studio-recipient',input('studio-recipient',100,'Sample Student'),true,true)}
     ${row('School title','studio-title-kind','<select class="studio-select" id="studio-title-kind"><option>Miss</option><option>Mr</option></select>',true,true)}
     ${row('Distinction label','studio-custom',input('studio-custom',100),true,true)}
     ${row('Editable copy','studio-body','<textarea class="studio-field" id="studio-body" rows="6" maxlength="3500">Dear School Administrator,</textarea>',true)}
    </div>
    <p class="studio-tip">Use synthetic details only. Original artwork, authentic signatures and verified QR codes have not been connected.</p>
    <hr class="studio-divider"><div class="studio-actions"><button class="action" type="button" id="studio-reset">Reset sample</button><button class="action" type="button" disabled aria-describedby="studio-unavailable">Save draft</button></div>
    <p id="studio-unavailable" class="studio-tip">Persistence, approval, sending and issuance are unavailable. Switching template types or reloading clears these changes.</p>
   </section>
   <section class="studio-panel studio-preview" aria-labelledby="studio-preview-heading">
    <div class="studio-panel-head"><div><h2 id="studio-preview-heading">2. Live preview</h2><p class="sub">Demo artwork · updates as you type</p></div><span class="studio-chip">NOT ISSUED</span></div>
    <div class="studio-stage"><article id="studio-paper" class="studio-paper">
     <header class="studio-paper-header"><div class="studio-paper-brand">URBAN GANG TOUR</div><div class="studio-paper-kicker">School documents · 2027</div></header>
     <div class="studio-watermark">DEMO / Not valid / Not issued</div>
     <div class="studio-paper-body">
      <h3 id="studio-paper-title">REQUEST FOR SCHOOL CULTURAL DAY</h3>
      <div id="studio-paper-meta" class="studio-meta">Sample School · School Cultural Day · 2027-03-12</div>
      <div id="studio-paper-recipient" class="studio-paper-recipient" hidden>Sample Student</div>
      <p id="studio-paper-body-copy">Dear School Administrator,</p>
      <div id="studio-paper-amount" class="studio-paper-amount" hidden></div>
      <div class="studio-paper-signatures"><span>UGT approval pending · no signature</span><span>School / authorised signer pending · no signature</span></div>
     </div><div class="studio-paper-footer"><strong>PREVIEW ONLY</strong><span>No certificate ID · no verification QR</span></div>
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
