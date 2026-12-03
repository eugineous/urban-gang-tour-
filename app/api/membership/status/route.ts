import {NextResponse} from 'next/server';
import {clientIp,rateLimit,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {hasDb} from '@/lib/server/db';
import {membershipForOrder,settleMembershipIfPaid} from '@/lib/server/membership';
export const dynamic='force-dynamic';

/**
 * GET /api/membership/status?ref=ORD-... - the success page's poll.
 * Roles: anyone holding the order reference (the Paystack return link is the capability).
 * Returns only the tier, state, member number and expiry for that order: never contact details.
 * Rate limit: 60/min per device on the public-read backstop.
 * 200 {tier,tierName,status:'pending'|'active',memberNumber,expiresAt} | 400 invalid_ref | 404 not_found | 429 | 503
 */
export async function GET(req:Request){
 if(!rateLimit('membership-status:'+clientIp(req),60,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return NextResponse.json({error:'too_many_requests'},{status:429});
 const ref=new URL(req.url).searchParams.get('ref')||'';
 if(!/^ORD-[A-Z0-9-]{4,60}$/.test(ref))return NextResponse.json({error:'invalid_ref'},{status:400});
 if(!hasDb())return NextResponse.json({error:'db_not_configured'},{status:503});
 try{
  let membership=await membershipForOrder(ref);
  // A late webhook: ask Paystack directly, at most 6 times a minute per order.
  if(membership?.status==='pending'&&rateLimit('membership-verify:'+ref,6,60_000)){await settleMembershipIfPaid(ref).catch(()=>undefined);membership=await membershipForOrder(ref)}
  return membership?NextResponse.json(membership,{headers:{'Cache-Control':'private, no-store'}}):NextResponse.json({error:'not_found'},{status:404});
 }catch{return NextResponse.json({error:'membership_unavailable'},{status:503})}
}
