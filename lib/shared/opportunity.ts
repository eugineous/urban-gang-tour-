import {milestones,type Plan} from './partnership';

export const roles=[
  ['institution','Institutional partner','Which programme would fit your institution?'],
  ['referral','School introduction · 2027','Name the school and county. Tell us how you can introduce the team. Leave out private contact details.'],
  ['agency','Agency production','What should we deliver for your client? Include the city, timing and approval process.'],
  ['sponsor','Sponsor','Which audience, activity and result would you like to support?'],
  ['brand','Brand activation','What are you launching, where and for whom?'],
  ['technical','Technical partner','What skills or equipment can you contribute?'],
  ['media','Media partner','Describe the coverage, formats and distribution you need.'],
  ['returning','Returning partner','Which event did we work on together? What would you like to repeat or change?'],
] as const;
export const services=['Full event coordination','MCs and hosts','DJs and hype artists','Dancers and live acts','Stage, sound and lighting','Photo and video coverage'] as const;

export type Opportunity={id:string;name:string;org?:string;phone?:string;email?:string;type:string;event_brief?:string;preferred_date?:string;expected_attendance?:number};
export function planFromBooking(row:Opportunity){
  const brief=row.event_brief||'';
  const label=brief.split(' | ')[0]||row.type;
  // Never copy enquiry messages or restricted URLs to the wider pipeline.
  const plan:Plan={
    programme:label.slice(0,200),category:row.type,milestone:milestones[0],
    related:row.id,
    audience:row.expected_attendance?String(row.expected_attendance)+' expected':'',
    next:brief.includes('School introduction')?'Ask the referrer for an introduction to the school administration.':
      row.type==='School Booking'?'Discuss learning goals, safeguarding and preferred term with the school.':
      brief.includes('Sponsor')?'Agree the audience, contribution, permissions and reporting measures.':
      brief.includes('Returning partner')?'Review the last delivery and agree what to repeat or change.':
      'Confirm scope, decision-maker, timing and budget before quoting.',
  };
  return {name:row.name,org:row.org||'',phone:row.phone||'',email:row.email||'',partnership:plan,
    note:['Booking '+row.id,row.preferred_date?'Preferred date '+row.preferred_date.slice(0,10):''].filter(Boolean).join('\n')};
}
