import {NextResponse} from 'next/server';
import {sameOrigin} from '@/lib/server/origin';
import {clientIp,rateLimit,PURCHASE_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {readJsonObject} from '@/lib/server/json-body';
import {hasDb} from '@/lib/server/db';
import {checkoutMembership} from '@/lib/server/membership-checkout';
export const dynamic='force-dynamic';
export const runtime='nodejs';

/**
 * POST /api/membership/checkout - join or renew the Urban Gang through Paystack (M-PESA or card).
 * Roles: anyone (guest or signed-in buyer); same-origin only; requires the signed guest
 * checkout cookie from POST /api/checkout/session (428 otherwise).
 * Rate limit: 8/min per device on the purchase network backstop.
 * Body (strict, unknown fields 400): {tier:'fan'|'insider'|'vip',email,name,phone,idempotencyKey(32-128 [A-Za-z0-9_-]),paymentMethod?:'card'|'mobile_money'}
 * Price: the server tier table (fan 5, insider 50, vip 100 KES); no amount is accepted from the browser.
 * 200 {ok,orderId,total,attemptState:'ready',authorizationUrl} | 202 {ok,orderId,total,attemptState}
 * 400 validation | 409 attempt_request_conflict | 428 | 429 | 503 card_not_configured|membership_checkout_unavailable
 */
export async function POST(req:Request){
 if(!sameOrigin(req))return NextResponse.json({error:'bad_origin'},{status:403});
 if(!rateLimit('membership-checkout:'+clientIp(req),8,60_000,req,PURCHASE_NETWORK_LIMIT))return NextResponse.json({error:'too_many_requests'},{status:429});
 const body=await readJsonObject(req,4096);
 if(!body.ok)return NextResponse.json({error:body.error},{status:body.status});
 if(!hasDb())return NextResponse.json({error:'db_not_configured'},{status:503});
 return checkoutMembership(req,body.value);
}
