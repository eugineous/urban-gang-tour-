import {hasDb} from './db';
import {publicCampaigns} from './marketing-campaigns';
import {readPublicEvents} from './public-events';
import {adsAllowedOn,campaignAdFill,pickSponsorTile,EMPTY_AD_INVENTORY,type AdFill,type AdInventory} from '../shared/ad-placement';
import {campaignAdvertisable} from '../marketing-campaigns';
import {ownedEventPresentation,publicOwnedEvents,type OwnedEvent} from '../../ui/lib/owned-event-presentation';

/**
 * Server-side ad inventory for one page, decided before paint.
 *
 * Reads only data the public already sees: live Marketing campaigns
 * (publicCampaigns, the same snapshot /api/campaigns serves) and the public
 * event catalogue (readPublicEvents). It never invents a fill: with no
 * database, an outage or nothing eligible, the lists are empty and slots fall
 * back to real house promotions or collapse. Never throws.
 */
export async function loadAdInventory(path:string,now=Date.now()):Promise<AdInventory>{
  if(!adsAllowedOn(path)||!hasDb())return EMPTY_AD_INVENTORY;
  const [campaigns,events]=await Promise.all([
    publicCampaigns().then(result=>result.campaigns,()=>[]),
    readPublicEvents().catch(()=>[]),
  ]);
  const sponsored=campaigns
    .slice().sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))
    .map(campaign=>campaignAdFill(campaign,path,now))
    .filter((fill):fill is AdFill=>fill!==null);
  return {sponsored,events:upcomingEventFills(events as OwnedEvent[],now)};
}

/** The sponsor tile for a page: the top live campaign targeting it, or null. */
export async function loadSponsorTile(path:string,now=Date.now()):Promise<AdFill|null>{
  return pickSponsorTile(await loadAdInventory(path,now),path);
}

/** Up to three upcoming public Urban Gang Tour events as house fills. */
export function upcomingEventFills(events:OwnedEvent[],now:number):AdFill[]{
  if(!Array.isArray(events))return [];
  return publicOwnedEvents(events,now).flatMap(event=>{
    const view=ownedEventPresentation(event,now);
    const slug=typeof event.slug==='string'?event.slug:'';
    if(view.past||!view.dateTime||!/^[a-z0-9-]{1,80}$/.test(slug)||!['published','ongoing','rescheduled'].includes(String(event.status)))return [];
    const name=typeof event.name==='string'?event.name.trim():'';
    const place=[event.venue,event.city].filter(value=>typeof value==='string'&&value.trim()).join(', ');
    if(!name||!campaignAdvertisable({headline:name,description:place}))return [];
    return [{kind:'house' as const,id:'event-'+slug,headline:name,description:[view.dateLabel,place].filter(Boolean).join(' · '),href:'/events/'+slug,ctaLabel:view.action,image:''}];
  }).slice(0,3);
}
