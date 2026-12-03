import {NextResponse} from 'next/server';
import {hasDb} from '@/lib/server/db';
import {verifyAdminSession,hasPerm,adminActor} from '@/lib/server/session';
import {requireOrigin} from '@/lib/server/origin';
import {listPromoterCodes,savePromoterCode,validatePromoterInput} from '@/lib/server/affiliate-program';
export const dynamic='force-dynamic';
// Promoter codes (Release 4). Roles: super_admin, or crew_admin with the
// `people` (affiliates) or `ops_promos` (discount codes) module. Everyone else 403.
// Setting money owed to promoters (rewardKes, cap) additionally needs
// super_admin or the `ops_payouts` module: 403 payout_permission_required.
// Owner name and phone appear only here, never on a public endpoint.
async function authorized(req:Request){return await verifyAdminSession(req)&&(hasPerm(req,'people')||hasPerm(req,'ops_promos'))}
const noStore={'Cache-Control':'private, no-store'};
const STATUS:Record<string,number>={code_exists:409,code_conflict:409,code_not_found:404};
export async function GET(req:Request){
 if(!await authorized(req))return NextResponse.json({error:'forbidden'},{status:403});
 if(!hasDb())return NextResponse.json({error:'unavailable'},{status:503});
 try{return NextResponse.json({codes:await listPromoterCodes()},{headers:noStore})}catch{return NextResponse.json({error:'unavailable'},{status:503})}
}
async function write(req:Request,mode:'create'|'update'){
 if(!requireOrigin(req)||!await authorized(req))return NextResponse.json({error:'forbidden'},{status:403});
 const body=await req.json().catch(()=>null);
 const parsed=validatePromoterInput(body,mode);
 if(!parsed.ok)return NextResponse.json({error:parsed.error},{status:400});
 if((parsed.value.rewardKes!==undefined||parsed.value.cap!==undefined)&&!hasPerm(req,'ops_payouts'))return NextResponse.json({error:'payout_permission_required'},{status:403});
 if(!hasDb())return NextResponse.json({error:'unavailable'},{status:503});
 try{return NextResponse.json({code:await savePromoterCode(parsed.value,mode,adminActor(req))},{status:mode==='create'?201:200,headers:noStore})}
 catch(error){const message=error instanceof Error?error.message:'';return NextResponse.json({error:STATUS[message]?message:'unavailable'},{status:STATUS[message]??503})}
}
export function POST(req:Request){return write(req,'create')}
export function PATCH(req:Request){return write(req,'update')}
