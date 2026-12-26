// Private scenario planning only. No signed approval, order or public event can
// be created from this format. All cash calculations use integer cents.
export const inputs={
 capacity:'Permitted capacity',reserved:'Spaces for staff, guests and holds',
 fixed:'Fixed costs including contingency (KES)',funding:'Committed funding (KES)',
 price:'Average ticket price (KES)',cost:'Fees, taxes and variable cost per ticket (KES)'
};
export const notes={
 owner:'Event lead and next review',venue:'Venue options and signed agreement reference',
 calendar:'School calendar, conflicts and date options',access:'Accessibility, entry routes and transport',
 safety:'Security, medical cover and emergency exits',protection:'School supervision, safeguarding and media consent',
 permits:'Insurance, permits and permissions',production:'Stage, power, crew and suppliers',
 artists:'Talent and contracts',sponsors:'Sponsor deliverables and reporting',
 contingency:'Weather plan, cancellation triggers and refunds',
 finance:'Funding approval reference',review:'Safety review reference'
};
export type Numbers=Record<keyof typeof inputs,string>;
export type Brief=Numbers & Record<keyof typeof notes,string>;
export const keys=Object.keys({...inputs,...notes}) as (keyof Brief)[];
export const emptyBrief=()=>Object.fromEntries(keys.map(k=>[k,''])) as Brief;
export function parseBrief(text:string):Brief{
 if(text.length>64000)throw Error('size');
 const data=JSON.parse(text);
 if(data?.version!=='tour-plan-2027-v1'||!data.plan||Object.keys(data.plan).length!==keys.length)throw Error('format');
 const brief=emptyBrief();
 for(const key of keys){
  const value=data.plan[key];
  if(typeof value!=='string'||value.length>(Object.hasOwn(inputs,key)?14:500))throw Error('field');
  brief[key]=value;
 }
 return brief;
}

export function economics(values:Numbers){
 const seats=(s:string)=>/^\d{1,7}$/.test(s)?Number(s):NaN;
 const money=(s:string)=>{
  if(!/^\d{1,11}(?:\.\d{1,2})?$/.test(s))return NaN;
  const [whole,cents='']=s.split('.');
  return Number(whole)*100+Number(cents.padEnd(2,'0'));
 };
 const capacity=seats(values.capacity),reserved=seats(values.reserved);
 const fixed=money(values.fixed),funding=money(values.funding),price=money(values.price),cost=money(values.cost);
 if(![capacity,reserved,fixed,funding,price,cost].every(Number.isSafeInteger))
  return {error:'Enter all six figures. Use whole spaces and up to two decimals for KES.'} as const;
 if(capacity<1||reserved>capacity)return {error:'Check capacity and reserved spaces.'} as const;
 const available=capacity-reserved,net=price-cost,uncovered=Math.max(0,fixed-funding);
 if(net<0||(!net&&uncovered))return {error:'The ticket margin cannot cover this plan. Review costs or funding.'} as const;
 const required=uncovered?Math.ceil(uncovered/net):0;
 return {available,required,feasible:required<=available} as const;
}
