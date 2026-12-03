import {NextResponse} from 'next/server';
import {clientIp,rateLimit,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {hasDb} from '@/lib/server/db';
import {ensureCustomerAccountSchema,validatedCurrentBuyer} from '@/lib/server/customer-account';
import {purchasesForBuyer} from '@/lib/server/magazine/store';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

/**
 * GET /api/magazine/library - the signed-in buyer's own paid magazine issues.
 * Roles: buyer (own rows only, by the server-validated session user id). 401 for anyone else.
 * 200 {issues:[{orderId,issueId,title,purchasedAt}]}. No contact details.
 */
export async function GET(req:Request){
 if(!rateLimit('magazine-library:'+clientIp(req),60,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return reply({error:'too_many_requests'},429);
 if(!hasDb())return reply({error:'db_not_configured'},503);
 try{
  await ensureCustomerAccountSchema();
  const buyer=await validatedCurrentBuyer(req);
  if(!buyer)return reply({error:'unauthorized'},401);
  return reply({issues:await purchasesForBuyer(buyer.id)});
 }catch{return reply({error:'magazine_unavailable'},503)}
}
