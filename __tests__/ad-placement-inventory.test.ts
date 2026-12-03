import {beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({db:true,campaigns:vi.fn(),events:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>state.db,q:vi.fn()}));
vi.mock('@/lib/server/marketing-campaigns',()=>({publicCampaigns:state.campaigns}));
vi.mock('@/lib/server/public-events',()=>({readPublicEvents:state.events}));
import {loadAdInventory,loadSponsorTile,upcomingEventFills} from '@/lib/server/ad-inventory';

const NOW=Date.parse('2026-12-03T09:00:00.000Z');
const campaign=(id:string,patch:Record<string,unknown>={})=>({id,version:1,headline:'Headline '+id,description:'',format:'banner',kind:'announcement',status:'live',image:'',href:'/events/studio-night',ctaLabel:'View',startsAt:null,endsAt:null,targets:['*'],priority:1,cooldownHours:24,delaySeconds:5,sponsored:true,...patch});
const event=(slug:string,patch:Record<string,unknown>={})=>({id:slug,slug,kind:'ticketed',name:'Event '+slug,status:'published',eventDate:'2026-12-20',venue:'Fixture Hall',city:'Nairobi',sellable:true,onlineCheckoutAvailable:true,priority:0,...patch});

beforeEach(()=>{
  state.db=true;
  state.campaigns.mockReset().mockResolvedValue({campaigns:[],validForMs:5000,serverTime:NOW});
  state.events.mockReset().mockResolvedValue([]);
});

it('loads only live, targeted, advertisable campaigns as Sponsored fills, highest priority first',async()=>{
  state.campaigns.mockResolvedValue({campaigns:[
    campaign('CAM-LOW-000001',{priority:1}),
    campaign('CAM-HIGH-00001',{priority:9}),
    campaign('CAM-SHOP-00001',{targets:['/shop']}),
    campaign('CAM-BETS-00001',{headline:'Betika jackpot weekend',priority:50}),
    campaign('CAM-OVER-00001',{endsAt:'2026-12-01T00:00:00.000Z',priority:40}),
  ],validForMs:5000,serverTime:NOW});
  const inventory=await loadAdInventory('/news',NOW);
  expect(inventory.sponsored.map(fill=>fill.id)).toEqual(['CAM-HIGH-00001','CAM-LOW-000001']);
  expect(inventory.sponsored.every(fill=>fill.kind==='sponsored')).toBe(true);
  expect((await loadSponsorTile('/news',NOW))?.id).toBe('CAM-HIGH-00001');
});

it('keeps the team’s own campaigns as house fills and out of the Sponsor tile',async()=>{
  state.campaigns.mockResolvedValue({campaigns:[campaign('CAM-OWN-000001',{sponsored:false,priority:9})],validForMs:5000,serverTime:NOW});
  const inventory=await loadAdInventory('/news',NOW);
  expect(inventory.sponsored.map(fill=>[fill.id,fill.kind])).toEqual([['CAM-OWN-000001','house']]);
  expect(await loadSponsorTile('/news',NOW)).toBeNull();
});

it('turns upcoming public events into house fills and skips past, private and unsafe ones',()=>{
  const fills=upcomingEventFills([
    event('studio-night'),
    event('old-show',{eventDate:'2026-01-10'}),
    event('draft-show',{status:'draft'}),
    event('Bad Slug!'),
    event('bingo-night',{name:'Tushinde Bingo Night'}),
    event('later-show',{eventDate:'2027-01-15'}),
  ] as never,NOW);
  expect(fills.map(fill=>fill.href)).toEqual(['/events/studio-night','/events/later-show']);
  expect(fills[0]).toMatchObject({kind:'house',headline:'Event studio-night',ctaLabel:'View tickets'});
  expect(fills[0].description).toContain('Fixture Hall, Nairobi');
});

it('never reads data for ad-free routes and fails closed without a database or during an outage',async()=>{
  expect(await loadAdInventory('/checkout',NOW)).toEqual({sponsored:[],events:[]});
  expect(state.campaigns).not.toHaveBeenCalled();
  state.db=false;
  expect(await loadAdInventory('/news',NOW)).toEqual({sponsored:[],events:[]});
  state.db=true;
  state.campaigns.mockRejectedValue(new Error('fixture outage'));
  state.events.mockRejectedValue(new Error('fixture outage'));
  expect(await loadAdInventory('/news',NOW)).toEqual({sponsored:[],events:[]});
  expect(await loadSponsorTile('/news',NOW)).toBeNull();
});
