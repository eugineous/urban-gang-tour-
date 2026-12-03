// Release 3 home: honest countdown and ticket-sales progress for event cards.
// Pure server components. Neither ever invents a number: the countdown comes
// from the recorded event date, and the progress bar renders only when the
// server supplies BOTH tickets sold and capacity for every tier.
import type {OwnedEvent} from '@/ui/lib/owned-event-presentation';
import styles from './HomeFront.module.css';

const DAY=86_400_000;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const nairobiDay=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Africa/Nairobi'});

/** Whole calendar days (Nairobi) from `now` to the event date; null for an unknown or invalid date. */
export function daysUntil(dateTime:unknown,now:number):number|null{
  if(typeof dateTime!=='string'||!DATE.test(dateTime)||!Number.isFinite(now)||now<=0)return null;
  const event=Date.parse(dateTime+'T00:00:00Z'),today=Date.parse(nairobiDay.format(new Date(now))+'T00:00:00Z');
  if(!Number.isFinite(event)||!Number.isFinite(today))return null;
  return Math.round((event-today)/DAY);
}

/** "Today", "Tomorrow" or "in N days" only for events under 7 days away; otherwise null. */
export function countdownLabel(dateTime:unknown,now:number):string|null{
  const days=daysUntil(dateTime,now);
  if(days===null||days<0||days>=7)return null;
  return days===0?'Today':days===1?'Tomorrow':`in ${days} days`;
}

export function EventCountdown({dateTime,now}:{dateTime:unknown;now:number}){
  const label=countdownLabel(dateTime,now);
  if(!label)return null;
  return <span className={styles.countdown} data-event-countdown>{label}</span>;
}

const count=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;

/**
 * Tickets sold and total capacity, only when the server states both for every
 * tier (or as event-level totals). Remaining stock is NOT treated as sold,
 * because it also counts temporary checkout holds. Unknown means null.
 */
export function eventSalesProgress(event:OwnedEvent):{sold:number;capacity:number}|null{
  const sold=count(event.ticketsSold),capacity=count(event.ticketCapacity);
  if(sold!==null&&capacity!==null)return capacity>0?{sold:Math.min(sold,capacity),capacity}:null;
  const tiers=Array.isArray(event.tiers)?event.tiers:[];
  if(!tiers.length)return null;
  let totalSold=0,totalCapacity=0;
  for(const tier of tiers){
    if(!tier||typeof tier!=='object')return null;
    const row=tier as Record<string,unknown>,tierSold=count(row.sold),tierCapacity=count(row.capacity);
    if(tierSold===null||tierCapacity===null)return null;
    totalSold+=Math.min(tierSold,tierCapacity);totalCapacity+=tierCapacity;
  }
  return totalCapacity>0?{sold:totalSold,capacity:totalCapacity}:null;
}

/** Percent sold, rounded down; null when it must not be shown (unknown, or under 30%). */
export function salesPercent(progress:{sold:number;capacity:number}|null):number|null{
  if(!progress||!(progress.capacity>0)||!(progress.sold>=0))return null;
  const percent=Math.min(100,Math.floor(progress.sold/progress.capacity*100));
  return percent>=30?percent:null;
}

/** 6px sales bar with a tabular label. Renders nothing unless the server knows sold and capacity and at least 30% is sold. */
export function EventProgress({event}:{event:OwnedEvent}){
  const percent=salesPercent(eventSalesProgress(event));
  if(percent===null)return null;
  const almost=percent>90,label=almost?'Almost sold out':`${percent}% sold`;
  return <span className={styles.progress} data-event-progress={percent} data-almost={almost||undefined}>
    <span className={styles.progressLabel}>{label}</span>
    <span className={styles.progressTrack} role="progressbar" aria-label="Tickets sold" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}% of tickets sold`}>
      <span className={styles.progressFill} style={{width:percent+'%'}}/>
    </span>
  </span>;
}
