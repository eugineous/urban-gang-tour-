import {expect,it,vi} from 'vitest';
import {mergeWire,projectWire,refreshWire,wireResponse} from '../lib/server/news-wire';
import type {EngineHeadline} from '../lib/server/urban-news-market-sources';
const now=Date.now();
const lead:EngineHeadline={title:'Nairobi jazz festival opens with a concert at the theatre',country:'KE',language:'English',provider:'publisher_feed',owner:'standard',publisher:'The Standard',url:'https://www.standardmedia.co.ke/music/jazz-festival',observedAt:new Date(now).toISOString(),publishedAt:new Date(now-1000).toISOString(),feedId:'standard-entertainment'};
it('keeps attributed reports distinct from independently corroborated copy',()=>{
 const snapshot=mergeWire(null,[lead,lead],[],now)!;
 expect(snapshot.rows).toHaveLength(1);
 expect(projectWire(snapshot,now).items[0]).toMatchObject({headline:lead.title,body:[],sources:[{name:lead.publisher,url:lead.url}]});
});
it('does not renew failed collections, stale stories, promotions or personal news',()=>{
 for(const title of ['Sponsored music launch in Nairobi','A singer reveals a cancer diagnosis','Football betting odds for the tournament','Minister announces campaign at music festival','Singer in a copyright dispute over a song']){
  expect(mergeWire(null,[{...lead,title}],[],now)).toBeNull();
 }
 const snapshot=mergeWire(null,[lead],[],now)!;
 expect(mergeWire(snapshot,[],[],now)).toBeNull();
 expect(mergeWire(null,[lead],[],now+86400000)).toBeNull();
 expect(mergeWire(null,[lead],[],now-90000)).toBeNull();
});
it('respects the stop switch, coalesces repeat ticks and never serves a stale snapshot',async()=>{
 const get=vi.fn(async()=>({checked:now,chart:[],rows:[],public:{checked:now-3700000,items:[],chart:[]}}));
 const env={UGT_MEDIA:{get,put:vi.fn()},URBAN_NEWS_ENABLED:'true'};
 await refreshWire({...env,URBAN_NEWS_AUTOPILOT:'off'},now);
 expect(get).not.toHaveBeenCalled();
 await refreshWire(env,now);
 expect(env.UGT_MEDIA.put).not.toHaveBeenCalled();
 expect((await wireResponse(env)).status).toBe(503);
});
