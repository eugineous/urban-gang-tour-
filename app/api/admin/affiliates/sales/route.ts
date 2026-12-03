import {NextResponse} from 'next/server';
import {hasDb,q} from '@/lib/server/db';
import {verifyAdminSession,hasPerm,adminActor} from '@/lib/server/session';
import {normalizePromoterCode,promoterSales,promoterSalesCsv} from '@/lib/server/affiliate-program';
export const dynamic='force-dynamic';
// Paid sales per promoter code, as JSON or CSV (?format=csv). Optional ?code=ABC;
// without it, all codes. Roles: super_admin, or crew_admin with `people` or
// `ops_promos`. Payer phones are masked. Every read is audit-logged.
export async function GET(req:Request){
 if(!await verifyAdminSession(req)||!(hasPerm(req,'people')||hasPerm(req,'ops_promos')))return NextResponse.json({error:'forbidden'},{status:403});
 const url=new URL(req.url);
 if([...url.searchParams.keys()].some(k=>k!=='code'&&k!=='format'))return NextResponse.json({error:'unknown_parameter'},{status:400});
 const rawCode=url.searchParams.get('code'),format=url.searchParams.get('format')||'json';
 const code=rawCode===null?null:normalizePromoterCode(rawCode);
 if(rawCode!==null&&!code)return NextResponse.json({error:'invalid_code'},{status:400});
 if(format!=='json'&&format!=='csv')return NextResponse.json({error:'invalid_format'},{status:400});
 if(!hasDb())return NextResponse.json({error:'unavailable'},{status:503});
 try{
  const sales=await promoterSales(code);
  await q('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb)',[adminActor(req),format==='csv'?'affiliate.sales_export':'affiliate.sales_view',JSON.stringify({code,rows:sales.length})]);
  if(format==='csv')return new Response(promoterSalesCsv(sales),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="ugt-affiliate-sales-${code??'all'}-${new Date().toISOString().slice(0,10)}.csv"`,'Cache-Control':'private, no-store'}});
  return NextResponse.json({code,sales},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'unavailable'},{status:503})}
}
