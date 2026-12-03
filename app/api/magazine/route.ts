import {NextResponse} from 'next/server';
import {clientIp,rateLimit,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {publishedIssueList} from '@/lib/server/magazine/public';
export const dynamic='force-dynamic';

/**
 * GET /api/magazine - public (anon) list of published issues.
 * Roles: anyone. Rate limit: per device with the public-read network backstop.
 * 200 {issues:[{id,title,monthLabel,priceKes,publishedAt,cover:{headline,standfirst,coverLines,image,slide},contents,pageCount}]}
 * Never returns storage keys, PDFs or buyer data.
 */
export async function GET(req:Request){
 if(!rateLimit('magazine-read:'+clientIp(req),120,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return NextResponse.json({error:'too_many_requests'},{status:429});
 try{return NextResponse.json({issues:await publishedIssueList()},{headers:{'Cache-Control':'public, max-age=60, s-maxage=60'}})}
 catch{return NextResponse.json({error:'magazine_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})}
}
