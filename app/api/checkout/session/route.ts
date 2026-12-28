import {checkoutScope} from '@/lib/server/checkout-scope';
import {NextResponse} from 'next/server';
import {sameOrigin} from '@/lib/server/origin';
import {clientIp,rateLimit,PURCHASE_NETWORK_LIMIT,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {CHECKOUT_COOKIE,checkoutCookieOptions,checkoutPrincipal,issueCheckoutSession} from '@/lib/server/checkout-session';
import {readTextBounded} from '@/lib/server/json-body';
import {CartHoldRefusal,cartHoldNetwork,cartHoldScope,parseCartHoldRequest,placeCartHold,readCartHolds} from '@/lib/server/ticket-inventory';

export const dynamic='force-dynamic';

// Public, same-origin. Establishes a signed guest scope, NOT an admin/buyer login.
// Callable by anyone (anon); a hold only ever belongs to the caller's own
// signed guest scope. Responses never contain contact details. Full contract:
// API.md, "POST /api/checkout/session".
//
// POST, empty body          -> {ok, created}: guest scope only (unchanged contract).
// POST {eventId, lines:[{tier,qty}]}
//                           -> {ok, created:false, hold, serverTime}: create/replace
//                              this session's hold on that event; lines:[] releases
//                              it (hold:null). Requires the guest cookie from the
//                              empty-body call (428 checkout_session_required).
//                              409 insufficient_stock | max_10_per_order |
//                              below_min | above_max | event_not_sellable |
//                              tier_not_sellable | hold_expired | hold_limit_reached;
//                              400 invalid_hold; 429; 503 holds_busy | holds_unavailable.
// GET ?eventId=             -> {ok, holds, serverTime}: active holds for this
//                              session (they survive reloads), lapsed ones dropped.
const reply=(data:object,status=200,headers:Record<string,string>={})=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});

export async function POST(req:Request){
 if(!sameOrigin(req))return reply({error:'bad_origin'},403);
 const text=req.body?await readTextBounded(req,4096):{ok:true as const,value:''};
 if(!text.ok)return reply({error:text.error},text.status);
 if(!text.value.trim()){
  if(!rateLimit('checkout-session:'+clientIp(req),30,60000,req,PURCHASE_NETWORK_LIMIT))return reply({error:'too_many_requests'},429);
  const owner=checkoutPrincipal(req);
  const scopeHeaders=(principal:string)=>({'X-Checkout-Scope':checkoutScope(principal)});
  if(owner)return reply({ok:true,created:false},200,scopeHeaders(owner));
  // A recovery check must never manufacture a replacement guest session.
  if(req.headers.get('X-Checkout-Recovery')==='1')return reply({error:'checkout_recovery_session_lost'},428);
  try{const {token,principal}=issueCheckoutSession(),response=reply({ok:true,created:true},200,scopeHeaders(principal));response.cookies.set(CHECKOUT_COOKIE,token,checkoutCookieOptions(req));return response}
  catch{return reply({error:'checkout_session_unavailable'},503)}
 }
 // Hold writes: 60 per device per minute (crowd tier) on the network backstop.
 if(!rateLimit('checkout-hold:'+clientIp(req),60,60000,req,PURCHASE_NETWORK_LIMIT))return reply({error:'too_many_requests'},429);
 let body:unknown;
 try{body=JSON.parse(text.value)}catch{return reply({error:'invalid_hold'},400)}
 let request:ReturnType<typeof parseCartHoldRequest>;
 try{request=parseCartHoldRequest(body)}
 catch(error){return error instanceof CartHoldRefusal?reply({error:error.code},error.status):reply({error:'invalid_hold'},400)}
 const principal=checkoutPrincipal(req);
 if(!principal){
  if(!request.lines.length)return reply({ok:true,created:false,hold:null,serverTime:new Date().toISOString()});
  // Holds never mint a session: the guest scope comes only from the strict
  // empty-body call above, so a cookie-less script cannot mint one per hold.
  return reply({error:'checkout_session_required'},428);
 }
 // Per guest session too, keyed on the signed principal (not client-chosen):
 // rotating the device cookie no longer buys a fresh hold-write budget.
 if(!rateLimit('checkout-hold-owner:'+cartHoldScope(principal).slice(0,32),20,60000))return reply({error:'too_many_requests'},429);
 try{
  const hold=await placeCartHold(principal,request,{network:cartHoldNetwork(clientIp(req))});
  return reply({ok:true,created:false,hold,serverTime:new Date().toISOString()});
 }catch(error){
  if(error instanceof CartHoldRefusal)return reply({error:error.code},error.status,error.status===503?{'Retry-After':'2'}:{});
  return reply({error:'holds_unavailable'},503);
 }
}

export async function GET(req:Request){
 if(!rateLimit('checkout-hold-read:'+clientIp(req),120,60000,req,PUBLIC_READ_NETWORK_LIMIT))return reply({error:'too_many_requests'},429);
 const url=new URL(req.url);
 if([...url.searchParams.keys()].some(key=>key!=='eventId'))return reply({error:'unexpected_parameter'},400);
 const eventId=url.searchParams.get('eventId')??undefined;
 if(eventId!==undefined&&!/^[A-Za-z0-9_-]{1,80}$/.test(eventId))return reply({error:'invalid_event'},400);
 const principal=checkoutPrincipal(req),serverTime=new Date().toISOString();
 if(!principal)return reply({ok:true,holds:[],serverTime});
 try{return reply({ok:true,holds:await readCartHolds(principal,eventId),serverTime})}
 catch{return reply({error:'holds_unavailable'},503)}
}
