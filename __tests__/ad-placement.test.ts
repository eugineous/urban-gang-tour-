import {describe,expect,it} from 'vitest';
import {AD_FORMATS,HOUSE_PROMOTIONS,adFillQueue,adsAllowedOn,campaignAdFill,countWords,pickAdFill,pickSponsorTile,planInArticleAds,planStoryAds,type AdInventory} from '@/lib/shared/ad-placement';
import {campaignAdvertisable,parseCampaign,type CampaignInput} from '@/lib/marketing-campaigns';

const even=(paragraphs:number,words:number)=>Array.from({length:paragraphs},()=>words);
const total=(counts:number[],slots:number[])=>slots.map((slot,i)=>counts.slice(i?slots[i-1]+1:0,slot+1).reduce((a,b)=>a+b,0));

describe('planInArticleAds',()=>{
  it('puts the first slot after paragraph 3 and caps a 1,600-word story at 4 slots',()=>{
    const counts=even(16,100);
    expect(planInArticleAds(counts)).toEqual([2,6,10,14]);
    for(const shape of [even(8,200),even(40,40),even(32,50),even(20,80),even(10,160),even(64,25)]){
      const slots=planInArticleAds(shape);
      expect(shape.reduce((a,b)=>a+b,0)).toBe(1600);
      expect(slots[0]).toBe(2);
      expect(slots.length).toBeLessThanOrEqual(4);
    }
  });
  it('keeps at least ~400 words and 4 paragraphs between slots',()=>{
    const counts=[120,80,60,30,30,30,30,30,30,30,30,30,30,30,30,200,200,200,200,10];
    const slots=planInArticleAds(counts);
    for(let i=1;i<slots.length;i++){
      expect(slots[i]-slots[i-1]).toBeGreaterThanOrEqual(4);
      expect(total(counts,slots)[i]).toBeGreaterThanOrEqual(400);
    }
    expect(slots).toEqual([2,15,19].filter(index=>index<counts.length-1));
  });
  it('never places a slot after the last paragraph',()=>{
    expect(planInArticleAds([100,100,100])).toEqual([]);
    expect(planInArticleAds([100,100,100,100])).toEqual([2]);
    const counts=even(7,400);
    const slots=planInArticleAds(counts);
    expect(slots.every(index=>index<counts.length-1)).toBe(true);
    expect(slots).toEqual([2]);
  });
  it('tolerates empty and malformed counts',()=>{
    expect(planInArticleAds([])).toEqual([]);
    expect(planInArticleAds(undefined as never)).toEqual([]);
    expect(planInArticleAds([Number.NaN,-5,Infinity,300,100])).toEqual([2]);
  });
  it('gives a story under 400 words no slot, however many paragraphs it has',()=>{
    expect(planInArticleAds([Number.NaN,-5,Infinity,100,100])).toEqual([]);
    expect(planInArticleAds(even(4,30))).toEqual([]);
    expect(planInArticleAds(even(8,49))).toEqual([]);
    expect(planInArticleAds(even(4,100))).toEqual([2]);
  });
  it('plans on story text only: subheadings are not paragraphs and never get a slot after them',()=>{
    const words=(n:number)=>Array.from({length:n},(_,i)=>'word'+i).join(' ');
    const body=[words(100),words(100),'## What happened next',words(100),words(100),words(100)];
    // Text paragraphs are body 0,1,3,4,5: the third one is body[3], never the heading at body[2].
    expect(planStoryAds(body)).toEqual([3]);
    expect(planStoryAds(body).some(index=>/^#/.test(body[index]))).toBe(false);
    expect(planStoryAds([words(150),'# Heading','### Another',words(150),words(150)])).toEqual([]);
    const long=Array.from({length:16},(_,i)=>i%4===1?'## Section '+i:words(140));
    const slots=planStoryAds(long);
    expect(slots.length).toBeGreaterThan(0);
    for(const index of slots){expect(long[index]).not.toMatch(/^#/);expect(index).toBeLessThan(long.length-1);}
    expect(planStoryAds(undefined as never)).toEqual([]);
  });
  it('counts words in plain text',()=>{
    expect(countWords('Sauti Sol return to Nairobi’s stage, 2026.')).toBe(7);
    expect(countWords('   ')).toBe(0);
  });
  it('reserves the specified slot sizes',()=>{
    expect(AD_FORMATS.inArticle.minHeight).toBe('calc(250px + 36px)');
    expect(AD_FORMATS.leaderboard).toMatchObject({width:728,height:90,desktopOnly:true});
    expect(AD_FORMATS.sidebar).toMatchObject({width:300,height:600,stickyTop:144,desktopOnly:true});
    expect(AD_FORMATS.anchor.maxHeight).toBeLessThanOrEqual(60);
  });
});

describe('ad route guard',()=>{
  it.each(['/checkout','/checkout/abc','/pay','/pay/success','/tickets/T-1','/my-tickets','/organizer','/organizer/events','/admin','/admin/ops','/cart','/account'])('keeps every slot off %s',path=>{
    expect(adsAllowedOn(path)).toBe(false);
    expect(pickAdFill(0,null,path)).toBeNull();
  });
  it.each(['/','/news','/news/some-story','/events','/advertise'])('allows public reading pages %s',path=>expect(adsAllowedOn(path)).toBe(true));
  it('rejects missing or protocol-relative paths',()=>{expect(adsAllowedOn(null)).toBe(false);expect(adsAllowedOn('//evil.test')).toBe(false);});
});

const campaign={id:'CAM-FIXTURE-01',headline:'Studio night',description:'An evening of new music.',image:'',href:'/events/studio-night',ctaLabel:'View event',targets:['*'],status:'live' as const,startsAt:null,endsAt:null,priority:5,sponsored:true};

describe('fills are real or absent',()=>{
  it('labels only paid campaigns Sponsored; the team’s own campaigns are house fills',()=>{
    const own={...campaign,sponsored:undefined};
    expect(campaignAdFill(own,'/news')).toMatchObject({kind:'house',id:'CAM-FIXTURE-01'});
    expect(campaignAdFill({...campaign,sponsored:false},'/news')?.kind).toBe('house');
    expect(pickSponsorTile({sponsored:[campaignAdFill(own,'/news')!],events:[]},'/news')).toBeNull();
  });
  it('labels only real live campaigns as sponsored and never betting brands',()=>{
    expect(campaignAdFill(campaign,'/news')).toMatchObject({kind:'sponsored',id:'CAM-FIXTURE-01',href:'/events/studio-night'});
    expect(campaignAdFill({...campaign,status:'paused'} as never,'/news')).toBeNull();
    expect(campaignAdFill({...campaign,targets:['/shop']},'/news')).toBeNull();
    expect(campaignAdFill({...campaign,endsAt:'2020-01-01T00:00:00.000Z'},'/news')).toBeNull();
    expect(campaignAdFill(campaign,'/checkout')).toBeNull();
    for(const headline of ['Tushinde Bingo weekend','Bet on the derby','SportPesa odds boost','Casino night','Win the jackpot'])expect(campaignAdFill({...campaign,headline},'/news')).toBeNull();
    expect(campaignAdFill({...campaign,href:'/promo/betika-offer'},'/news')).toBeNull();
  });
  it('rejects gambling campaigns at the admin schema too, without blocking ordinary words',()=>{
    const valid:CampaignInput={name:'Fixture',headline:'Tour drop',description:'Official merchandise.',format:'banner',kind:'announcement',status:'live',image:'',href:'/shop',ctaLabel:'Shop',startsAt:null,endsAt:null,targets:['*'],priority:10,cooldownHours:24,delaySeconds:5,promoId:null};
    expect(parseCampaign(valid)).toEqual(valid);
    expect(parseCampaign({...valid,headline:'Betway night'})).toBeNull();
    expect(parseCampaign({...valid,name:'Tushinde partnership'})).toBeNull();
    for(const text of ['The best of Nairobi','Alphabet soup','Better together','Mshikaji tour','Mchezaji bora awards','Team sports day','Fan duel: who knows the lyrics','Kibwingi school tour'])expect(campaignAdvertisable({headline:text})).toBe(true);
    expect(parseCampaign({...valid,sponsored:true})).toEqual({...valid,sponsored:true});
    expect(parseCampaign({...valid,sponsored:'yes'})).toBeNull();
  });
  it('catches split, punctuated, look-alike and digit-swapped betting brand names',()=>{
    for(const text of ['Sport-Pesa weekend','sport pesa odds','S.portpesa','B.etika promo','Bet ika','Odi-bets','1x-bet','Bet 365','Betway.','Spоrtpesa','Ѕportpesa night','B3tika','Sp0rtpesa','Shabiki Bet','Premier-Bet'])expect(campaignAdvertisable({headline:text}),text).toBe(false);
    expect(campaignAdvertisable({description:'Join us — s p o r t p e s a'})).toBe(false);
    expect(campaignAdvertisable({href:'/promo/sport-pesa'})).toBe(false);
    // Owned image paths are not digit-folded, so a random file name cannot trip the filter.
    expect(campaignAdvertisable({image:'/media/campaigns/dafabe7c0ffee.webp'})).toBe(true);
  });
  it('orders sponsored, then events, then house promotions, never promoting the current page or repeating',()=>{
    const inventory:AdInventory={sponsored:[campaignAdFill(campaign,'/news')!],events:[{kind:'house',id:'event-a',headline:'Show A',description:'',href:'/events/a',ctaLabel:'View tickets',image:''}]};
    const queue=adFillQueue(inventory,'/news/story');
    expect(queue.map(fill=>fill.id)).toEqual(['CAM-FIXTURE-01','event-a',...HOUSE_PROMOTIONS.map(fill=>fill.id)]);
    expect(pickAdFill(0,inventory,'/news/story')?.kind).toBe('sponsored');
    expect(pickAdFill(1,inventory,'/news/story')?.id).toBe('event-a');
    expect(adFillQueue(null,'/events').some(fill=>fill.href==='/events')).toBe(false);
    expect(adFillQueue(null,'/app').some(fill=>fill.href==='/app')).toBe(false);
    expect(new Set(queue.map(fill=>fill.id)).size).toBe(queue.length);
  });
  it('collapses a slot when nothing real is left',()=>{
    const house=adFillQueue(null,'/news/story').length;
    expect(pickAdFill(house,null,'/news/story')).toBeNull();
    expect(pickAdFill(-1,null,'/news/story')).toBeNull();
    expect(pickAdFill(1.5,null,'/news/story')).toBeNull();
  });
  it('house promotions point at real site pages and carry no prices, numbers or third parties',()=>{
    for(const fill of HOUSE_PROMOTIONS){
      expect(fill.kind).toBe('house');
      expect(fill.href).toMatch(/^\/(?:events|app|shop|#home-subscribe)$/);
      expect(`${fill.headline} ${fill.description}`).not.toMatch(/\d|KES|Ksh|\$|readers|visitors|views/i);
    }
  });
  it('shows a sponsor tile only for a real sponsored campaign',()=>{
    expect(pickSponsorTile({sponsored:[],events:[]},'/news')).toBeNull();
    expect(pickSponsorTile(null,'/news')).toBeNull();
    const fill=campaignAdFill(campaign,'/news')!;
    expect(pickSponsorTile({sponsored:[fill],events:[]},'/news')).toBe(fill);
    expect(pickSponsorTile({sponsored:[fill],events:[]},'/checkout')).toBeNull();
    expect(pickSponsorTile({sponsored:[fill],events:[]},'/events/studio-night')).toBeNull();
  });
});
