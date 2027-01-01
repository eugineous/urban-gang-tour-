import {getCloudflareContext} from '@opennextjs/cloudflare';
import type {PublicEvent} from './public-events';
import {campaignAdFill,pickSponsorTile,type AdFill} from '../shared/ad-placement';
type Projection={events:PublicEvent[];campaigns:Array<Parameters<typeof campaignAdFill>[0]>};
export function privateEventsProjection():Projection{
 const {EVENTS_PROJECTION}=getCloudflareContext().env as unknown as {EVENTS_PROJECTION?:Projection};
 if(!EVENTS_PROJECTION)throw Error('missing_events_projection');
 return EVENTS_PROJECTION;
}
export function projectedSponsorTile(projection:Projection,path:string,now:number):AdFill|null {
 const sponsored=projection.campaigns.slice().sort((a,b)=>(b.priority||0)-(a.priority||0)||a.id.localeCompare(b.id))
  .map(c=>campaignAdFill(c,path,now)).filter((f):f is AdFill=>!!f);
 return pickSponsorTile({sponsored,events:[]},path);
}
