import {beforeEach,describe,expect,it,vi} from 'vitest';
const s=vi.hoisted(()=>({
 issue:null as any,purchase:null as any,prepared:[] as any[],inits:[] as any[],recorded:[] as any[],objects:new Map<string,any>(),published:[] as any[],
 attempt:null as any,
}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:vi.fn(async()=>[]),qSchema:vi.fn(async()=>{}),db:()=>null}));
vi.mock('@/lib/server/checkout-fulfillment',async()=>({...await vi.importActual<any>('@/lib/server/checkout-fulfillment'),ensureCheckoutFulfillmentSchema:async()=>{}}));
vi.mock('@/lib/server/customer-account',()=>({ensureCustomerAccountSchema:async()=>{},validatedCurrentBuyer:async()=>null}));
vi.mock('@/lib/server/checkout-session',()=>({checkoutPrincipal:(req:Request)=>req.headers.get('cookie')?.includes('ugt_checkout=ok')?'checkout:'+'a'.repeat(64):null}));
vi.mock('@/lib/server/paystack',()=>({paystackConfigured:()=>true,paystackInit:async(p:any)=>{s.inits.push(p);return {ok:true,url:'https://checkout.paystack.com/abc123'}},paystackVerify:async()=>({ok:false})}));
vi.mock('@/lib/server/paystack-attempts',async()=>{
 const actual=await vi.importActual<any>('@/lib/server/paystack-attempts');
 return {...actual,
  recoverPaystackAttempt:async()=>s.attempt,
  savedPaystackPurchase:async()=>({total:s.attempt?.total,items:[],context:{}}),
  preparePaystackAttempt:async(_i:any,order:any)=>{s.prepared.push(order);s.attempt={id:'att-1',orderId:order.id,total:order.total,state:'prepared'};return {attempt:s.attempt,created:true}},
  claimPaystackInitiation:async()=>({attempt:{...s.attempt,state:'initiating'},nonce:'n'}),
  recordPaystackAuthorization:async()=>true,markPaystackInitiationUnknown:async()=>true};
});
vi.mock('@/lib/server/magazine/store',()=>({
 ensureMagazineSchema:async()=>{},getIssue:async()=>s.issue,recordPurchase:async(...a:any[])=>{s.recorded.push(a)},
 purchaseForOrder:async()=>s.purchase,
}));
vi.mock('@/lib/server/magazine/storage',async()=>({...await vi.importActual<any>('@/lib/server/magazine/storage'),getMagazineObject:async(key:string)=>s.objects.get(key)??null}));
vi.mock('@/lib/server/magazine/public',()=>({publishedIssue:async(id:string)=>s.published.find(i=>i.id===id)??null}));
vi.mock('@/lib/server/receipt-access',()=>({accessibleReceiptOrder:async(_r:Request,id:string)=>/^ORD-[A-Z0-9]+[A-F0-9]{24}$/.test(id)?{id}:null}));
vi.mock('@/lib/server/magazine/access',async()=>({...await vi.importActual<any>('@/lib/server/magazine/access'),deliverMagazinePurchase:async()=>'skipped'}));
import {POST as checkout} from '@/app/api/magazine/checkout/route';
import {POST as linkRoute} from '@/app/api/magazine/download-link/route';
import {GET as download} from '@/app/api/magazine/download/route';
import {GET as slide} from '@/app/api/magazine/[issue]/slides/[n]/route';
import {parseMagazineCheckout} from '@/lib/server/magazine/checkout';
import {signDownload,verifyDownload} from '@/lib/server/magazine/access';
import {mediaKey,validMediaKey} from '@/lib/server/media';
import {magazineObjectKey} from '@/lib/server/magazine/storage';
import {SLIDE_HEIGHT,SLIDE_WIDTH,jpegSize,slideProblem} from '@/lib/shared/magazine';
import {jpegSize as scriptJpegSize} from '../scripts/magazine/render-jpeg.mjs';

const ORIGIN='https://urbangangtour.co.ke';
const ORDER='ORD-MABC'+'0123456789ABCDEF01234567';
const KEY='k'.repeat(40);
const post=(path:string,body:unknown,headers:Record<string,string>={})=>new Request(ORIGIN+path,{method:'POST',headers:{origin:ORIGIN,'content-type':'application/json',cookie:'ugt_checkout=ok',...headers},body:JSON.stringify(body)});
const published={id:'2026-11',title:'Urban News Magazine: November 2026',status:'published',priceKes:350,pdfKey:'magazine-private/2026-11/issue-'+'c'.repeat(32)+'.pdf',slides:[{n:1,key:'magazine-private/2026-11/slide-01-'+'d'.repeat(32)+'.jpg',bytes:10}]};
beforeEach(()=>{s.issue=published;s.purchase=null;s.prepared=[];s.inits=[];s.recorded=[];s.attempt=null;s.objects.clear();s.published=[]});

describe('magazine checkout prices on the server',()=>{
 it('rejects any browser price or unknown field instead of dropping it',()=>{
  const base={issueId:'2026-11',email:'reader@example.com',idempotencyKey:KEY};
  expect(()=>parseMagazineCheckout({...base,priceKes:1})).toThrow('unexpected_field:priceKes');
  expect(()=>parseMagazineCheckout({...base,total:1})).toThrow('unexpected_field:total');
  expect(()=>parseMagazineCheckout({...base,issueId:'2026-13'})).toThrow('invalid_issue');
  expect(()=>parseMagazineCheckout({...base,email:'nope'})).toThrow('invalid_email');
  expect(parseMagazineCheckout(base)).toMatchObject({issueId:'2026-11',email:'reader@example.com'});
 });
 it('charges the issue record price and links the order to the issue',async()=>{
  const response=await checkout(post('/api/magazine/checkout',{issueId:'2026-11',email:'reader@example.com',idempotencyKey:KEY}));
  expect(response.status).toBe(200);
  const data=await response.json();
  expect(data).toMatchObject({ok:true,total:350,attemptState:'ready',authorizationUrl:'https://checkout.paystack.com/abc123'});
  expect(s.prepared[0]).toMatchObject({total:350,items:[{id:'digital:magazine:2026-11',qty:1,unit:350}],fulfillment:null});
  expect(s.prepared[0].id).toMatch(/^ORD-[A-Z0-9]+[A-F0-9]{24}$/);
  expect(s.inits[0]).toMatchObject({amountKes:350,reference:s.prepared[0].id,email:'reader@example.com'});
  expect(s.inits[0].callbackUrl).toBe('https://urbangangtour.co.ke/magazine/success?ref='+s.prepared[0].id);
  expect(s.recorded[0]).toEqual([s.prepared[0].id,'2026-11',350]);
 });
 it('replays a retry onto the same order without preparing a second one',async()=>{
  s.attempt={id:'att-1',orderId:ORDER,total:350,state:'ready',authorizationUrl:'https://checkout.paystack.com/abc123'};
  const response=await checkout(post('/api/magazine/checkout',{issueId:'2026-11',email:'reader@example.com',idempotencyKey:KEY}));
  expect(await response.json()).toMatchObject({orderId:ORDER,total:350});
  expect(s.prepared).toHaveLength(0);expect(s.inits).toHaveLength(0);
 });
 it('refuses unpublished issues, cross-site posts and missing checkout sessions',async()=>{
  s.issue={...published,status:'unpublished'};
  expect((await checkout(post('/api/magazine/checkout',{issueId:'2026-11',email:'reader@example.com',idempotencyKey:KEY}))).status).toBe(404);
  expect((await checkout(post('/api/magazine/checkout',{issueId:'2026-11',email:'reader@example.com',idempotencyKey:KEY},{origin:'https://evil.example'}))).status).toBe(403);
  expect((await checkout(post('/api/magazine/checkout',{issueId:'2026-11',email:'reader@example.com',idempotencyKey:KEY},{cookie:''}))).status).toBe(428);
 });
});

describe('paid download',()=>{
 it('issues a link only for a paid order',async()=>{
  s.purchase={orderId:ORDER,issueId:'2026-11',title:'T',pdfKey:published.pdfKey,status:'pending',email:'',paid:false,emailed:false,paidAt:null};
  const pending=await linkRoute(post('/api/magazine/download-link',{orderId:ORDER}));
  expect(pending.status).toBe(202);expect(await pending.json()).toEqual({ok:true,state:'pending'});
  s.purchase={...s.purchase,status:'refunded'};
  expect((await linkRoute(post('/api/magazine/download-link',{orderId:ORDER}))).status).toBe(409);
  s.purchase={...s.purchase,status:'paid',paid:true};
  const ready=await linkRoute(post('/api/magazine/download-link',{orderId:ORDER}));
  expect(ready.status).toBe(200);
  const data=await ready.json();
  expect(data.url).toMatch(/^\/api\/magazine\/download\?token=/);
  expect(Date.parse(data.expiresAt)-Date.now()).toBeLessThanOrEqual(15*60_000);
  expect(JSON.stringify(data)).not.toContain('magazine-private');
 });
 it('needs the order capability and a strict body',async()=>{
  expect((await linkRoute(post('/api/magazine/download-link',{orderId:'ORD-LEGACY1'}))).status).toBe(404);
  expect((await linkRoute(post('/api/magazine/download-link',{orderId:ORDER,email:'x'}))).status).toBe(400);
 });
 it('streams the PDF only for a valid unexpired token on a still-paid order',async()=>{
  s.objects.set(published.pdfKey,{bytes:new TextEncoder().encode('%PDF-1.7 fixture').buffer,contentType:'application/pdf'});
  s.purchase={orderId:ORDER,issueId:'2026-11',title:'T',pdfKey:published.pdfKey,status:'paid',email:'',paid:true,emailed:true,paidAt:''};
  const {token}=signDownload(ORDER,'2026-11');
  const ok=await download(new Request(ORIGIN+'/api/magazine/download?token='+encodeURIComponent(token)));
  expect(ok.status).toBe(200);expect(ok.headers.get('Content-Type')).toBe('application/pdf');
  expect(ok.headers.get('Content-Disposition')).toContain('attachment');expect(ok.headers.get('Cache-Control')).toBe('private, no-store');
  expect((await download(new Request(ORIGIN+'/api/magazine/download'))).status).toBe(403);
  expect((await download(new Request(ORIGIN+'/api/magazine/download?token='+encodeURIComponent(token.slice(0,-2)+'xx')))).status).toBe(403);
  const expired=signDownload(ORDER,'2026-11',60_000,Date.now()-10*60_000).token;
  expect(verifyDownload(expired)).toBeNull();
  expect((await download(new Request(ORIGIN+'/api/magazine/download?token='+encodeURIComponent(expired)))).status).toBe(403);
  s.purchase={...s.purchase,status:'refunded',paid:false};
  expect((await download(new Request(ORIGIN+'/api/magazine/download?token='+encodeURIComponent(token)))).status).toBe(403);
  const other=signDownload(ORDER,'2026-10').token;s.purchase={...s.purchase,status:'paid',paid:true};
  expect((await download(new Request(ORIGIN+'/api/magazine/download?token='+encodeURIComponent(other)))).status).toBe(403);
 });
 it('keeps the PDF off every public path',async()=>{
  const key=magazineObjectKey('2026-11','pdf',new Uint8Array([1,2,3]));
  expect(key.startsWith('magazine-private/2026-11/')).toBe(true);
  expect(validMediaKey(key)).toBe(false);
  expect(mediaKey('/media/'+key)).toBeNull();
  // Slides are public only for a published issue; slide numbers cannot reach the PDF key.
  expect((await slide(new Request(ORIGIN+'/api/magazine/2026-11/slides/1'),{params:Promise.resolve({issue:'2026-11',n:'1'})})).status).toBe(404);
  s.published=[published];s.objects.set(published.slides[0].key,{bytes:new Uint8Array([0xff,0xd8]).buffer,contentType:'image/jpeg'});s.objects.set(published.pdfKey,{bytes:new Uint8Array([1]).buffer,contentType:'application/pdf'});
  expect((await slide(new Request(ORIGIN+'/api/magazine/2026-11/slides/1'),{params:Promise.resolve({issue:'2026-11',n:'1'})})).status).toBe(200);
  expect((await slide(new Request(ORIGIN+'/api/magazine/2026-11/slides/0'),{params:Promise.resolve({issue:'2026-11',n:'0'})})).status).toBe(404);
  expect((await slide(new Request(ORIGIN+'/api/magazine/2026-11/slides/2'),{params:Promise.resolve({issue:'2026-11',n:'2'})})).status).toBe(404);
 });
});

function jpeg(width:number,height:number,pad=0){
 const app0=[0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46,0x00,1,1,0,0,1,0,1,0,0];
 const sof=[0xff,0xc0,0x00,0x11,0x08,height>>8,height&255,width>>8,width&255,0x03,1,0x22,0,2,0x11,1,3,0x11,1];
 return new Uint8Array([0xff,0xd8,...app0,...sof,...new Array(pad).fill(0),0xff,0xd9]);
}
describe('carousel slide sizes',()=>{
 it('accepts only 1080x1350 JPEGs under 400 KB',()=>{
  expect(jpegSize(jpeg(SLIDE_WIDTH,SLIDE_HEIGHT))).toEqual({width:1080,height:1350});
  expect(slideProblem(jpeg(1080,1350))).toBeNull();
  expect(slideProblem(jpeg(1080,1080))).toBe('wrong_size');
  expect(slideProblem(jpeg(1080,1350,400*1024))).toBe('too_large');
  expect(slideProblem(new Uint8Array([0x89,0x50,0x4e,0x47,0,0,0,0,0,0,0,0]))).toBe('not_jpeg');
 });
 it('the render script measures slides exactly like the server',()=>{
  for(const bytes of [jpeg(1080,1350),jpeg(1350,1080),new Uint8Array([1,2,3,4])])expect(scriptJpegSize(bytes)).toEqual(jpegSize(bytes));
 });
});
