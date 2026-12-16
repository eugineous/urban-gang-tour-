import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {existsSync} from 'node:fs';
import {catalogueProblems} from '@/lib/i18n/messages';
import {
  TicketPanel,ticketPanelMessages,tierLimit,stepQty,selectionSummary,isSoldOut,lowStock,startingPrice,checkoutHref,
  readHoldExpiry,parseStoredHold,formatHold,holdUrgency,waitlistHref,MAX_TICKETS_PER_ORDER,HOLD_MINUTES,type PanelTier,
} from '@/app/_components/TicketPanel';

const regular:PanelTier={index:0,name:'Regular',price:1500,remaining:120,sellable:true,min:1,max:20};
const vip:PanelTier={index:1,name:'VIP',price:4000,remaining:5,sellable:true,min:1,max:4};
const group:PanelTier={index:2,name:'Group of 4',price:5000,remaining:null,sellable:true,min:4,max:8};
const gone:PanelTier={index:3,name:'Early bird',price:1000,remaining:0,sellable:false,min:1,max:10};
const tiers=[regular,vip,group,gone];

describe('ticket panel arithmetic',()=>{
  it('caps an order at 10 tickets, the tier maximum and the seats left',()=>{
    expect(MAX_TICKETS_PER_ORDER).toBe(10);
    expect(tierLimit(regular)).toBe(10);
    expect(tierLimit(vip)).toBe(4);
    expect(tierLimit({...vip,max:10})).toBe(5);
    expect(tierLimit(group)).toBe(8);
    expect(tierLimit(gone)).toBe(0);
    // Fewer seats left than the per-order minimum cannot be bought.
    expect(tierLimit({...group,remaining:3})).toBe(0);
  });

  it('steps from 0 to the tier minimum, never past the limit, and clears below the minimum',()=>{
    expect(stepQty(0,regular,1)).toBe(1);
    expect(stepQty(1,regular,1)).toBe(2);
    expect(stepQty(10,regular,1)).toBe(10);
    expect(stepQty(1,regular,-1)).toBe(0);
    expect(stepQty(0,group,1)).toBe(4);
    expect(stepQty(4,group,-1)).toBe(0);
    expect(stepQty(5,group,-1)).toBe(4);
    expect(stepQty(0,gone,1)).toBe(0);
  });

  it('sums the selection from the server price, not from any client figure',()=>{
    expect(selectionSummary(tiers,{tier:0,qty:2})).toEqual({count:2,total:3000});
    expect(selectionSummary(tiers,null)).toEqual({count:0,total:0});
    expect(selectionSummary(tiers,{tier:9,qty:2})).toEqual({count:0,total:0});
  });

  it('flags sold-out and low-stock tiers and starts the price at the cheapest buyable tier',()=>{
    expect(isSoldOut(gone)).toBe(true);
    expect(isSoldOut(regular)).toBe(false);
    expect(isSoldOut(group)).toBe(false);
    expect(lowStock(vip)).toBe(5);
    expect(lowStock(regular)).toBeNull();
    expect(lowStock({...regular,remaining:19})).toBe(19);
    expect(lowStock(gone)).toBeNull();
    expect(startingPrice(tiers)).toBe(1500);
    expect(startingPrice([gone])).toBeNull();
  });

  it('hands off to the existing checkout entry with the server tier index',()=>{
    expect(checkoutHref('evt 1',{tier:1,qty:3})).toBe('/checkout?event=evt+1&tier=1&qty=3');
  });

  it('formats the hold countdown and turns it to danger under two minutes',()=>{
    expect(formatHold(10*60_000)).toBe('10:00');
    expect(formatHold(119_000)).toBe('1:59');
    expect(formatHold(-5)).toBe('0:00');
    expect(holdUrgency(120_000)).toBe('warning');
    expect(holdUrgency(119_000)).toBe('danger');
  });

  it('reads an optional hold expiry from the checkout-session reply and rejects malformed ones',()=>{
    const now=Date.parse('2026-12-03T10:00:00Z'),inTen=now+10*60_000;
    expect(readHoldExpiry({ok:true,created:false},now)).toBeNull();
    expect(readHoldExpiry({ok:true,expiresAt:new Date(inTen).toISOString()},now)).toBe(inTen);
    expect(readHoldExpiry({ok:true,expiryTimestamp:inTen},now)).toBe(inTen);
    expect(readHoldExpiry({ok:true,expiryTimestamp:inTen/1000},now)).toBe(inTen);
    expect(readHoldExpiry({ok:true,hold:{holdId:'h',expiresAt:new Date(inTen).toISOString()}},now)).toBe(inTen);
    expect(readHoldExpiry({expiresAt:new Date(now-1).toISOString()},now)).toBeNull();
    expect(readHoldExpiry({expiresAt:now+2*60*60_000},now)).toBeNull();
    expect(readHoldExpiry({expiresAt:'soon'},now)).toBeNull();
    expect(readHoldExpiry(null,now)).toBeNull();
  });

  it('restores a stored hold only for the same event while it is live',()=>{
    const now=1_800_000_000_000,raw=JSON.stringify({eventId:'evt',tier:0,qty:2,expiresAt:now+60_000});
    expect(parseStoredHold(raw,'evt',now)).toEqual({eventId:'evt',tier:0,qty:2,expiresAt:now+60_000});
    expect(parseStoredHold(raw,'other',now)).toBeNull();
    expect(parseStoredHold(raw,'evt',now+60_000)).toBeNull();
    expect(parseStoredHold(JSON.stringify({eventId:'evt',tier:0,qty:11,expiresAt:now+60_000}),'evt',now)).toBeNull();
    expect(parseStoredHold('{bad','evt',now)).toBeNull();
    expect(parseStoredHold(null,'evt',now)).toBeNull();
  });

  it('builds a waitlist mailto without inventing a backend',()=>{
    const href=waitlistHref('Campus Rave','Early bird');
    expect(href.startsWith('mailto:')).toBe(true);
    expect(decodeURIComponent(href)).toContain('Waitlist: Campus Rave - Early bird');
  });

  it('ships complete six-language copy with matching placeholders',()=>{
    expect(catalogueProblems(ticketPanelMessages)).toEqual([]);
  });
});

describe('ticket panel markup',()=>{
  const html=renderToStaticMarkup(createElement(TicketPanel,{eventId:'evt-1',eventSlug:'campus-rave',eventName:'Campus Rave',tiers,dateLine:'Sat 6 Dec · 4:00 PM'}));

  it('renders accessible 56px steppers for every buyable tier',()=>{
    expect(html.match(/aria-label="One fewer ticket"/g)).toHaveLength(3);
    expect(html.match(/aria-label="One more ticket"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Tickets wanted: Regular"');
    expect(html).toContain('Tickets wanted: VIP');
    // Minus starts disabled at 0.
    expect(html).toMatch(/<button[^>]*aria-label="One fewer ticket"[^>]*disabled/);
  });

  it('shows server prices, the low-stock note and the sold-out waitlist link',()=>{
    expect(html).toContain('KES 1,500');expect(html).toContain('KES 4,000');expect(html).toContain('per ticket');
    expect(html).toContain('Only 5 left');expect(html).not.toContain('Only 120 left');
    expect(html).toContain('Sold out');expect(html).toContain('Join waitlist');expect(html).toContain('href="mailto:');
  });

  it('starts with a disabled Select Tickets CTA, a zero summary and the hold note',()=>{
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Select Tickets<\/button>/);
    expect(html).not.toContain('Continue to Checkout');
    expect(html).toContain('href="/ticket-terms">Ticket terms');
    expect(html).toContain('href="/refund-policy">Refund policy');
    // No unconditional hold promise: the Held pill appears only for a real server hold.
    expect(html).toContain('Nothing is charged yet.</p>');expect(html).not.toContain('held for');expect(HOLD_MINUTES).toBe(10);
    expect(html).toContain('<dt>Tickets</dt><dd>0</dd>');
    expect(html).toContain('Sat 6 Dec · 4:00 PM');
    // No booking-fee logic exists, so no fee line is invented.
    expect(html.toLowerCase()).not.toContain('booking fee');
    // No hold yet: no Held pill on first render.
    expect(html).not.toContain('Held ');
  });

  it('renders the mobile bar with the starting price and a Get tickets opener',()=>{
    expect(html).toContain('data-ticket-bar');
    expect(html).toContain('Starting from KES 1,500');
    expect(html).toMatch(/<a[^>]*href="#tickets"[^>]*aria-haspopup="dialog"[^>]*>Get tickets<\/a>/);
  });
});

// Browser contract (spec "Done when"): runs where a Chromium is available (CI).
const executable=['/usr/bin/chromium',process.env.PLAYWRIGHT_CHROMIUM_PATH||''].find(path=>path&&existsSync(path));
describe.skipIf(!executable)('ticket panel in a browser',()=>{
  type Page=import('playwright').Page;type Browser=import('playwright').Browser;
  let browser:Browser,script='',css='';
  const fixtureTiers=JSON.stringify([regular,vip,gone]);
  beforeAll(async()=>{
    const {build}=await import('esbuild');const {chromium}=await import('playwright');
    const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import {createRoot} from 'react-dom/client';
      import {LanguageProvider} from './ui/i18n/LanguageProvider';
      import {TicketPanel} from './app/_components/TicketPanel';
      createRoot(document.getElementById('app')).render(<LanguageProvider><TicketPanel eventId="evt-1" eventSlug="campus-rave" eventName="Campus Rave" tiers={${fixtureTiers}}/></LanguageProvider>);
    `},bundle:true,write:false,outfile:'/tmp/ugt-ticket-panel-fixture.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(builder){
      builder.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'fixture'}));
      builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const usePathname=()=>"/events/campus-rave";'}));
    }}]});
    script=bundle.outputFiles.find(file=>file.path.endsWith('.js'))!.text;
    css=bundle.outputFiles.find(file=>file.path.endsWith('.css'))?.text||'';
    browser=await chromium.launch({executablePath:executable,args:['--no-sandbox','--disable-dev-shm-usage']});
  },30000);
  afterAll(async()=>{await browser?.close()});

  async function open(width:number,session:object):Promise<{page:Page;close:()=>Promise<void>;checkouts:string[]}>{
    const context=await browser.newContext({viewport:{width,height:800},reducedMotion:'reduce'});
    const checkouts:string[]=[];
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(route.request().isNavigationRequest()&&url.pathname==='/checkout'){checkouts.push(url.pathname+url.search);return route.fulfill({contentType:'text/html',body:'<p>Checkout fixture</p>'})}
      if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:script});
      if(url.pathname==='/fixture.css')return route.fulfill({contentType:'text/css',body:css});
      if(url.pathname==='/api/checkout/session')return route.fulfill({json:session});
      if(route.request().isNavigationRequest()&&url.pathname==='/events/campus-rave')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><style>body{margin:0}footer{height:120px}</style><main><div id="app"></div></main><footer id="footer">Footer</footer><script src="/fixture.js"></script>'});
      return route.abort();
    });
    const page=await context.newPage();page.setDefaultTimeout(5000);
    await page.goto('http://127.0.0.1/events/campus-rave');
    return {page,close:()=>context.close(),checkouts};
  }
  // The CTA navigates away; the hold persisted for this event shows on Back.
  async function continueAndReturn(page:Page){
    await page.getByRole('link',{name:'Continue to Checkout'}).click();
    await page.getByText('Checkout fixture').waitFor();
    await page.goBack();
    await page.locator('[data-ticket-panel]').waitFor();
  }

  it('selects two Regular tickets, totals them and hands off with a visible hold',async()=>{
    const expiresAt=Date.now()+10*60_000;
    const {page,close,checkouts}=await open(1280,{ok:true,created:true,expiresAt:new Date(expiresAt).toISOString()});
    try{
      const regularCard=page.locator('li',{hasText:'Regular'});
      await regularCard.getByRole('button',{name:'One more ticket'}).click();
      await regularCard.getByRole('button',{name:'One more ticket'}).click();
      expect(await regularCard.innerText()).toContain('×2');
      expect(await page.locator('dl').innerText()).toContain('KES 3,000');
      const cta=page.getByRole('link',{name:'Continue to Checkout'});
      expect(await cta.getAttribute('href')).toBe('/checkout?event=evt-1&tier=0&qty=2');
      await continueAndReturn(page);
      expect(checkouts).toEqual(['/checkout?event=evt-1&tier=0&qty=2']);
      expect(await page.locator('li',{hasText:'Regular'}).innerText()).toContain('×2');
      const pill=page.locator('[data-urgency]');
      await pill.waitFor();
      expect(await pill.getAttribute('aria-live')).toBe('polite');
      expect(await pill.getAttribute('data-urgency')).toBe('warning');
      expect(await pill.innerText()).toMatch(/Held (9:5\d|10:00)/);
    }finally{await close()}
  },20000);

  it('switches the Held pill to danger under two minutes',async()=>{
    const {page,close}=await open(1280,{ok:true,expiryTimestamp:Date.now()+119_000});
    try{
      const regularCard=page.locator('li',{hasText:'Regular'});
      await regularCard.getByRole('button',{name:'One more ticket'}).click();
      await continueAndReturn(page);
      const pill=page.locator('[data-urgency]');await pill.waitFor();
      expect(await pill.getAttribute('data-urgency')).toBe('danger');
    }finally{await close()}
  },20000);

  it('keeps the 375px bar clear of the footer and opens the panel as a sheet',async()=>{
    const {page,close}=await open(375,{ok:true,created:false});
    try{
      const bar=page.locator('[data-ticket-bar]');
      expect(await bar.isVisible()).toBe(true);
      const metrics=await page.evaluate(()=>({pad:parseFloat(getComputedStyle(document.body).paddingBottom),bar:document.querySelector('[data-ticket-bar]')!.getBoundingClientRect().height,overflow:document.documentElement.scrollWidth>innerWidth+1}));
      expect(metrics.pad).toBeGreaterThanOrEqual(metrics.bar);expect(metrics.overflow).toBe(false);
      await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
      const footerBottom=await page.locator('#footer').evaluate(node=>node.getBoundingClientRect().bottom);
      const barTop=await bar.evaluate(node=>node.getBoundingClientRect().top);
      expect(footerBottom).toBeLessThanOrEqual(barTop+1);
      await bar.getByRole('link',{name:'Get tickets'}).click();
      const dialog=page.getByRole('dialog');
      expect(await dialog.isVisible()).toBe(true);
      await page.keyboard.press('Escape');
      expect(await page.getByRole('dialog').count()).toBe(0);
    }finally{await close()}
  },20000);
});
