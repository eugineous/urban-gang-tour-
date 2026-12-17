// Separate planning milestones from contractual lead status and financial approvals.
export const milestones = [
  'Lead identified','Introduction arranged','Concept development','Proposal submitted',
  'Negotiation','Approved partnership','Funding confirmed','Implementation',
  'Impact reporting','Renewal or expansion',
];
export const planFields = {
  programme:'Programme name', category:'Category', county:'County', audience:'Audience',
  objectives:'Objectives', activities:'Activities', owner:'Responsible team',
  institution:'Institutional partner and ask', funding:'Funding partner', technical:'Specialist partner',
  roles:'Responsibilities', budget:'Proposed budget and currency', outcome:'Expected impact',
  indicators:'Success indicators and results', proposal:'Proposal version and restricted document reference',
  related:'Related bookings, events, media and reports', next:'Next action and date',
};
export type Plan = {milestone:string} & Partial<Record<keyof typeof planFields,string>>;
export function parsePlan(raw:unknown):Plan|null{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const data=raw as Record<string,unknown>;
  if(typeof data.milestone!=='string'||!milestones.includes(data.milestone))return null;
  const plan:Plan={milestone:data.milestone};
  for(const [key,value] of Object.entries(data)){
    if(key==='milestone')continue;
    if(!Object.hasOwn(planFields,key)||typeof value!=='string'||value.length>500)return null;
    plan[key as keyof typeof planFields]=value.trim();
  }
  return plan.programme?plan:null;
}
