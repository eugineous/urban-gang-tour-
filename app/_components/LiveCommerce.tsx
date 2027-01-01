'use client';
import {resumeInlinePaystack} from '@/lib/client/paystack-inline';
import {MessageText} from '@/ui/i18n/MessageText';
import {useMessages,useInterfaceLanguage} from '@/ui/i18n/LanguageProvider';
import {commerceMessages,checkoutIssueCodes,type CommerceIssue} from '@/ui/i18n/catalogues/commerce';
import {formatKes} from '@/lib/i18n/format';
import {readReferralCode,clearAffiliateReferral} from '@/lib/client/affiliate-referral';
import {readLiveCart,addCartItem,LIVE_CART_KEY,subscribeLiveCart,type CartItem} from '@/lib/client/live-cart';
import {startTransition,useEffect,useRef,useState} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {normalizePrintableName,PRINTABLE_NAME_MAX_LENGTH} from '@/lib/shared/merch-personalization';
import styles from './Commerce.module.css';
import {readCheckoutAttempt,rememberCheckoutOrder,CHECKOUT_ATTEMPT_KEY} from '@/lib/client/checkout-attempt';
import {paystackCheckoutAttempt,readPaystackAttempt,rememberPaystackOrder,normalizeKenyanMobile,readHoldExpiry,readSavedCheckoutDetails,saveCheckoutDetails} from '@/lib/client/paystack-checkout-attempt';
import {paymentPresentation} from '@/lib/client/payment-presentation';
import LanguageChooser from './LanguageChooser';
import {buildShopCatalogue,filterShopCatalogue,type LiveShopProduct} from '@/lib/shop-discovery';
import {getOfficialMerchImage,getOfficialMerchProduct,isRetiredColorBlastProduct,merchVariantColour} from '@/data/official-merch';
import {findFanMerch} from '@/data/fan-merch';
import ShopCatalogueView,{ShopIntro,ShopCategoryIntro,ShopNoProductsNotice} from './ShopCatalogueView';
import shopStyles from './ShopCatalogue.module.css';
import GuidedCheckout,{checkoutPayMessages,ticketIssueCodes,MAX_TICKETS_PER_ORDER,type CheckoutPayKey} from './GuidedCheckout';
import ProductImage from './merch/ProductImage';
import journeyStyles from './GuidedCheckout.module.css';
import {checkoutJourneyMessages} from '@/ui/i18n/catalogues/checkoutJourney';
type Product=LiveShopProduct;
type Item=CartItem;
type Event={id:string;name:string;sellable?:boolean;onlineCheckoutAvailable?:boolean;tiers:{name:string;price:number;sellable?:boolean;remaining?:number|null;per_order_min?:number;per_order_max?:number}[]};
type Tier=Event['tiers'][number];
type PayMethod='mobile_money'|'card';
const storage=LIVE_CART_KEY;
/** Quantity bounds a buyer can pick for one tier: the tier's own limits, its
 * remaining stock and the per-order cap. The server re-checks every one. */
export function ticketBounds(tier:Tier|undefined){
 const min=tier?.per_order_min||1;
 return {min,max:Math.max(min,Math.min(tier?.per_order_max||MAX_TICKETS_PER_ORDER,tier?.remaining??MAX_TICKETS_PER_ORDER,MAX_TICKETS_PER_ORDER))};
}
/** An affiliate code passed straight to /checkout?ref=. Tickets also accept
 * admin-issued promoter codes (e.g. ABC); merchandise only the 24-hex account
 * codes. The server validates either before attributing, and never reprices. */
export function checkoutReferralFromSearch(search:string,ticket:boolean):string{
 const ref=new URLSearchParams(search).get('ref')?.trim()||'';
 return /^[a-f0-9]{24}$/.test(ref)?ref:ticket&&/^[A-Za-z0-9][A-Za-z0-9_-]{2,23}$/.test(ref)?ref.toUpperCase():'';
}
/** Tier and quantity handed over from the event page (?tier=&qty=), clamped to
 * what that tier allows; anything malformed falls back to the first sellable tier. */
export function ticketSelectionFromSearch(event:Event|undefined,search:string){
 const first=event?event.tiers.findIndex(option=>option.sellable!==false):-1;
 const params=new URLSearchParams(search),askedTier=params.get('tier'),askedQty=params.get('qty');
 const wanted=askedTier!==null&&/^\d{1,2}$/.test(askedTier)?Number(askedTier):-1;
 const tier=event&&wanted>=0&&event.tiers[wanted]&&event.tiers[wanted].sellable!==false?wanted:first>=0?first:0;
 const bounds=ticketBounds(event?.tiers[tier]);
 const qty=askedQty!==null&&/^\d{1,3}$/.test(askedQty)?Math.min(bounds.max,Math.max(bounds.min,Number(askedQty))):bounds.min;
 return {tier,qty};
}
function PrintedNameEditor({value,id,disabled,onSave}:{value?:string;id:string;disabled:boolean;onSave:(name:string|undefined)=>void}){
 const t=useMessages(commerceMessages);
 const [draft,setDraft]=useState(value||''),[error,setError]=useState<CommerceIssue|null>(null);
 useEffect(()=>setDraft(value||''),[value]);
 return <details className={styles.nameEditor}><summary>{value?t('personalization.edit'):t('personalization.add')}</summary><form onSubmit={event=>{event.preventDefault();try{const name=normalizePrintableName(draft.trim()?draft:undefined);onSave(name);setDraft(name||'');setError(null)}catch{setError({key:'personalization.invalid'})}}}><label htmlFor={id}>{t('personalization.label')}<input id={id} maxLength={PRINTABLE_NAME_MAX_LENGTH} disabled={disabled} value={draft} onChange={event=>setDraft(event.target.value)} placeholder={t('personalization.placeholder')}/></label><p>{t('personalization.blank')}</p><button className="button secondary" type="submit" disabled={disabled}>{t('personalization.save')}</button>{error&&<p role="alert" className={styles.error}>{t(error.key,error.values)}</p>}</form></details>;
}
// Which purchase a saved Paystack key was first submitted for, as a SHA-256 of
// the canonical request (no contact details). A changed cart must never be
// silently redirected to the earlier order's payment page.
export const PAYSTACK_REQUEST_KEY='ugt-paystack-attempt-request-v1';
function canonicalJson(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonicalJson).join(',')+']';
 if(value&&typeof value==='object'){const record=value as Record<string,unknown>;return '{'+Object.keys(record).filter(name=>record[name]!==undefined).sort().map(name=>JSON.stringify(name)+':'+canonicalJson(record[name])).join(',')+'}'}
 return JSON.stringify(value)??'null';
}
export async function paystackRequestFingerprint(request:unknown){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalJson(request)));
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
/** The fingerprint saved for this key, or undefined when none was recorded (an attempt made before fingerprints existed). */
export function savedPaystackRequest(key:string):string|undefined{
 try{const value=JSON.parse(localStorage.getItem(PAYSTACK_REQUEST_KEY)||'null');return value&&value.key===key&&typeof value.req==='string'?value.req:undefined}catch{return undefined}
}
/** First submission defines the key's purchase; later same-key retries never rewrite it. */
export function rememberPaystackRequest(key:string,req:string){
 try{if(savedPaystackRequest(key)===undefined)localStorage.setItem(PAYSTACK_REQUEST_KEY,JSON.stringify({key,req}))}catch{}
}
function hostedCheckoutUrl(value:unknown){
 if(typeof value!=='string')return null;
 try{
  const url=new URL(value);
  return url.origin==='https://checkout.paystack.com'&&url.protocol==='https:'&&!url.username&&!url.password&&url.pathname!=='/'?url.href:null;
 }catch{return null}
}
type CommerceProps={view?:'shop'|'cart'|'checkout';eventId?:string;embedded?:boolean;initialProducts?:LiveShopProduct[];categoryName?:string;inlinePaystack?:boolean};
/** Keep the first server/client tree identical. Browser storage and fast
 * catalogue responses belong to a child mounted only after this shell hydrates. */
export function LiveCommerce({view='shop',eventId,embedded=false,initialProducts,categoryName,inlinePaystack=false}:CommerceProps){
 const t=useMessages(commerceMessages);
 const [mounted,setMounted]=useState(false);
 useEffect(()=>setMounted(true),[]);
 return <>{mounted||initialProducts!==undefined?<CommerceClient view={view} eventId={eventId} embedded={embedded} initialProducts={initialProducts} categoryName={categoryName} inlinePaystack={inlinePaystack}/>:<section className={view==='shop'?shopStyles.page:`${styles.page} wrap`}>{!embedded&&<CommerceIntro view={view} eventId={eventId} categoryName={categoryName}/>}<p className={styles.loading} role="status">{t('shop.loading')}</p></section>}{view==='checkout'&&<div className="wrap"><nav className={journeyStyles.checkoutPolicies} aria-label={t('checkout.policyLinks')}><a href="/terms" target="_blank" rel="noopener">{t('terms')}</a><a href="/refund-policy" target="_blank" rel="noopener">{t('refund')}</a><a href="/privacy-policy" target="_blank" rel="noopener">{t('privacy')}</a></nav><LanguageChooser path="/checkout"/></div>}</>;
}
function CommerceIntro({view,eventId,eventName,selected='',cartCount=0,featuredProduct,categoryName}:{view:'shop'|'cart'|'checkout';eventId?:string;eventName?:string;selected?:string;cartCount?:number;featuredProduct?:Product;categoryName?:string}){
 const t=useMessages(commerceMessages);
 if(view==='checkout')return <header className={journeyStyles.contextHeader}><h1>{t('checkout.heading')}</h1><a href={eventId?'/events':'/cart'}>{eventId?t('tickets'):t('cart.review')}</a></header>;
 if(view==='cart'&&!eventId)return <header className={styles.cartIntro}><h1>{t('cart.heading')}</h1><a href="/shop">{t('shop.continue')}</a></header>;
 if(view==='shop'&&!eventId&&categoryName)return <ShopCategoryIntro categoryName={categoryName} cartCount={cartCount}/>;
 if(view==='shop'&&!eventId)return <ShopIntro selected={selected} cartCount={cartCount} featuredProduct={featuredProduct}/>;
 return <header className={styles.intro}><div><p className="eyebrow">{eventId?t('tickets'):t('shop.urbanMerch')}</p><h1>{eventId?(eventName?<span lang="en-KE">{eventName}</span>:t('tickets.heading')):view==='shop'?t('shop.heading'):view==='cart'?t('cart.heading'):t('checkout.heading')}</h1></div><div className={styles.introCopy}><p>{eventId?t('tickets.intro'):view==='shop'?t('shop.fullIntro'):view==='cart'?t('cart.intro'):t('checkout.intro')}</p><nav className={styles.actions} aria-label={t('shop.navigation')}>{selected&&<a href="/shop">{t('shop.viewAll')}</a>}<a href={view==='shop'?'#merchandise-catalogue':'/shop'}>{view==='shop'?t('shop.browse'):t('shop.continue')}</a>{view==='shop'&&<a className="button secondary" href="/cart">{t('cart.viewCount',{count:cartCount})}</a>}</nav></div></header>;
}
function CommerceClient({view='shop',eventId,embedded=false,initialProducts,categoryName,inlinePaystack=false}:CommerceProps){
 const t=useMessages(commerceMessages);const {locale}=useInterfaceLanguage();const money=(amount:number)=>formatKes(amount,locale)??'';
 const journey=useMessages(checkoutJourneyMessages),copy=useMessages(checkoutPayMessages);
 const [methodChoice,setMethodChoice]=useState<PayMethod|null>(null),[phoneTouched,setPhoneTouched]=useState(false),[saveDetails,setSaveDetails]=useState(false),[detailsSaved,setDetailsSaved]=useState(false);
 const [holdExpiresAt,setHoldExpiresAt]=useState<number|null>(null),[holdExpired,setHoldExpired]=useState(false),[payIssue,setPayIssue]=useState<{key:CheckoutPayKey;values?:Record<string,number>}|null>(null);
 const [checkoutStep,setCheckoutStep]=useState(0),[summaryExpanded,setSummaryExpanded]=useState(false),[resumePayment,setResumePayment]=useState(false);
 const checkoutFormRef=useRef<HTMLFormElement|null>(null),checkoutHeadingRef=useRef<HTMLHeadingElement|null>(null);
 const checkoutInvalidRef=useRef<HTMLInputElement|HTMLSelectElement|null>(null);
 useEffect(()=>{const invalid=checkoutInvalidRef.current;checkoutInvalidRef.current=null;if(invalid){invalid.focus();invalid.reportValidity()}else checkoutHeadingRef.current?.focus()},[checkoutStep]);
 const [referralCode,setReferralCode]=useState(''),referralCleared=useRef(false);useEffect(()=>{const load=()=>setReferralCode(readReferralCode()||(referralCleared.current?'':checkoutReferralFromSearch(location.search,!!eventId)));load();window.addEventListener('ugt-referral-changed',load);return()=>window.removeEventListener('ugt-referral-changed',load)},[eventId]);
 const [fulfillmentMethod,setFulfillmentMethod]=useState<'pickup'|'delivery'>('pickup'),[address,setAddress]=useState({line1:'',city:'',postalCode:''}),[fulfillmentOptions,setFulfillmentOptions]=useState<{pickup:{location:string};delivery:{enabled:boolean;fee:number|null};payments:{mpesa:boolean;card:boolean;paystackMobileMoney?:boolean}}|null>(null);
 const [fulfillmentLoading,setFulfillmentLoading]=useState(true),[fulfillmentError,setFulfillmentError]=useState<CommerceIssue|null>(null),[fulfillmentRetry,setFulfillmentRetry]=useState(0);
 const [quote,setQuote]=useState<{key:string;total:number;promoApplied:boolean;savings:number;deliveryFee:number}|null>(null),[quoting,setQuoting]=useState(false),[quoteError,setQuoteError]=useState<CommerceIssue|null>(null);
 const quoteRequest=useRef<AbortController|null>(null);
 const [search,setSearch]=useState('');const [sort,setSort]=useState('featured');const [category,setCategory]=useState('');const [availability,setAvailability]=useState('all');const [printableNames,setPrintableNames]=useState<Record<string,string>>({});
 const [selected,setSelected]=useState('');const [products,setProducts]=useState<Product[]>(initialProducts||[]);const [event,setEvent]=useState<Event>();const [items,setCartItems]=useState<Item[]>([]);const [ready,setReady]=useState(false);const [loading,setLoading]=useState(initialProducts===undefined||!!eventId);const [error,setError]=useState<CommerceIssue|null>(null);const [notice,setNotice]=useState<CommerceIssue|null>(null);const [retry,setRetry]=useState(0);const [tier,setTier]=useState(0);const [qty,setQty]=useState(1);const [variants,setVariants]=useState<Record<string,string>>({});const [promo,setPromo]=useState('');const [busy,setBusy]=useState(false);const pending=useRef(false);const key=useRef('');const [form,setForm]=useState({name:'',email:'',phone:''});
 const cartRef=useRef<Item[]>([]);
 const [heldPayment,setHeldPayment]=useState<{id:string;total:number;href:string;changedPrice:boolean}|null>(null);
 const reviewRef=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{if(heldPayment)reviewRef.current?.focus()},[heldPayment]);
 function setItems(update:Item[]|((current:Item[])=>Item[])){
  const next=typeof update==='function'?update(cartRef.current):update;
  cartRef.current=next;setCartItems(next);
  try{localStorage.setItem(storage,JSON.stringify(next));window.dispatchEvent(new Event('ugt-cart-changed'))}catch{setNotice({key:'cart.keepPageOpen'})}
 }
 // Storage and a warm catalogue may resolve before sibling SSR boundaries
 // hydrate. Keep their first updates interruptible rather than replacing
 // still-hydrating markup with a synchronous populated cart.
 useEffect(()=>{
  const params=new URLSearchParams(location.search);startTransition(()=>{setSelected(params.get('item')||'');setSearch(params.get('q')||'')});
  const load=()=>{const savedItems=readLiveCart();cartRef.current=savedItems;startTransition(()=>{setCartItems(savedItems);setReady(true)})};
  const unsubscribe=subscribeLiveCart(load);load();return unsubscribe;
 },[]);
 useEffect(()=>{if(embedded&&initialProducts!==undefined){startTransition(()=>{setProducts(initialProducts);setLoading(false);setError(null)});return}const controller=new AbortController();setLoading(initialProducts===undefined||!!eventId);setError(null);fetchWithTimeout(eventId?'/api/site-data/events':'/api/site-data/products',{signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();const d=await r.json();if(d.ok!==true||d.error||!Array.isArray(eventId?d.events:d.products))throw Error();startTransition(()=>{if(eventId){const current=d.events?.find((e:Event)=>e.id===eventId);setEvent(current);const chosen=ticketSelectionFromSearch(current,location.search);setTier(chosen.tier);setQty(chosen.qty)}else setProducts(d.products||[])});}).catch(()=>{if(!controller.signal.aborted)setError({key:'catalogue.loadFailed'});}).finally(()=>{if(!controller.signal.aborted)startTransition(()=>setLoading(false))});return()=>controller.abort()},[eventId,retry,initialProducts,embedded]);
 useEffect(()=>{
  if(!eventId&&view!=='checkout')return;
  const controller=new AbortController();startTransition(()=>{setFulfillmentLoading(true);setFulfillmentError(null)});
  fetchWithTimeout('/api/checkout/fulfillment',{signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error();const d=await r.json();
   if(typeof d.pickup?.location!=='string'||typeof d.delivery?.enabled!=='boolean'||d.delivery.enabled&&(!Number.isSafeInteger(d.delivery.fee)||d.delivery.fee<0)||typeof d.payments?.mpesa!=='boolean'||typeof d.payments?.card!=='boolean')throw Error();
   if(!controller.signal.aborted)setFulfillmentOptions(d);
  }).catch(()=>{if(!controller.signal.aborted)setFulfillmentError({key:'fulfillment.loadFailed'})}).finally(()=>{if(!controller.signal.aborted)setFulfillmentLoading(false)});
  return()=>controller.abort();
 },[eventId,view,fulfillmentRetry]);
 const paymentAvailable=(!eventId||event?.onlineCheckoutAvailable===true)&&!fulfillmentLoading&&!fulfillmentError&&!!fulfillmentOptions?.payments.card;
 const paystackMobileMoney=fulfillmentOptions?.payments.paystackMobileMoney===true;
 const inlineCheckout=inlinePaystack&&view==='checkout';
 // M-Pesa (Paystack mobile_money) is the KES default whenever the account offers it.
 const method:PayMethod=paystackMobileMoney&&methodChoice!=='card'?'mobile_money':'card';
 const phoneValue=form.phone.trim(),normalizedPhone=phoneValue?normalizeKenyanMobile(phoneValue):null;
 // Optional on every method: the hosted Paystack page asks for the M-PESA
 // number itself, so a typed number is only checked when one is given.
 const phoneIssue:CheckoutPayKey|null=!eventId||!phoneValue?null:normalizedPhone?null:'phone.invalid';
 useEffect(()=>{
  if(!eventId)return;
  const saved=readSavedCheckoutDetails();
  if(saved){setForm(current=>({name:current.name||saved.name,email:current.email||saved.email,phone:current.phone||saved.phone}));setSaveDetails(true);setDetailsSaved(true)}
 },[eventId]);
 // Read this session's server-side hold for the countdown pill. A GET never
 // creates a session (a fresh one would hide a lost session from a saved
 // attempt's recovery check); no hold or an older server simply shows no pill.
 useEffect(()=>{
  if(!eventId||!paymentAvailable)return;
  const controller=new AbortController();
  fetchWithTimeout('/api/checkout/session?eventId='+encodeURIComponent(eventId),{signal:controller.signal},10000).then(r=>r.ok?r.json():null).then(d=>{if(!controller.signal.aborted){setHoldExpiresAt(readHoldExpiry(d,eventId));setHoldExpired(false)}}).catch(()=>{});
  return()=>controller.abort();
 },[eventId,paymentAvailable]);
 const fulfillment={method:fulfillmentMethod,...(fulfillmentMethod==='delivery'?{address:{line1:address.line1,city:address.city,...(address.postalCode?{postalCode:address.postalCode}:{})}}:{})};
 const deliveryFee=fulfillmentMethod==='delivery'?(fulfillmentOptions?.delivery.fee||0):0;
 const productFor=(item:Item)=>products.find(p=>p.id===item.id&&!isRetiredColorBlastProduct(p.id));const amount=(item:Item)=>{const p=productFor(item);return (p?.price||0)+(p?.variants.find(v=>v.label===item.variant)?.priceAdjustment||0)};
 const unavailable=items.some(i=>{const p=productFor(i);if(!p)return true;const variant=p.variants.find(v=>v.label===i.variant);if((p.variants.length>0||i.variant)&&!variant||i.printableName&&!p.name_on_back_enabled)return true;const productQty=items.filter(item=>item.id===i.id).reduce((sum,item)=>sum+item.qty,0);const variantQty=items.filter(item=>item.id===i.id&&item.variant===i.variant).reduce((sum,item)=>sum+item.qty,0);return typeof p.stock==='number'&&productQty>p.stock||typeof variant?.stock==='number'&&variantQty>variant.stock});
 const catalogue=buildShopCatalogue(products);
 const matches=filterShopCatalogue(catalogue,{selected,category:categoryName||category,query:search,availability,sort});
 const resetDiscovery=()=>{setSelected('');setSearch('');setCategory('');setAvailability('all');setSort('featured')};
 const categories=[...new Set(catalogue.map(p=>p.category).filter((value):value is string=>!!value))];
 // The grid select (ShopCatalogueView) has no empty placeholder yet, so it must
 // stay controlled by the option it shows: the first in-stock one. The product
 // page (ProductPurchase) already asks for an explicit colour/size.
 const variationFor=(p:Product)=>p.variants.length===1?p.variants[0].label:p.variants.length?p.variants.find(v=>v.label===variants[p.id])?.label||'':undefined;
 const selectionFull=(p:Product)=>{const variation=variationFor(p);const variant=p.variants.find(v=>v.label===variation);const productQty=items.filter(i=>i.id===p.id).reduce((sum,i)=>sum+i.qty,0);const variantQty=items.filter(i=>i.id===p.id&&i.variant===variation).reduce((sum,i)=>sum+i.qty,0);return typeof p.stock==='number'&&productQty>=p.stock||typeof variant?.stock==='number'&&variantQty>=variant.stock};
 const quoteKey=JSON.stringify({items,promo,fulfillment});const approvedQuote=quote?.key===quoteKey?quote:null;
 useEffect(()=>{quoteRequest.current?.abort();setQuoting(false);setQuoteError(null);return()=>quoteRequest.current?.abort()},[quoteKey]);
 const estimated=eventId?(event?.tiers[tier]?.price||0)*qty:items.reduce((sum,i)=>sum+amount(i)*i.qty,0)+deliveryFee;
 const total=approvedQuote?.total??estimated;
 function otherPaymentSaved(){
  try{return !!localStorage.getItem(CHECKOUT_ATTEMPT_KEY)}catch{return true}
 }
 const paymentBlocked=ready&&otherPaymentSaved();
 async function recoverSavedPayment(provider:'mpesa'|'paystack'){
  if(pending.current)return;
  const read=provider==='paystack'?readPaystackAttempt:readCheckoutAttempt;
  const stored=read();if(!stored){setError({key:'checkout.recoverFirst'});return}
  pending.current=true;setBusy(true);setError(null);
  try{
   const session=await fetchWithTimeout('/api/checkout/session',{method:'POST',headers:{'X-Checkout-Recovery':'1'}},10000);
   const scope=await session.json();
   if(session.status===428)throw Error('checkout_recovery_session_lost');
   if(!session.ok||!scope.ok)throw Error('checkout_recovery_unavailable');
   if(scope.created)throw Error('checkout_recovery_session_lost');
   if(read()?.key!==stored.key)throw Error('checkout_recovery_unavailable');
   // Recovery only: never allocate an attempt key, initialize a provider or
   // treat a missing acknowledgement/404 as permission to start another charge.
   const response=await fetchWithTimeout('/api/checkout/recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:stored.key,...(provider==='paystack'?{provider}:{})})},10000);
   const data=await response.json();
   if(read()?.key!==stored.key)throw Error('checkout_recovery_unavailable');
   if(!response.ok||data.ok!==true||typeof data.id!=='string'||!/^ORD-[A-Z0-9-]{4,40}$/.test(data.id)
    ||typeof data.attemptState!=='string'||typeof data.paymentStatus!=='string'
    ||stored.orderId&&stored.orderId!==data.id){setError({key:'checkout.recoverFirst'});return}
   if(provider==='paystack')rememberPaystackOrder(stored.key,data.id,data.attemptState);
   else rememberCheckoutOrder(stored.key,data.id,data.attemptState);
   window.location.assign('/pay/success?ref='+encodeURIComponent(data.id));
  }catch(error){setError({key:error instanceof Error&&error.message==='checkout_recovery_session_lost'?'checkout.recoverySessionLost':'checkout.recoverFirst'})}
  finally{pending.current=false;setBusy(false)}
 }
 const handleRecoverMpesa=()=>recoverSavedPayment('mpesa');
 const handleRecoverCard=()=>recoverSavedPayment('paystack');
 async function checkQuote(){quoteRequest.current?.abort();const controller=new AbortController();quoteRequest.current=controller;setQuoting(true);setQuoteError(null);const requestKey=quoteKey;try{const r=await fetchWithTimeout('/api/checkout/quote',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({items,promoCode:promo||undefined,fulfillment})});const d=await r.json();if(controller.signal.aborted)return;if(!r.ok||!Number.isSafeInteger(d.total)||d.total<1)throw Error();setQuote({key:requestKey,total:d.total,promoApplied:d.promoApplied,savings:Number.isSafeInteger(d.savings)&&d.savings>=0?d.savings:0,deliveryFee:Number.isSafeInteger(d.deliveryFee)&&d.deliveryFee>=0?d.deliveryFee:0});if(promo&&!d.promoApplied)setQuoteError({key:'quote.promoNotApplied'})}catch{if(!controller.signal.aborted)setQuoteError({key:'quote.failed'})}finally{if(!controller.signal.aborted)setQuoting(false)}}
 function add(p:Product){if(selectionFull(p))return;const variant=variationFor(p);if(p.variants.length&&!p.variants.some(option=>option.label===variant)){setNotice({key:'cart.chooseVariant'});return}let printableName:string|undefined;try{printableName=normalizePrintableName(p.name_on_back_enabled&&printableNames[p.id]?.trim()?printableNames[p.id]:undefined)}catch{setNotice({key:'personalization.invalidPrintedName'});return}setItems(old=>addCartItem(old,{id:p.id,qty:1,variant,...(printableName?{printableName}:{})}));;setNotice({key:'cart.productAdded',values:{name:p.name}})}
 async function pay(e:React.FormEvent<HTMLFormElement>){e.preventDefault();if(pending.current)return;if(fulfillmentLoading||fulfillmentError||!fulfillmentOptions){setFulfillmentError({key:'fulfillment.loadFailed'});return}if(!paymentAvailable){setError({key:'checkout.onlineUnavailable'});return}if(otherPaymentSaved()){setError({key:'checkout.recoverFirst'});return}if(eventId?(!event?.sellable||!event.tiers[tier]||event.tiers[tier].sellable===false):(!items.length||unavailable)){setError({key:'checkout.selectionUnavailable'});return}
 if(eventId&&(phoneIssue==='phone.invalid'||!validateTicketForm())){setPhoneTouched(true);return}
 pending.current=true;setBusy(true);setError(null);setPayIssue(null);
 try{
   const purchase=eventId?{ticket:{eventId,tier,qty},...(referralCode?{referralCode}:{})}:{items,promoCode:promo||undefined,fulfillment,...(referralCode?{referralCode}:{})};
   if(eventId){saveCheckoutDetails(saveDetails?{name:form.name.trim(),email:form.email.trim(),phone:phoneValue}:null);setDetailsSaved(saveDetails)}
   const fingerprint=await paystackRequestFingerprint(purchase);
   const saved=await paystackCheckoutAttempt();key.current=saved.key;setHeldPayment(null);
   if(saved.recovered&&(paymentPresentation(saved.recovered.paymentStatus).terminal||saved.recovered.attemptState!=='prepared')){
    const order=saved.recovered;
    const hosted=!paymentPresentation(order.paymentStatus).terminal&&order.attemptState==='ready'
     ?hostedCheckoutUrl(order.authorizationUrl):null;
    // A matching amount alone cannot identify an older saved basket.
    const samePurchase=savedPaystackRequest(saved.key)===fingerprint;
    if(hosted&&(!samePurchase||order.total!==total)){
     setHeldPayment({id:order.id,total:order.total,href:hosted,changedPrice:samePurchase});
     return;
    }
    window.location.assign(hosted||'/pay/success?ref='+encodeURIComponent(order.id));return;
   }
   rememberPaystackRequest(saved.key,fingerprint);
   const contact=eventId?{name:form.name.trim()||undefined,phone:normalizedPhone||undefined,email:form.email.trim()||undefined}:{name:form.name||undefined,phone:form.phone||undefined,email:form.email||undefined};
   // The method only orders Paystack's hosted channels; it never changes the price.
   const body=eventId?{...purchase,...contact,paymentMethod:method}:{...purchase,...contact,...(inlineCheckout?{paymentMethod:method}:{})};
   const options={method:'POST',headers:{'Content-Type':'application/json'}};
   const r=await fetchWithTimeout('/api/paystack/checkout',{...options,body:JSON.stringify({...body,idempotencyKey:saved.key})});const d=await r.json();
    const id=typeof d.id==='string'&&d.id?d.id:typeof d.orderId==='string'&&d.orderId?d.orderId:null;
    if(id)rememberPaystackOrder(saved.key,id,typeof d.attemptState==='string'?d.attemptState:'unknown');
    if(r.ok&&id){
     try{sessionStorage.setItem('ugt-checkout-order',JSON.stringify({id,...(eventId?{eventId}:{items})}))}catch{}
     const url=d.authorizationUrl;
     const statusHref='/pay/success?ref='+encodeURIComponent(id);
     const hosted=d.attemptState==='ready'&&Number.isSafeInteger(d.total)&&d.total>0?hostedCheckoutUrl(url):null;
     if(hosted&&d.total!==total){
      setHeldPayment({id,total:d.total,href:hosted,changedPrice:true});
      return;
     }
     if(hosted&&inlineCheckout&&window.location.pathname==='/checkout'&&
       await resumeInlinePaystack(d.accessCode,()=>window.location.assign(statusHref)))return;
     window.location.assign(hosted||statusHref);return;
    }
   if(d.error==='checkout_recovery_session_lost'){setError({key:'checkout.recoverySessionLost'});return}
   if(eventId&&typeof d.error==='string'&&Object.prototype.hasOwnProperty.call(ticketIssueCodes,d.error)){setPayIssue(ticketIssueCodes[d.error]);return}
   setError({key:typeof d.error==='string'&&Object.prototype.hasOwnProperty.call(checkoutIssueCodes,d.error)?checkoutIssueCodes[d.error]:'checkout.cardUnavailable'});return;
 }catch(error){const code=error instanceof Error?error.message:'';setError({key:code==='checkout_recovery_session_lost'?'checkout.recoverySessionLost':code==='checkout_storage_unavailable'?'checkout.storageUnavailable':'checkout.cardUncertain'})}finally{pending.current=false;setBusy(false)}}
 function showCheckoutStep(next:number){if(!busy)setCheckoutStep(next)}
 function validateCheckoutPanel(index:number){
  const panel=checkoutFormRef.current?.querySelector<HTMLFieldSetElement>('[data-checkout-step="'+index+'"]');
  if(!panel)return true;
  const disabled=panel.disabled;panel.disabled=false;
  const invalid=Array.from(panel.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input,select')).find(input=>!input.checkValidity());
  panel.disabled=disabled;
  if(!invalid)return true;
  if(checkoutStep===index)requestAnimationFrame(()=>{invalid.focus();invalid.reportValidity()});
  else{checkoutInvalidRef.current=invalid;setCheckoutStep(index)}
  return false;
 }
 function advanceCheckout(){
  if(busy||!validateCheckoutPanel(checkoutStep))return;
  if(resumePayment){if(!validateCheckoutPanel(1))return;setResumePayment(false);setCheckoutStep(2)}
  else setCheckoutStep(current=>Math.min(2,current+1));
 }
 /** One-screen ticket checkout: every field is checked at once and the first
  * problem is focused. The phone message is shown inline in its live region. */
 function validateTicketForm(){
  const node=checkoutFormRef.current;if(!node)return true;
  const phoneInput=node.querySelector<HTMLInputElement>('input[name="phone"]');
  phoneInput?.setCustomValidity(phoneIssue?copy(phoneIssue):'');
  const invalid=Array.from(node.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input,select')).find(input=>!input.disabled&&!input.checkValidity());
  if(!invalid)return true;
  if(invalid===phoneInput)setPhoneTouched(true);
  requestAnimationFrame(()=>{invalid.focus();if(invalid!==phoneInput)invalid.reportValidity()});
  return false;
 }
 function validateCheckoutSubmit(e:React.FormEvent<HTMLFormElement>){
  if(busy){e.preventDefault();e.stopPropagation();return}
  if(eventId){if(!validateTicketForm()){e.preventDefault();e.stopPropagation()}return}
  if(checkoutStep<2){e.preventDefault();e.stopPropagation();advanceCheckout();return}
  for(let index=0;index<3;index++)if(!validateCheckoutPanel(index)){if(index<2)setResumePayment(true);e.preventDefault();e.stopPropagation();return}
 }
 function choosePayment(){
  if(busy)return;
  // Apply the selected method's requirements before revealing any earlier
  // panel that needs contact details. Navigation never initializes a payment.
  requestAnimationFrame(()=>{for(let index=0;index<2;index++)if(!validateCheckoutPanel(index)){setResumePayment(true);break}});
 }
 const selectedTier=event?.tiers[tier];
 const {min:ticketMinimum,max:ticketMaximum}=ticketBounds(selectedTier);
 const cartCount=items.reduce((sum,item)=>sum+item.qty,0);
 const subtotal=items.reduce((sum,item)=>sum+amount(item)*item.qty,0);
 const ticketLookupFailed=!!eventId&&error?.key==='catalogue.loadFailed';
 const pendingCatalogue=!eventId && (loading||error?.key==='catalogue.loadFailed');
 const summary=pendingCatalogue||unavailable&&!eventId
  ? <aside className={styles.summary} aria-label={t('checkout.summary')}><p role="status">{t(pendingCatalogue?'cart.pendingPrices':'cart.reduce')}</p></aside>
  : <aside className={styles.summary} aria-label={t('checkout.summary')}><p className="eyebrow">{t('checkout.selection')}</p><h2 className={styles.summaryTotal}>{t('checkout.total',{amount:money(total)})}</h2><dl><div><dt>{t('items.count',{count:cartCount})}</dt><dd>{money(subtotal)}</dd></div>{view==='checkout'&&<div><dt>{fulfillmentMethod==='delivery'?t('fulfillment.delivery'):t('fulfillment.pickup')}</dt><dd>{money(approvedQuote?.deliveryFee??deliveryFee)}</dd></div>}{!!approvedQuote?.savings&&<div><dt>{t('checkout.savings')}</dt><dd>−{money(approvedQuote.savings)}</dd></div>}</dl>{view==='cart'&&!unavailable&&!loading&&<a className="button" href="/checkout">{t('checkout.secure')}</a>}<p>{approvedQuote?t('checkout.confirmed'):t('checkout.confirmLater')}</p><p><a href="/refund-policy">{t('refund.read')}</a>.</p></aside>;
 const savedAttempts=ready?[{provider:'mpesa' as const,attempt:readCheckoutAttempt()},{provider:'paystack' as const,attempt:readPaystackAttempt()}]:[];
 const contactVisible=true;
 const contactRequired=fulfillmentMethod==='delivery';
 const contactLabel=(field:'name'|'phone'|'email')=>field==='name'?t('checkout.name'):field==='phone'?t('checkout.deliveryPhone'):t('checkout.email');
 const consent=<label className="checkbox"><input type="checkbox" required/> <MessageText catalogue={commerceMessages} message="checkout.consent" values={{terms:<a href="/terms" target="_blank" rel="noopener">{t('terms')}</a>,refund:<a href="/refund-policy" target="_blank" rel="noopener">{t('refund')}</a>,privacy:<a href="/privacy-policy" target="_blank" rel="noopener">{t('privacy')}</a>}}/></label>;
 // Screen 2 for tickets: the selection, contact details and method on one
 // panel, so a guest goes from details to Paystack with a single action.
 const ticketForm=eventId&&event?<form ref={checkoutFormRef} className={`modern-form ${journeyStyles.form} ${journeyStyles.payForm}`} onSubmit={pay} onSubmitCapture={validateCheckoutSubmit} noValidate aria-busy={busy} aria-labelledby="checkout-step-title">
  <fieldset data-checkout-step="0" hidden={busy} disabled={busy}><legend>{copy('stage.pay')}</legend>
   <section className={journeyStyles.ticketCard} aria-labelledby="checkout-tickets-title" data-selected={qty>0}>
    <div className={journeyStyles.ticketTop}>
     <div className={journeyStyles.ticketName}><h3 id="checkout-tickets-title" className={journeyStyles.sectionTitle}>{t('tickets')}</h3>
      {event.tiers.length>1?<label className={journeyStyles.tierSelect}><span>{t('tickets.tier')}</span><select value={tier} onChange={e=>{const index=Number(e.target.value);setTier(index);setQty(ticketBounds(event.tiers[index]).min)}}>{event.tiers.map((option,i)=><option key={i} value={i} disabled={option.sellable===false}>{option.name} · {money(option.price)}{option.sellable===false?t('tickets.unavailable'):''}</option>)}</select></label>:<p className={journeyStyles.tierLabel} lang="en-KE">{selectedTier?.name}</p>}
     </div>
     <p className={journeyStyles.ticketPrice}><strong>{money(selectedTier?.price||0)}</strong><small>{copy('tickets.each')}</small></p>
    </div>
    <div className={journeyStyles.stepperRow}>
     <span id="checkout-qty-label">{copy('tickets.wanted')}<small>{copy('tickets.limit',{count:ticketMaximum})}</small></span>
     <div className={journeyStyles.stepper} role="group" aria-labelledby="checkout-qty-label">
      <button type="button" aria-label={copy('tickets.fewer')} disabled={busy||qty<=ticketMinimum} onClick={()=>setQty(current=>Math.max(ticketMinimum,current-1))}><span aria-hidden="true">−</span></button>
      <output aria-live="polite" aria-atomic="true" data-ticket-qty>{qty}</output>
      <button type="button" aria-label={copy('tickets.more')} disabled={busy||qty>=ticketMaximum} onClick={()=>setQty(current=>Math.min(ticketMaximum,current+1))}><span aria-hidden="true">+</span></button>
     </div>
    </div>
   </section>
   <section className={journeyStyles.section} aria-labelledby="checkout-details-title"><h3 id="checkout-details-title" className={journeyStyles.sectionTitle}>{journey('details')}</h3>
    <label><span>{t('checkout.name')}</span><input name="name" type="text" autoComplete="name" required minLength={2} maxLength={100} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
    <label><span>{copy('phone.label')}</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder={copy('phone.hint')} aria-invalid={phoneTouched&&!!phoneIssue} aria-describedby="checkout-phone-error" value={form.phone} onBlur={()=>setPhoneTouched(true)} onChange={e=>{e.target.setCustomValidity('');setForm({...form,phone:e.target.value})}}/></label>
    <p id="checkout-phone-error" className={journeyStyles.fieldError} aria-live="polite" aria-atomic="true">{phoneTouched&&phoneIssue?copy(phoneIssue):''}</p>
    <label><span>{copy('email.tickets')}</span><input name="email" type="email" inputMode="email" autoComplete="email" maxLength={200} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>
   </section>
   {paymentAvailable&&<div className={journeyStyles.section} role="radiogroup" aria-labelledby="checkout-method-title"><h3 id="checkout-method-title" className={journeyStyles.sectionTitle}>{journey('payment')}</h3>
    {paystackMobileMoney&&<label className={journeyStyles.method}><input type="radio" name="paymentMethod" value="mobile_money" checked={method==='mobile_money'} onChange={e=>setMethodChoice(e.target.value==='card'?'card':'mobile_money')}/><span className={journeyStyles.methodText}><strong>{copy('method.mpesa')}</strong><small>{copy('method.mpesaNote')}</small></span><span className={journeyStyles.brands}><img className={journeyStyles.mpesa} src="/payment-brands/mpesa.png" alt=""/></span></label>}
    <label className={journeyStyles.method}><input type="radio" name="paymentMethod" value="card" checked={method==='card'} onChange={e=>setMethodChoice(e.target.value==='mobile_money'?'mobile_money':'card')}/><span className={journeyStyles.methodText}><strong>{copy('method.card')}</strong><small>{copy('method.cardNote')}</small></span><span className={journeyStyles.brands}><img src="/payment-brands/visa.png" alt="Visa"/><img src="/payment-brands/mastercard.svg" alt="Mastercard"/></span></label>
   </div>}
   {referralCode&&<p className={journeyStyles.referral}>{t('checkout.referral')} <button type="button" onClick={()=>{referralCleared.current=true;clearAffiliateReferral();setReferralCode('')}}>{t('checkout.clearReferral')}</button></p>}
   <dl className={journeyStyles.totals}><div><dt>{t('tickets')}</dt><dd>{qty}</dd></div><div><dt>{copy('total')}</dt><dd>{money(total)}</dd></div></dl>
   <p className={journeyStyles.inclusive}>{copy('total.inclusive')}</p>
   {holdExpired&&<p role="status" className={journeyStyles.holdNotice}>{copy('hold.expiredNote')}</p>}
   {paymentAvailable&&<>{consent}<label className="checkbox"><input type="checkbox" name="saveDetails" checked={saveDetails} onChange={e=>setSaveDetails(e.target.checked)}/> {copy('save.details')}</label>{detailsSaved&&<button type="button" className={journeyStyles.forget} data-forget-details onClick={()=>{saveCheckoutDetails(null);setDetailsSaved(false);setSaveDetails(false);setForm({name:'',email:'',phone:''})}}>{copy('save.forget')}</button>}</>}
  </fieldset>
  {paymentBlocked&&<p role="alert" className={styles.error}>{t('checkout.recoverFirst')} <a href="/contact-us">{t('shop.ask')}</a></p>}
  <div className={journeyStyles.payActions} hidden={busy}>
   <button type="submit" className={journeyStyles.cta} data-pay-method={method} disabled={busy||!paymentAvailable||paymentBlocked} aria-describedby={paymentAvailable?'checkout-cta-note':undefined}>{busy?t('checkout.starting'):!paymentAvailable||paymentBlocked?t('checkout.paymentHeld'):copy(method==='mobile_money'?'cta.mpesa':'cta.card')}</button>
   {paymentAvailable&&<p id="checkout-cta-note" className={journeyStyles.ctaNote}>{copy('cta.paystack')} {t('checkout.paystackNote')}</p>}
  </div>
 </form>:null;
 const paymentForm=(view==='checkout'||eventId)&&!loading&&(eventId?event?.sellable:items.length>0&&!unavailable)?eventId?ticketForm:<form ref={checkoutFormRef} className={`modern-form ${journeyStyles.form}`} onSubmit={pay} onSubmitCapture={validateCheckoutSubmit} onKeyDown={e=>{if(e.key==='Enter'&&checkoutStep<2&&e.target instanceof HTMLInputElement){e.preventDefault();advanceCheckout()}}} noValidate aria-busy={busy} aria-labelledby="checkout-step-title">
  <fieldset data-checkout-step="0" hidden={busy||checkoutStep!==0} disabled={busy||checkoutStep!==0}><legend>{journey('details')}</legend>{(['name','phone','email'] as const).map(field=><label key={field} hidden={field!=='email'&&!contactVisible}><span>{contactLabel(field)}{field!=='email'&&!contactRequired&&<small id={'checkout-optional-'+field}>{journey('contact.optional')}</small>}</span><input name={field} aria-label={contactLabel(field)} aria-describedby={field!=='email'&&!contactRequired?'checkout-optional-'+field:undefined} disabled={field!=='email'&&!contactVisible} required={field!=='email'&&contactRequired} type={field==='email'?'email':field==='phone'?'tel':'text'} autoComplete={field==='phone'?'tel':field} minLength={field==='name'?2:undefined} maxLength={field==='name'?100:field==='email'?200:20} placeholder={field==='phone'?t('checkout.phoneHint'):undefined} value={form[field]} onChange={e=>{setForm({...form,[field]:e.target.value});}}/></label>)}</fieldset>
  {!eventId&&<fieldset data-checkout-step="1" hidden={busy||checkoutStep!==1} disabled={busy||checkoutStep!==1}><legend>{t('fulfillment.step')}</legend>{fulfillmentLoading&&<p role="status">{t('fulfillment.loading')}</p>}{fulfillmentError&&<div role="alert"><p className={styles.error}>{t(fulfillmentError.key,fulfillmentError.values)}</p><button type="button" className="button secondary" onClick={()=>setFulfillmentRetry(value=>value+1)}>{t('fulfillment.retry')}</button></div>}<label>{t('fulfillment.method')}<select value={fulfillmentMethod} disabled={busy||fulfillmentLoading||!!fulfillmentError} onChange={e=>{setFulfillmentMethod(e.target.value as 'pickup'|'delivery');}}><option value="pickup">{t('fulfillment.pickup')} · {money(0)}</option>{fulfillmentOptions?.delivery.enabled&&<option value="delivery">{t('fulfillment.delivery')} · {money(fulfillmentOptions.delivery.fee||0)}</option>}</select></label>{fulfillmentMethod==='pickup'?<p>{fulfillmentOptions?.pickup.location?<span lang="en-KE">{fulfillmentOptions.pickup.location}</span>:t('fulfillment.pickupNote')}</p>:<>{(['line1','city','postalCode'] as const).map(field=><label key={field}>{field==='line1'?t('fulfillment.address'):field==='city'?t('fulfillment.city'):t('fulfillment.postal')}<input name={field} required={field!=='postalCode'} maxLength={field==='postalCode'?20:200} autoComplete={field==='line1'?'address-line1':field==='city'?'address-level2':'postal-code'} value={address[field]} onChange={e=>{setAddress({...address,[field]:e.target.value});}}/></label>)}<p>{t('fulfillment.feeNote',{amount:money(deliveryFee)})}</p></>}</fieldset>}
  <fieldset data-checkout-step="2" hidden={busy||checkoutStep!==2} disabled={busy||checkoutStep!==2}><legend>{t('checkout.method')}</legend>
   <div className={journeyStyles.tiles}>{inlineCheckout?<>{paystackMobileMoney&&<label className={journeyStyles.tile}><input type="radio" name="paymentMethod" value="mobile_money" checked={method==='mobile_money'} onChange={()=>{setMethodChoice('mobile_money');choosePayment();}}/><span className={journeyStyles.tileText}>{copy('method.mpesa')}<small>{copy('method.mpesaNote')}</small></span><span className={journeyStyles.brands}><img className={journeyStyles.mpesa} src="/payment-brands/mpesa.png" alt=""/></span></label>}
    <label className={journeyStyles.tile}><input type="radio" name="paymentMethod" value="card" checked={method==='card'} onChange={()=>{setMethodChoice('card');choosePayment();}}/><span className={journeyStyles.tileText}>{t('checkout.card')}<small>{journey('card.note')}</small></span><span className={journeyStyles.brands}><img src="/payment-brands/visa.png" alt="Visa"/><img src="/payment-brands/mastercard.svg" alt="Mastercard"/></span></label></>:!eventId&&fulfillmentOptions?.payments.card&&<label className={`${journeyStyles.tile} ${paystackMobileMoney?journeyStyles.paystackMethods:''}`}><input type="radio" name="paymentMethod" required value="card" checked onChange={choosePayment}/><span className={journeyStyles.tileText}>{t(paystackMobileMoney?'checkout.paystack':'checkout.card')}<small>{paystackMobileMoney?t('checkout.paystackChoose'):journey('card.note')}</small></span><span className={journeyStyles.brands}>{paystackMobileMoney&&<img className={journeyStyles.mpesa} src="/payment-brands/mpesa.png" alt="M-Pesa"/>}<img src="/payment-brands/visa.png" alt="Visa"/><img src="/payment-brands/mastercard.svg" alt="Mastercard"/></span></label>}</div>
  {!eventId&&<details className={journeyStyles.promo}><summary>{journey('promo')}</summary><div><label>{t('checkout.promo')}<input maxLength={60} value={promo} onChange={e=>{setPromo(e.target.value);}}/></label><button type="button" className="button secondary" disabled={quoting||busy} onClick={checkQuote}>{quoting?t('checkout.quoting'):t('checkout.checkQuote')}</button>{approvedQuote&&<div role="status" className={styles.quoteResult}><p>{t('checkout.quoteTotal',{amount:money(approvedQuote.total)})}</p>{approvedQuote.savings>0&&<p>{t('checkout.youSave',{amount:money(approvedQuote.savings)})}</p>}{approvedQuote.deliveryFee>0&&<p>{t('checkout.includesDelivery',{amount:money(approvedQuote.deliveryFee)})}</p>}</div>}{quoteError&&<p role="alert" className={styles.error}>{t(quoteError.key,quoteError.values)}</p>}</div></details>}
  {referralCode&&<p>{t('checkout.referral')} <button type="button" onClick={()=>{referralCleared.current=true;clearAffiliateReferral();setReferralCode('')}}>{t('checkout.clearReferral')}</button></p>}
  {paymentAvailable&&<><label className="checkbox"><input type="checkbox" required/> <MessageText catalogue={commerceMessages} message="checkout.consent" values={{terms:<a href="/terms" target="_blank" rel="noopener">{t('terms')}</a>,refund:<a href="/refund-policy" target="_blank" rel="noopener">{t('refund')}</a>,privacy:<a href="/privacy-policy" target="_blank" rel="noopener">{t('privacy')}</a>}}/></label><p>{t(paystackMobileMoney?'checkout.paystackNote':'checkout.cardNote')}</p></>}
  </fieldset>
  {paymentBlocked&&<p role="alert" className={styles.error}>{t('checkout.recoverFirst')} <a href="/contact-us">{t('shop.ask')}</a></p>}
  <div className={journeyStyles.actions} hidden={busy}>{checkoutStep>0&&<button type="button" data-checkout-back className={journeyStyles.back} disabled={busy} onClick={()=>showCheckoutStep(checkoutStep-1)}>{journey('back')}</button>}<button type="button" data-checkout-next hidden={checkoutStep===2} className={journeyStyles.next} disabled={busy||fulfillmentLoading||!!fulfillmentError} onClick={advanceCheckout}>{journey(resumePayment?'returnPayment':'continue')} <span aria-hidden="true">&nbsp;→</span></button><button type="submit" hidden={busy||checkoutStep!==2} className={journeyStyles.submit} disabled={busy||!paymentAvailable||paymentBlocked}>{busy?t('checkout.starting'):!paymentAvailable||paymentBlocked?t('checkout.paymentHeld'):t(paystackMobileMoney?'checkout.continuePaystack':'checkout.continueCard')}</button></div>
 </form>:null;
 const compactSummary=<aside className={journeyStyles.summary} aria-label={t('checkout.summary')}><div className={journeyStyles.summaryHeader}><div><p>{journey('summary')}</p><h2>{t('checkout.total',{amount:money(total)})}</h2></div><button type="button" className={journeyStyles.summaryToggle} aria-expanded={summaryExpanded} aria-controls="checkout-summary-details" onClick={()=>setSummaryExpanded(current=>!current)}>{journey(summaryExpanded?'summary.hide':'summary.show')} <span aria-hidden="true">{summaryExpanded?'−':'+'}</span></button></div><div id="checkout-summary-details" className={journeyStyles.summaryBody} data-expanded={summaryExpanded}>{eventId?<div className={journeyStyles.summaryLine}><span lang="en-KE">{event?.name}<small>{selectedTier?.name} × {qty}</small></span><strong>{money(total)}</strong></div>:<>{items.slice(0,3).map((item,index)=><div className={journeyStyles.summaryLine} key={index}><span className={journeyStyles.summaryProduct}><span className={journeyStyles.summaryImage}>{productFor(item)&&<ProductImage product={productFor(item)!} variant={item.variant}/>}</span><span lang="en-KE">{productFor(item)?.name||item.id}<small>{item.variant} × {item.qty}</small></span></span><strong>{money(amount(item)*item.qty)}</strong></div>)}{items.length>3&&<p className={journeyStyles.moreItems}>{journey('more',{count:items.length-3})}</p>}<div className={journeyStyles.summaryLine}><span>{fulfillmentMethod==='delivery'?t('fulfillment.delivery'):t('fulfillment.pickup')}</span><strong>{money(approvedQuote?.deliveryFee??deliveryFee)}</strong></div>{!!approvedQuote?.savings&&<div className={journeyStyles.summaryLine}><span>{t('checkout.savings')}</span><strong>−{money(approvedQuote.savings)}</strong></div>}</>}<div className={journeyStyles.summaryFoot}><p>{approvedQuote?t('checkout.confirmed'):t('checkout.confirmLater')}</p>{!eventId&&<a href="/cart">{t('cart.review')}</a>} <span aria-hidden="true"> · </span> <a href="/refund-policy">{t('refund.read')}</a></div></div></aside>;
 const guidedPayment=paymentForm&&<GuidedCheckout step={checkoutStep} ticket={!!eventId} busy={busy} headingRef={checkoutHeadingRef} summary={compactSummary} detailsNote={!contactRequired&&contactVisible?journey('contact.note'):undefined} single={!!eventId} dateline={eventId?copy('dateline.events',{count:1})+' · '+copy('dateline.tickets',{count:qty}):copy('dateline.items',{count:cartCount})} holdExpiresAt={eventId?holdExpiresAt:null} onHoldExpired={()=>setHoldExpired(true)}>{paymentForm}</GuidedCheckout>;
 return <section className={`modern-page ${view==='shop'?shopStyles.page:styles.page} ${view==='checkout'?journeyStyles.checkoutPage:''} ${view==='cart'?styles.cartPage:''}`}>
  {!embedded&&<CommerceIntro view={view} eventId={eventId} eventName={event?.name} selected={selected} cartCount={cartCount} categoryName={categoryName} featuredProduct={products.find(product=>product.id==='ugt-oversized-tee')}/>}
  {notice&&<div className={styles.notice} role="status"><span>{t(notice.key,notice.values)}</span><a href="/cart">{t('cart.view')}</a></div>}
  {loading&&<p className={styles.loading} role="status">{t('shop.loading')}</p>}
  {view==='checkout'&&savedAttempts.map(({provider,attempt})=>attempt&&<p key={provider} role="status">{attempt.orderId?<MessageText catalogue={commerceMessages} message="checkout.saved" values={{order:<a data-saved-payment={provider} href={'/pay/success?ref='+encodeURIComponent(attempt.orderId)}>{t('checkout.existing')}</a>}}/>:<button type="button" data-saved-payment={provider} disabled={busy} onClick={provider==='mpesa'?handleRecoverMpesa:handleRecoverCard}>{t('checkout.existing')}</button>}</p>)}
  {(view==='checkout'||eventId)&&<>{fulfillmentLoading?<p role="status">{t('checkout.loadingMethods')}</p>:!fulfillmentError&&!paymentAvailable&&!(eventId&&(loading||ticketLookupFailed))&&<p role="status">{t(eventId?'checkout.ticketsUnavailable':'checkout.onlineUnavailable')} <a href="/contact-us">{t('checkout.getHelp')}</a></p>}{fulfillmentError&&<div role="alert"><p>{t(fulfillmentError.key)}</p><button type="button" onClick={()=>setFulfillmentRetry(value=>value+1)}>{t('fulfillment.retry')}</button></div>}</>}
  {error&&<div className="modern-alert" role="alert">{ticketLookupFailed?<><strong>{t('tickets.checkFailed')}</strong> <a href="/book">{t('checkout.getHelp')}</a></>:t(error.key,error.values)} {!busy&&<button type="button" onClick={()=>setRetry(n=>n+1)}>{t('checkout.reload')}</button>}</div>}
  {payIssue&&<div className="modern-alert" role="alert" data-ticket-issue>{copy(payIssue.key,payIssue.values)}</div>}
  {heldPayment&&<div className="modern-alert" ref={reviewRef} tabIndex={-1} role="alert" data-held-payment={heldPayment.id}>
   <strong>{t(heldPayment.changedPrice?'checkout.totalChanged':'checkout.reviewSaved')}</strong>
   <p>{heldPayment.id} · {money(heldPayment.total)}</p>
   <a className="button" href={heldPayment.href}>{t('checkout.continueAmount',{amount:money(heldPayment.total)})}</a>
  </div>}
  {!loading&&!error&&view==='shop'&&!catalogue.some(product=>!product.preview)&&<div className={styles.empty}><ShopNoProductsNotice/></div>}
  {view==='shop'&&<ShopCatalogueView products={matches} categories={categories} availability={availability} search={search} sort={sort} category={categoryName||category} categoryPage={categoryName} printableNames={printableNames} onAvailability={setAvailability} onSearch={setSearch} onSort={setSort} onCategory={value=>{setSelected('');setCategory(value)}} onResetDiscovery={resetDiscovery} hasActiveDiscovery={!!(selected||search.trim()||category||availability!=='all'||sort!=='featured')} variationFor={variationFor} selectionFull={selectionFull} onVariation={(id,value)=>setVariants({...variants,[id]:value})} onName={(id,value)=>setPrintableNames({...printableNames,[id]:value})} onAdd={add}/>}
  {!loading&&!error&&view==='shop'&&catalogue.length>0&&!matches.length&&<div className={styles.empty} role="status"><h2>{selected?t('shop.unavailable'):t('shop.emptySearch')}</h2><p>{selected?t('shop.chooseAnother'):t('shop.trySearch')}</p>{categoryName?<a className="button" href="/shop">{t('shop.all')}</a>:<button type="button" className="button" onClick={resetDiscovery}>{t('shop.viewAll')}</button>}</div>}
  {view!=='shop'&&!eventId&&ready&&(!items.length?<div className={styles.empty}><h2>{t('cart.empty')}</h2><p>{t('cart.browse')}</p><a className="button" href="/shop">{t('shop.merch')}</a></div>:view==='checkout'&&!unavailable?guidedPayment:<div className={`${styles.transactionGrid} ${view==='cart'?styles.cartOnly:''}`}><section data-catalogue-aware="" className={styles.cartItems} aria-label={t('cart.items')}><h2>{view==='checkout'?t('cart.reviewItems'):t('cart.items')} · {cartCount}</h2>{items.map((i,index)=>{
   const product=productFor(i),chosen=product?.variants.find(variant=>variant.label===i.variant);
   const saved=!product&&(getOfficialMerchProduct(i.id)||findFanMerch(i.id))||undefined;
   const preview=saved&&getOfficialMerchImage(i.id,merchVariantColour(i.variant));
   const name=product?.name||saved?.name.replace(/^UGT /,'Urban Gang Tour ')||t('shop.merchandise');
   const needsVariant=!!product?.variants.length&&(!chosen||chosen.stock===0);
   return <article className={styles.cartLine} key={i.id+'-'+i.variant+'-'+index}><a href={'/shop/'+encodeURIComponent(i.id)} className={styles.cartImage} aria-label={t('product.view',{name})}>{product?<ProductImage product={product} variant={i.variant}/>:preview?<img alt={name} src={preview.src}/>:<span className={styles.imageEmpty}>{t('product.noImage')}</span>}</a><div><h2>{product?<a lang="en-KE" href={'/shop/'+encodeURIComponent(i.id)}>{product.name}</a>:pendingCatalogue?name:t('product.unavailable')}</h2><p>{i.variant?<span lang="en-KE">{i.variant} · </span>:''}{product&&!pendingCatalogue?money(amount(i))+' '+t('each'):t('cart.unpriced')}</p>
   {!!product?.variants.length&&<label>{t('product.sizeColour')}<select aria-label={t('product.variation',{name:product.name})} aria-invalid={needsVariant} disabled={busy} value={chosen?.label||''} onChange={e=>{const variant=e.target.value;if(!product.variants.some(option=>option.label===variant&&option.stock!==0))return;setItems(old=>old.map((line,n)=>n===index?{...line,variant}:line))}}><option value="" disabled>{t('cart.chooseVariant')}</option>{product.variants.map(option=><option key={option.label} value={option.label} disabled={option.stock===0}>{option.label}{option.stock===0?' · '+t('stock.out'):''}</option>)}</select></label>}
   {needsVariant&&<p role="alert" className={styles.error}>{t('cart.chooseVariant')}</p>}
   {i.printableName&&<p>{t('personalization.label')}: <strong lang="">{i.printableName}</strong> · {t('free')}</p>}<div className={styles.cartControls}><label>{t('quantity')} <input aria-label={t('quantity.for',{name:product?.name||i.id})} type="number" min={1} max={20} value={i.qty} onChange={e=>{setItems(old=>old.map((x,n)=>n===index?{...x,qty:Math.min(20,Math.max(1,Number(e.target.value)||1))}:x));}}/></label><button type="button" aria-label={t('remove.product',{name})} onClick={()=>{setItems(old=>old.filter((_,n)=>n!==index));}}>{t('remove')}</button></div>{product?.name_on_back_enabled&&<PrintedNameEditor id={'cart-name-'+index} value={i.printableName} disabled={busy} onSave={name=>{setItems(old=>old.map((line,n)=>{if(n!==index)return line;const {printableName:_previous,...base}=line;return {...base,...(name?{printableName:name}:{})}}));}}/>}</div></article>
  })}{view==='checkout'&&summary}</section>{view==='cart'?summary:paymentForm}</div>)}
  {eventId&&!loading&&!ticketLookupFailed&&(!event||!event.sellable)&&<div className={styles.empty}><h2>{t('tickets.closed')}</h2><a className="button" href="/events">{t('tickets.other')}</a></div>}
  {eventId&&guidedPayment}
 </section>
}
