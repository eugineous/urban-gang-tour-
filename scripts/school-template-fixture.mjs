import {createHash} from 'node:crypto';
export const keys=['01-School-Letterhead','02-Parent-Letter','03-Parent-and-Media-Consent','04-Official-Programme','05-Quotation','06-Event-Services-Contract','07-Event-Budget','08-Participation','09-Achievement','10-Excellence','12-Judging-Scorecard'];
const field=(name,box,type='text',size=12)=>({name,box,size,type});
const page=(fields)=>({width:595.27559,height:841.88976,fields});
export function makeManifest(){
 const raw=Object.fromEntries(keys.map(key=>[key,[page([field('Fixture title',[45,90,550,120])])]]));
 raw['02-Parent-Letter']=[page([field('School',[45,95,550,125]),field('Letter and notice',[45,150,550,350],'paragraph'),field('Authorised signature',[45,600,180,660],'image',0),field('QR code',[470,600,550,680],'image',0)])];
 raw['03-Parent-and-Media-Consent']=[page([field('School',[45,95,550,125]),field('Venue, event hours and arrangements',[45,150,550,220],'paragraph'),field('Student name',[45,250,550,280]),field('Media Yes',[45,310,60,325],'mark',0),field('Signature',[45,600,180,660],'image',0),field('Date signed',[45,690,250,720])])];
 raw['08-Participation']=[page([field('Recipient',[45,95,550,125]),field('Activity or performance',[45,150,550,180]),field('Reference',[45,200,550,230])])];
 raw['09-Achievement']=[page([field('Recipient',[45,95,550,125]),field('Winning category',[45,150,550,180]),field('Reference',[45,200,550,230])])];
 raw['10-Excellence']=[page([field('Recipient',[45,95,550,125]),field('Title or distinction',[45,150,550,180]),field('Reference',[45,200,550,230])])];
 raw['06-Event-Services-Contract']=[page([field('Name and title',[45,150,250,180])]),page([field('Name and title',[45,150,250,180]),field('Name and title',[310,150,550,180])])];
 return raw;
}
export function encodeManifest(raw=makeManifest()){
 const json=JSON.stringify(raw);
 return {json,sha256:createHash('sha256').update(json).digest('hex')};
}
export const parentValues=[
 {slotId:'02-Parent-Letter:0:0',value:'SYNTHETIC SCHOOL'},
 {slotId:'02-Parent-Letter:0:1',value:'Synthetic notice for a school cultural day. This is a private draft only.'},
 {slotId:'03-Parent-and-Media-Consent:0:0',value:'SYNTHETIC SCHOOL'},
 {slotId:'03-Parent-and-Media-Consent:0:1',value:'Synthetic venue and event arrangements. Guardian fields remain blank.'}
];
