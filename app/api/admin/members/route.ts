import {NextResponse} from 'next/server';
import {hasPerm,isAdmin} from '@/lib/server/session';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {hasDb} from '@/lib/server/db';
import {listMemberships} from '@/lib/server/membership';
export const dynamic='force-dynamic';

/**
 * GET /api/admin/members - Urban Gang memberships, newest first, with contact details.
 * Roles: super_admin, or crew_admin with the `orders` permission (401 signed out, 403 otherwise).
 * Rate limit: 60/min per IP. 200 {members:[{memberNumber,tier,status,name,email,phone,amountKes,paidAt,expiresAt}]}
 */
export async function GET(req:Request){
 if(!isAdmin(req))return NextResponse.json({error:'unauthorized'},{status:401});
 if(!hasPerm(req,'orders'))return NextResponse.json({error:'forbidden'},{status:403});
 if(!rateLimit('admin-members:'+clientIp(req),60,60_000))return NextResponse.json({error:'too_many_requests'},{status:429});
 if(!hasDb())return NextResponse.json({members:[]});
 try{return NextResponse.json({members:await listMemberships()},{headers:{'Cache-Control':'private, no-store'}})}
 catch{return NextResponse.json({error:'members_unavailable'},{status:503})}
}
