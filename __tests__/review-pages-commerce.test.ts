import {Children,isValidElement,type ReactElement,type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';

type State={values:unknown[];refs:Array<{current:unknown}>;effects:Array<()=>void|(()=>void)>};
const hooks=vi.hoisted(()=>({active:null as State|null,index:0,refIndex:0}));
vi.mock('react',async original=>{
 const actual=await original<typeof import('react')>();
 return {...actual,
  useState:(initial:unknown)=>{
   if(!hooks.active)return actual.useState(initial);
   const state=hooks.active,index=hooks.index++;
   if(!(index in state.values))state.values[index]=typeof initial==='function'?initial():initial;
   return [state.values[index],(value:unknown)=>{state.values[index]=typeof value==='function'?value(state.values[index]):value}];
  },
  useRef:(initial:unknown)=>{if(!hooks.active)return actual.useRef(initial);const state=hooks.active,index=hooks.refIndex++;return state.refs[index]??(state.refs[index]={current:initial});},
  useEffect:(effect:()=>void|(()=>void))=>{if(!hooks.active)return actual.useEffect(effect);hooks.active.effects.push(effect);},
  useContext:(context:Parameters<typeof actual.useContext>[0])=>hooks.active?{locale:'en'}:actual.useContext(context),
 };
});
import {LiveCommerce} from '@/app/_components/LiveCommerce';
import {PAYSTACK_ATTEMPT_KEY,rememberPaystackOrder} from '@/lib/client/paystack-checkout-attempt';
import {CHECKOUT_ATTEMPT_KEY} from '@/lib/client/checkout-attempt';

type Props={children?:ReactNode;onSubmit?:(event:{preventDefault:()=>void})=>Promise<void>;onChange?:(event:{target:{value:string}})=>void;value?:string;name?:string;href?:string;[key:string]:unknown};
function nodes(node:ReactNode):ReactElement<Props>[] {
 const found:ReactElement<Props>[]=[];
 Children.forEach(node,child=>{if(isValidElement<Props>(child)){
  found.push(child,...nodes(child.props.children));
  const values=child.props.values;
  if(values&&typeof values==='object')for(const value of Object.values(values))if(isValidElement(value))found.push(...nodes(value));
 }});
 return found;
}
function render(state:State,component:()=>ReactNode){hooks.active=state;hooks.index=0;hooks.refIndex=0;state.effects=[];try{return component()}finally{hooks.active=null}}
const state=():State=>({values:[],refs:[],effects:[]});
const product={id:'cb-fixture',name:'Fixture merchandise',price:3500,made_to_order:true,stock:null,variants:[{label:'Black / M',priceAdjustment:0,stock:null}]};
const items=[{id:'cb-fixture',qty:1,variant:'Black / M'}];
const key='a'.repeat(32),url='https://checkout.paystack.com/recover_fixture';
let data:Map<string,string>,sessionData:Map<string,string>,events:EventTarget;
let writes:Array<{name:string;value:string}>;
let requests:Array<{path:string;body:Record<string,unknown>|null}>;
let replies:Record<string,()=>Promise<Response>>;
const assign=vi.fn();
const response=(body:object,status=200)=>new Response(JSON.stringify(body),{status});
beforeEach(()=>{
 data=new Map([['ugt-live-cart-v1',JSON.stringify(items)]]);sessionData=new Map();requests=[];writes=[];events=new EventTarget();assign.mockReset();
 const storage=(values:Map<string,string>)=>({getItem:(name:string)=>values.get(name)||null,setItem:(name:string,value:string)=>{if(values===data)writes.push({name,value});values.set(name,value)},removeItem:(name:string)=>values.delete(name)});
 vi.stubGlobal('localStorage',storage(data));vi.stubGlobal('sessionStorage',storage(sessionData));
 vi.stubGlobal('window',{location:{assign},addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events)});
 vi.stubGlobal('location',{search:''});
 const documentEvents=new EventTarget();
 vi.stubGlobal('document',{hidden:false,addEventListener:documentEvents.addEventListener.bind(documentEvents),removeEventListener:documentEvents.removeEventListener.bind(documentEvents)});
 vi.stubGlobal('requestAnimationFrame',(callback:FrameRequestCallback)=>{callback(0);return 0});
 replies={
  '/api/site-data/products':async()=>response({ok:true,products:[product]}),
  '/api/site-data/events':async()=>response({ok:true,events:[{id:'EVT-FIXTURE',name:'Fixture event',sellable:true,tiers:[{name:'Standard',price:900,sellable:true}]}]}),
  '/api/checkout/fulfillment':async()=>response({pickup:{enabled:true,fee:0,location:'Fixture pickup'},delivery:{enabled:false,fee:null},payments:{mpesa:true,card:true}}),
  '/api/checkout/session':async()=>response({ok:true,created:false}),
  '/api/checkout/recovery':async()=>response({error:'attempt_not_found'},404),
  '/api/paystack/checkout':async()=>response({ok:true,id:'ORD-CARD',orderId:'ORD-CARD',total:3500,attemptState:'ready',authorizationUrl:url}),
 };
 // No request may leave this test: unexpected paths fail closed.
 vi.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{
  requests.push({path,body:init?.body?JSON.parse(String(init.body)):null});
  if(!replies[path])throw Error('Unexpected network path: '+path);
  return replies[path]();
 });
});
afterEach(()=>{hooks.active=null;vi.unstubAllGlobals()});

async function checkout(eventId?:string,view:'shop'|'cart'|'checkout'='checkout'){
 const shell=state(),client=state();
 let shellTree=render(shell,()=>LiveCommerce({view,eventId}));
 for(const effect of shell.effects)effect();
 shellTree=render(shell,()=>LiveCommerce({view,eventId}));
 const child=nodes(shellTree).find(node=>typeof node.type==='function'&&node.type.name==='CommerceClient')!;
 const component=()=> (child.type as (props:Props)=>ReactNode)(child.props);
 let tree=render(client,component);
 const cleanup=client.effects.map(effect=>effect());
 await vi.waitFor(()=>{tree=render(client,component);expect(renderToStaticMarkup(tree)).not.toContain('Loading the live catalogue')});
 function rerender(){tree=render(client,component);return tree}
 function method(value:string){
  const tile=nodes(tree).find(node=>node.type==='input'&&node.props.name==='paymentMethod'&&node.props.value===value)!;
  tile.props.onChange!({target:{value}});rerender();
 }
 async function submit(){await nodes(tree).find(node=>node.type==='form')!.props.onSubmit!({preventDefault:()=>{}});rerender()}
 return {method,submit,rerender,html:()=>renderToStaticMarkup(tree),tree:()=>tree,cleanup:()=>cleanup.forEach(stop=>{if(typeof stop==='function')stop()})};
}

// Review fixes #2 (abandoned Paystack attempt vs a changed cart) and #19 (grid default size).
import {PAYSTACK_REQUEST_KEY,paystackRequestFingerprint,rememberPaystackRequest,savedPaystackRequest} from '@/app/_components/LiveCommerce';
const saveRequest=async(request:unknown)=>data.set(PAYSTACK_REQUEST_KEY,JSON.stringify({key,req:await paystackRequestFingerprint(request)}));
const paystackStarted=()=>requests.some(request=>request.path==='/api/paystack/checkout'||request.path==='/api/stripe/checkout');

it('fingerprints a purchase canonically and records it once per key',async()=>{
 const a=await paystackRequestFingerprint({items,fulfillment:{method:'pickup'},promoCode:undefined});
 expect(a).toMatch(/^[a-f0-9]{64}$/);
 expect(await paystackRequestFingerprint({fulfillment:{method:'pickup'},items})).toBe(a);
 expect(await paystackRequestFingerprint({items:[{...items[0],qty:2}],fulfillment:{method:'pickup'}})).not.toBe(a);
 rememberPaystackRequest(key,a);rememberPaystackRequest(key,'b'.repeat(64));expect(savedPaystackRequest(key)).toBe(a);
 expect(savedPaystackRequest('c'.repeat(32))).toBeUndefined();
});
it('records the submitted purchase with a fresh key',async()=>{
 const page=await checkout();page.method('card');await page.submit();
 const submitted=requests.find(request=>request.path==='/api/paystack/checkout')!;
 expect(JSON.parse(data.get(PAYSTACK_REQUEST_KEY)!)).toEqual({key:submitted.body!.idempotencyKey,req:await paystackRequestFingerprint({items,fulfillment:{method:'pickup'}})});
 page.cleanup();
});
it('does not silently send a changed cart to the earlier unfinished Paystack page',async()=>{
 rememberPaystackOrder(key,'ORD-CARD','ready');await saveRequest({items:[{id:'cb-fixture',qty:3,variant:'Black / M'}],fulfillment:{method:'pickup'}});
 replies['/api/checkout/recovery']=async()=>response({ok:true,id:'ORD-CARD',total:10500,attemptState:'ready',paymentStatus:'pending',authorizationUrl:url});
 const page=await checkout();page.method('card');await page.submit();
 expect(assign).not.toHaveBeenCalled();expect(paystackStarted()).toBe(false);
 const html=page.html();
 expect(html).toContain('data-held-payment="ORD-CARD"');expect(html).toContain('href="'+url+'"');expect(html).toContain('KES');
 expect(html).toContain('Check your saved payment');
 expect(JSON.parse(data.get(PAYSTACK_ATTEMPT_KEY)!)).toEqual({key,orderId:'ORD-CARD',state:'ready'});
 page.cleanup();
});
it('resumes the same unfinished order when the cart is unchanged',async()=>{
 rememberPaystackOrder(key,'ORD-CARD','ready');await saveRequest({items,fulfillment:{method:'pickup'}});
 replies['/api/checkout/recovery']=async()=>response({ok:true,id:'ORD-CARD',total:3500,attemptState:'ready',paymentStatus:'pending',authorizationUrl:url});
 const page=await checkout();page.method('card');await page.submit();
 expect(assign).toHaveBeenCalledWith(url);expect(paystackStarted()).toBe(false);page.cleanup();
});
it('still opens the status page for a terminal earlier order even when the cart changed',async()=>{
 rememberPaystackOrder(key,'ORD-CARD','ready');await saveRequest({items:[],fulfillment:{method:'delivery'}});
 replies['/api/checkout/recovery']=async()=>response({ok:true,id:'ORD-CARD',total:3500,attemptState:'ready',paymentStatus:'paid'});
 const page=await checkout();page.method('card');await page.submit();
 expect(assign).toHaveBeenCalledWith('/pay/success?ref=ORD-CARD');expect(paystackStarted()).toBe(false);page.cleanup();
});
it('requires an explicit choice before adding a multi-variant product',async()=>{
 const multi={...product,variants:[{label:'Black / XS',priceAdjustment:0,stock:0},{label:'Black / M',priceAdjustment:0,stock:null},{label:'Black / 2XL',priceAdjustment:0,stock:null}]};
 replies['/api/site-data/products']=async()=>response({ok:true,products:[multi]});
 data.set('ugt-live-cart-v1','[]');
 const page=await checkout(undefined,'shop');
 const grid=()=>nodes(page.tree()).find(node=>typeof node.type==='function'&&node.type.name==='ShopCatalogueView')!;
 // Never undefined for a product with options: an undefined value would leave the select uncontrolled.
 expect((grid().props.variationFor as (p:unknown)=>unknown)(multi)).toBe('');
 (grid().props.onAdd as (p:unknown)=>void)(multi);page.rerender();
 expect(JSON.parse(data.get('ugt-live-cart-v1')!)).toEqual([]);
 (grid().props.onVariation as (id:string,value:string)=>void)('cb-fixture','Black / M');page.rerender();
 (grid().props.onAdd as (p:unknown)=>void)(multi);page.rerender();
 expect(JSON.parse(data.get('ugt-live-cart-v1')!)).toEqual([{id:'cb-fixture',qty:1,variant:'Black / M'}]);
 (grid().props.onVariation as (id:string,value:string)=>void)('cb-fixture','Black / 2XL');page.rerender();
 expect((grid().props.variationFor as (p:unknown)=>unknown)(multi)).toBe('Black / 2XL');
 (grid().props.onAdd as (p:unknown)=>void)(multi);page.rerender();
 expect(JSON.parse(data.get('ugt-live-cart-v1')!)).toEqual([{id:'cb-fixture',qty:1,variant:'Black / M'},{id:'cb-fixture',qty:1,variant:'Black / 2XL'}]);
 page.cleanup();
});

it.each(['new','recovered'])('requires confirmation of a changed %s Paystack total before redirecting',async mode=>{
 if(mode==='recovered'){
  rememberPaystackOrder(key,'ORD-CARD','ready');
  await saveRequest({items,fulfillment:{method:'pickup'}});
 }
 replies[mode==='new'?'/api/paystack/checkout':'/api/checkout/recovery']=async()=>response({ok:true,id:'ORD-CARD',total:4100,attemptState:'ready',paymentStatus:'pending',authorizationUrl:url});
 const page=await checkout();page.method('card');await page.submit();
 expect(assign).not.toHaveBeenCalled();
 expect(page.html()).toContain('The order total differs');
 expect(page.html()).toContain('Continue to Paystack · KES 4,100');
 expect(page.html()).toContain('href="'+url+'"');
 expect(JSON.parse(data.get('ugt-live-cart-v1')!)).toEqual(items);
 expect(paystackStarted()).toBe(mode==='new');
 page.cleanup();
});
it.each(['not a URL','https://example.org/pay','https://checkout.paystack.com.other.test/pay'])('keeps an invalid recovered link on order status (%s)',async authorizationUrl=>{
 rememberPaystackOrder(key,'ORD-CARD','ready');
 await saveRequest({items,fulfillment:{method:'pickup'}});
 replies['/api/checkout/recovery']=async()=>response({ok:true,id:'ORD-CARD',total:3500,attemptState:'ready',paymentStatus:'pending',authorizationUrl});
 const page=await checkout();page.method('card');await page.submit();
 expect(assign).toHaveBeenCalledWith('/pay/success?ref=ORD-CARD');
 expect(paystackStarted()).toBe(false);page.cleanup();
});
