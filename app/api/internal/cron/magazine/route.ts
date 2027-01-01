import {NextResponse} from 'next/server';
import {cronSecretMatches} from '@/lib/server/cron-auth';
import {hasDb} from '@/lib/server/db';
import {runMagazineCron} from '@/lib/server/magazine/cron';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

/**
 * POST /api/internal/cron/magazine - scheduler only (scheduler.mjs SITE_JOBS,
 * every 15-minute slot). Roles: none. Auth: x-ugt-cron must equal
 * UGT_CRON_SECRET (constant-time, lib/server/cron-auth.ts) -> 401 otherwise.
 * Empty body. Scheduled runs only retry previously paid purchase delivery;
 * issue creation remains explicit and is never triggered by this route.
 * 200 {ok:true,due:'YYYY-MM'|null,build,render?,emails:{sent,failed}}.
 * 503 disabled/not configured, unavailable delivery queue (emails:null),
 * known partial delivery failure (actual counts) or magazine_cron_failed.
 */
export async function POST(req:Request){
 const secret=process.env.UGT_CRON_SECRET||'';
 if(!secret)return reply({error:'magazine_not_configured'},503);
 if(!cronSecretMatches(req.headers.get('x-ugt-cron'),secret))return reply({error:'unauthorized'},401);
 if(process.env.UGT_MAGAZINE_ENABLED==='false')return reply({error:'magazine_disabled'},503);
 if(!hasDb())return reply({error:'magazine_not_configured'},503);
 try{const result=await runMagazineCron(Date.now());return reply(result,result.ok?200:503)}
 catch{
  console.error('[magazine] cron failed','job_failed');
  return reply({error:'magazine_cron_failed'},503);
 }
}
