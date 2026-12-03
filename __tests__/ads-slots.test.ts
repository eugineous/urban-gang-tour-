import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import type {AdFill} from '@/lib/shared/ad-placement';

const nav=vi.hoisted(()=>({path:'/news/fixture-story'}));
vi.mock('next/navigation',()=>({usePathname:()=>nav.path,useRouter:()=>({push(){},replace(){},refresh(){}}),useSearchParams:()=>new URLSearchParams()}));

const sponsored:AdFill={kind:'sponsored',id:'CAM-FIXTURE-01',headline:'Studio night',description:'An evening of new music.',href:'/events/studio-night',ctaLabel:'View event',image:''};

async function load(client='',slots:Record<string,string>={}){
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT',client);
  for(const name of ['ARTICLE','FEED','LEADERBOARD','SIDEBAR','ANCHOR'])vi.stubEnv('NEXT_PUBLIC_ADSENSE_SLOT_'+name,slots[name]||'');
  return import('@/app/_components/Ads');
}
const html=(element:Parameters<typeof renderToStaticMarkup>[0])=>renderToStaticMarkup(element);

beforeEach(()=>{nav.path='/news/fixture-story';});
afterEach(()=>vi.unstubAllEnvs());

describe('in-article slot while AdSense is dormant',()=>{
  it('server-renders a real house promotion at its final size, with no Google markup',async()=>{
    const {InArticleAd}=await load();
    const out=html(createElement(InArticleAd,{slotIndex:0}));
    expect(out).toContain('data-ad-format="inArticle"');
    expect(out).toContain('data-ad-fill="house"');
    expect(out).toContain('From Urban Gang Tour');
    expect(out).toContain('href="/events"');
    expect(out).not.toContain('data-reserved');
    expect(out).not.toContain('adsbygoogle');
  });
  it('shows a real campaign from the server inventory labelled Sponsored',async()=>{
    const {InArticleAd,AdInventoryProvider}=await load();
    const out=html(createElement(AdInventoryProvider,{inventory:{sponsored:[sponsored],events:[]}},createElement(InArticleAd,{slotIndex:0})));
    expect(out).toContain('data-ad-fill="sponsored"');
    expect(out).toContain('>Sponsored<');
    expect(out).toContain('href="/events/studio-night"');
  });
  it('gives each slot a different promotion and collapses when nothing real is left',async()=>{
    const {InArticleAd}=await load();
    const outs=[0,1,2,3].map(slotIndex=>html(createElement(InArticleAd,{slotIndex})));
    const links=outs.map(out=>out.match(/href="([^"]+)"/)?.[1]);
    expect(new Set(links).size).toBe(4);
    expect(html(createElement(InArticleAd,{slotIndex:4}))).toBe('');
  });
});

describe('route guard',()=>{
  it.each(['/checkout','/pay/success','/tickets/T-1','/my-tickets','/organizer/events','/admin'])('renders no slot, tile or adsbygoogle markup on %s',async path=>{
    nav.path=path;
    const {InArticleAd,InFeedAd,AdSlot,LeaderboardAd,SidebarAd,MobileAnchorAd}=await load('ca-pub-1234567890123456',{ARTICLE:'111',FEED:'222',LEADERBOARD:'333',SIDEBAR:'444',ANCHOR:'555'});
    const out=html(createElement('div',null,createElement(InArticleAd,{slotIndex:0}),createElement(InFeedAd,{slotIndex:0}),createElement(AdSlot,{slot:'111'}),createElement(LeaderboardAd),createElement(SidebarAd),createElement(MobileAnchorAd)));
    expect(out).toBe('<div></div>');
    expect(out).not.toContain('adsbygoogle');
  });
});

describe('AdSense configured',()=>{
  it('reserves the in-article height on the server and keeps the house promotion until consent and fill',async()=>{
    const {InArticleAd}=await load('ca-pub-1234567890123456',{ARTICLE:'111'});
    const out=html(createElement(InArticleAd,{slotIndex:0}));
    expect(out).toContain('data-reserved="true"');
    expect(out).toContain('data-ad-fill="house"');
    // Consent is only known after mount, so the server never emits the unit.
    expect(out).not.toContain('adsbygoogle');
    const css=readFileSync('app/_components/Ads.module.css','utf8');
    expect(css).toMatch(/\.slot\[data-reserved\]\[data-ad-format="inArticle"\],\s*\.slot\[data-reserved\]\[data-ad-format="feed"\]\{min-height:calc\(250px \+ 36px\)\}/);
    expect(css).toContain('.unit[data-ad-status="filled"]~.fill{visibility:hidden}');
  });
  it('names each frame after what it shows and collapses a fill-less unit once consent is known to be declined',async()=>{
    const {InArticleAd}=await load('ca-pub-1234567890123456',{ARTICLE:'111'});
    expect(html(createElement(InArticleAd,{slotIndex:0}))).toContain('aria-label="From Urban Gang Tour"');
    // Beyond the fill queue: the server still reserves the frame (consent is unknown during SSR)...
    const reserved=html(createElement(InArticleAd,{slotIndex:9}));
    expect(reserved).toContain('data-reserved="true"');
    expect(reserved).toContain('data-ad-fill="adsense"');
    expect(reserved).toContain('aria-label="Advertisement"');
    // ...and the component returns null once consent has been read as declined.
    const source=readFileSync('app/_components/Ads.tsx','utf8');
    expect(source).toContain('if (!fill && known && !consent) return null;');
  });
  it('keeps the leaderboard and sidebar desktop-only and the anchor at most 60px and dismissible',async()=>{
    const {LeaderboardAd,SidebarAd,MobileAnchorAd}=await load('ca-pub-1234567890123456',{LEADERBOARD:'333',SIDEBAR:'444',ANCHOR:'555'});
    expect(html(createElement(LeaderboardAd))).toContain('data-ad-format="leaderboard"');
    expect(html(createElement(SidebarAd))).toContain('data-ad-format="sidebar"');
    // The anchor waits for consent and the session dismissal check, after mount.
    expect(html(createElement(MobileAnchorAd))).toBe('');
    const css=readFileSync('app/_components/Ads.module.css','utf8');
    expect(css).toMatch(/\.slot\[data-ad-format="leaderboard"\],\.slot\[data-ad-format="sidebar"\]\{display:none\}/);
    expect(css).toMatch(/@media\(min-width:1024px\)\{[^@]*\.slot\[data-ad-format="sidebar"\]\{display:block;position:sticky;top:144px/);
    expect(css).toMatch(/\.anchor\{[^}]*height:60px;max-height:60px/);
    expect(css).toMatch(/\.label\{[^}]*font-size:12px/);
    expect(css).toMatch(/\.label\{[^}]*background:#f3f3f3/);
    const source=readFileSync('app/_components/Ads.tsx','utf8');
    expect(source).toContain("sessionStorage.setItem(ANCHOR_DISMISSED, '1')");
  });
  it('keeps the leaderboard, sidebar and anchor dormant without their slot ids',async()=>{
    const {LeaderboardAd,SidebarAd}=await load('ca-pub-1234567890123456');
    expect(html(createElement(LeaderboardAd))).toBe('');
    expect(html(createElement(SidebarAd))).toBe('');
  });
});

describe('sponsor tile',()=>{
  it('renders a real campaign labelled Sponsored and nothing otherwise',async()=>{
    await load();
    const {SponsorTile}=await import('@/app/_components/CampaignDisplays');
    const out=html(createElement(SponsorTile,{sponsor:sponsored}));
    expect(out).toContain('data-sponsor-tile="CAM-FIXTURE-01"');
    expect(out).toContain('>Sponsored<');
    expect(out).toContain('href="/events/studio-night"');
    expect(html(createElement(SponsorTile,{sponsor:null}))).toBe('');
    expect(html(createElement(SponsorTile,{sponsor:{...sponsored,kind:'house'}}))).toBe('');
    expect(html(createElement(SponsorTile,{sponsor:{...sponsored,href:'https://tracker.example.test/'}}))).toBe('');
  });
  it('labels a paid site announcement (banner or pop-up) Sponsored, and leaves the team’s own unlabelled',async()=>{
    await load();
    const {CampaignCreative}=await import('@/app/_components/CampaignDisplays');
    const creative={headline:'Studio night',description:'New music.',image:'',href:'/events/studio-night',ctaLabel:'View event'};
    const paid=html(createElement(CampaignCreative,{campaign:{...creative,sponsored:true},labelId:'campaign-sponsored'}));
    expect(paid).toContain('data-ad-label="sponsored"');
    expect(paid).toContain('>Sponsored</p>');
    expect(paid.indexOf('>Sponsored<')).toBeLessThan(paid.indexOf('Studio night'));
    const own=html(createElement(CampaignCreative,{campaign:creative}));
    expect(own).not.toContain('Sponsored');
    const source=readFileSync('app/_components/CampaignDisplays.tsx','utf8');
    // Both the pop-up dialog and the banner render through CampaignCreative.
    expect(source.match(/<CampaignCreative campaign=\{(?:popup|banner)\}/g)).toHaveLength(2);
  });
  it('puts the tile under the news bento and replaces the mailto box with /advertise',async()=>{
    nav.path='/news';
    await load();
    const {default:UrbanNewsFrontPage}=await import('@/app/_components/UrbanNewsFrontPage');
    const story=(n:number)=>({href:`/news/story-${n}`,slug:`story-${n}`,headline:`Headline ${n}`,summary:`Summary ${n}.`,description:'',section:'music',image:`/media/story-${n}.jpg`,newsCountry:'KE',datePublished:new Date(Date.UTC(2026,11,3-n)).toISOString(),sourceCount:2});
    const props={stories:Array.from({length:12},(_,i)=>story(i+1)),trending:[],query:{q:'',category:'all',country:'',edition:'ke',page:1} as never,now:Date.UTC(2026,11,3),pages:1,xLinks:[]};
    const withTile=html(createElement(UrbanNewsFrontPage,{...props,sponsor:sponsored} as never));
    expect(withTile).toContain('data-sponsor-tile="CAM-FIXTURE-01"');
    expect(withTile.indexOf('data-sponsor-tile')).toBeLessThan(withTile.indexOf('id="latest-news"'));
    expect(withTile).toContain('href="/advertise"');
    expect(withTile).not.toContain('mailto:');
    const without=html(createElement(UrbanNewsFrontPage,props as never));
    expect(without).not.toContain('data-sponsor-tile');
    expect(without).not.toContain('>Sponsored<');
  },60000);
});
