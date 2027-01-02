import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parsePrivateTemplateManifest,validateTemplateDraft,renderSyntheticTemplatePreview} from '../school-documents/templates.mjs';
import {makeManifest,encodeManifest,parentValues} from './school-template-fixture.mjs';
const fixture=encodeManifest();
const draft=(templateKey='parent-pack',values=parentValues)=>({templateKey,manifestSha256:fixture.sha256,values});
const err=code=>e=>e instanceof Error&&e.code===code;
test('private manifest is exact digest, exact keys, bounded page geometry and no invalid field boxes',()=>{
 const m=parsePrivateTemplateManifest(fixture.json,fixture.sha256);assert.equal(m.sha256,fixture.sha256);
 assert.throws(()=>parsePrivateTemplateManifest(fixture.json+' ',fixture.sha256),err('template_manifest_mismatch'));
 const bad=makeManifest();bad['02-Parent-Letter'][0].fields[0].box=[45,90,600,120];
 const invalid=encodeManifest(bad);assert.throws(()=>parsePrivateTemplateManifest(invalid.json,invalid.sha256),err('template_manifest_invalid'));
 const extra=makeManifest();extra['extra-key']=extra['02-Parent-Letter'];
 const ex=encodeManifest(extra);assert.throws(()=>parsePrivateTemplateManifest(ex.json,ex.sha256),err('template_manifest_invalid'));
 const malformed=makeManifest();malformed['06-Event-Services-Contract'].pop();const mm=encodeManifest(malformed);assert.throws(()=>parsePrivateTemplateManifest(mm.json,mm.sha256),err('template_manifest_invalid'));
});
test('composite parent pack only, exact field indices, guardian and privileged artwork disabled',()=>{
 const m=parsePrivateTemplateManifest(fixture.json,fixture.sha256);
 const mapped=validateTemplateDraft('school_pack',draft(),m);assert.equal(mapped.values.length,4);
 for(const key of ['02-Parent-Letter','03-Parent-and-Media-Consent'])assert.throws(()=>validateTemplateDraft('school_pack',draft(key,[]),m),err('template_invalid'));
 for(const slotId of ['02-Parent-Letter:0:2','02-Parent-Letter:0:3','03-Parent-and-Media-Consent:0:2','03-Parent-and-Media-Consent:0:3','03-Parent-and-Media-Consent:0:4','03-Parent-and-Media-Consent:0:5'])assert.throws(()=>validateTemplateDraft('school_pack',draft('parent-pack',[{slotId,value:'forbidden'}]),m),err('template_field_forbidden'));
 assert.throws(()=>validateTemplateDraft('school_pack',draft('parent-pack',[parentValues[0],parentValues[0]]),m),err('template_invalid'));
 assert.throws(()=>validateTemplateDraft('agreement',draft(),m),err('template_invalid'));
 assert.throws(()=>validateTemplateDraft('school_pack',draft('parent-pack',[{slotId:'02-Parent-Letter:0:100',value:'bad'}]),m),err('template_invalid'));
});
test('duplicate labels on contract pages are independently mapped, no HTML/control/injected slots',()=>{
 const m=parsePrivateTemplateManifest(fixture.json,fixture.sha256);
 const d=validateTemplateDraft('agreement',draft('06-Event-Services-Contract',[{slotId:'06-Event-Services-Contract:1:0',value:'Fixture left'},{slotId:'06-Event-Services-Contract:1:1',value:'Fixture right'}]),m);
 assert.equal(d.values.length,2);assert.notEqual(d.values[0].slotId,d.values[1].slotId);
 assert.throws(()=>validateTemplateDraft('agreement',draft('06-Event-Services-Contract',[{slotId:'06-Event-Services-Contract:1:0',value:'<script>alert(1)</script>'}]),m),err('template_invalid'));
 assert.throws(()=>validateTemplateDraft('agreement',draft('06-Event-Services-Contract',[{slotId:'06-Event-Services-Contract:1:0',value:'Fixture',box:[0,0,1,1]}]),m),err('template_invalid'));
 assert.throws(()=>validateTemplateDraft('school_pack',{...draft(),manifestSha256:'a'.repeat(64)},m),err('template_manifest_mismatch'));
});
test('synthetic preview produces two pages and refuses text that cannot fit approved geometry',async()=>{
 const m=parsePrivateTemplateManifest(fixture.json,fixture.sha256);
 const out=await renderSyntheticTemplatePreview('school_pack',draft(),m);assert.equal(out.pageCount,2);assert.equal(out.placements.length,4);assert.ok(Buffer.from(out.bytes).subarray(0,4).toString()==='%PDF');
 assert.ok(out.placements.every(p=>p.width<=p.box[2]-p.box[0]&&p.height<=p.box[3]-p.box[1]));
 const tiny=makeManifest();tiny['02-Parent-Letter'][0].fields[0].box=[45,95,46,96];const t=encodeManifest(tiny),tm=parsePrivateTemplateManifest(t.json,t.sha256);
 await assert.rejects(renderSyntheticTemplatePreview('school_pack',{templateKey:'parent-pack',manifestSha256:t.sha256,values:[parentValues[0]]},tm),err('template_field_overflow'));
});
test('award classification and placement labels cannot be fabricated by template text or incompatible original artwork',()=>{
 const original=parsePrivateTemplateManifest(fixture.json,fixture.sha256);
 const awardContext={certificateClass:'achievement',placement:'second_runner_up',placementLabel:'Second runner-up / 3rd place',distinctionTitle:'Creative performance',category:'dance'};
 const d={templateKey:'09-Achievement',manifestSha256:fixture.sha256,values:[{slotId:'09-Achievement:0:1',value:'Dance'}]};
 assert.throws(()=>validateTemplateDraft('award_certificate',d,original,awardContext),err('template_award_artwork_incompatible'));
 const updated=makeManifest();updated['09-Achievement'][0].fields.push({name:'Placement',box:[45,300,550,330],size:12,type:'text'});
 const v2=encodeManifest(updated),m=parsePrivateTemplateManifest(v2.json,v2.sha256);
 const ranked={...d,manifestSha256:v2.sha256,values:[...d.values,{slotId:'09-Achievement:0:3',value:'Second runner-up / 3rd place'}]};
 assert.equal(validateTemplateDraft('award_certificate',ranked,m,awardContext).values.length,2);
 assert.throws(()=>validateTemplateDraft('award_certificate',{...ranked,values:[{slotId:'09-Achievement:0:3',value:'Winner / 1st place'}]},m,awardContext),err('template_award_label_mismatch'));
 assert.throws(()=>validateTemplateDraft('award_certificate',{...ranked,values:[{slotId:'09-Achievement:0:1',value:'Music'}]},m,awardContext),err('template_award_label_mismatch'));
 assert.throws(()=>validateTemplateDraft('award_certificate',{...ranked,values:[{slotId:'09-Achievement:0:2',value:'FORGED-REFERENCE'}]},m,awardContext),err('template_field_forbidden'));
 assert.throws(()=>validateTemplateDraft('award_certificate',{templateKey:'10-Excellence',manifestSha256:v2.sha256,values:[]},m,awardContext),err('template_invalid'));
});
