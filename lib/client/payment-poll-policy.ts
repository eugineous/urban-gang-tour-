// Client-side read pacing only. Never interprets payment state or initiates payment.
export const PAYMENT_POLL={delays:[3000,6000,12000,24000,45000,90000,180000] as const,maxAutomatic:8,giveUpMs:15*60_000,minManualMs:3000,errorMinMs:10000};
export function paymentPollDelay(completed:number,random:()=>number=Math.random,minimum=0){
 const index=Math.max(0,Math.min(PAYMENT_POLL.delays.length-1,Math.floor(completed)-1));
 const base=Math.max(PAYMENT_POLL.delays[index],minimum);
 const jitter=Math.max(0,Math.min(1,Number(random())||0));
 return Math.round(base*(1+0.2*jitter));
}
/** Absolute time. Invalid/missing Retry-After uses a conservative local delay. */
export function paymentRetryAt(response:Pick<Response,'status'|'headers'>,now:number){
 if(![429,503].includes(response.status))return 0;
 const header=response.headers.get('Retry-After')?.trim();
 if(header&&/^\d+$/.test(header)){
  const seconds=Number(header);
  if(Number.isFinite(seconds))return Math.max(now+PAYMENT_POLL.errorMinMs,Math.min(Number.MAX_SAFE_INTEGER,now+seconds*1000));
 }
 const date=header?Date.parse(header):NaN;
 return Math.max(now+PAYMENT_POLL.errorMinMs,Number.isFinite(date)?date:0);
}
