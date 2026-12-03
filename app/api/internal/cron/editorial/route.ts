import {after,NextResponse} from 'next/server';
import {cronSecretMatches} from '@/lib/server/cron-auth';
import {releaseDueEditorial} from '@/lib/server/editorial';
import {importStagedEditorialLibrary,recordEditorialHeartbeat,applyStagedOwnerEditorialApproval,applyStagedEditorialCompletion,applyStagedStoryArtwork,applyStagedLegacyMerchRetirement,applyStagedColorBlastActivation} from '@/lib/server/editorial-library';
import {invalidate} from '@/lib/server/microcache';
import {editorialSlug} from '@/lib/editorial-import';
import {pingIndexNow} from '@/lib/server/indexnow';
export const dynamic='force-dynamic';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

type StepResult=Record<string,unknown>;
/**
 * A code-only description of why something threw, safe for logs: an internal
 * error code (db_not_configured, database_unavailable), a Postgres SQLSTATE
 * (sqlstate_57014 = statement timeout, sqlstate_55P03 = lock not available),
 * or the error class. Never the message text, which can carry connection
 * strings or row data.
 */
function failureCause(error:unknown):string{
  if(error&&typeof error==='object'){
    const message=(error as {message?:unknown}).message,code=(error as {code?:unknown}).code;
    if(typeof message==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(message))return message;
    if(typeof code==='string'&&/^[0-9A-Z]{5}$/.test(code))return 'sqlstate_'+code;
    if(typeof code==='string'&&/^[A-Z][A-Z0-9_]{1,40}$/.test(code))return 'code_'+code;
    const name=(error as {name?:unknown}).name;
    if(typeof name==='string'&&/^[A-Za-z]{1,40}$/.test(name))return name;
  }
  return 'unknown';
}
/**
 * Each operator-staged KV step is independent: the staged keys are never
 * deleted, so one malformed or stale payload used to fail every tick and stop
 * already-approved scheduled stories from going out. A failing step now reports
 * {staged:true,ok:false,error:'<step>_failed'} and the run continues; nothing
 * unapproved is released because releaseDueEditorial only releases approved items.
 */
async function step(name:string,run:()=>Promise<StepResult>,degraded:string[]):Promise<StepResult>{
  try{return await run();}
  catch(error){degraded.push(name);console.warn('[editorial-monitor] staged step failed:',name,failureCause(error));return {staged:true,ok:false,error:name+'_failed'};}
}

/**
 * POST /api/internal/cron/editorial — scheduler only (the Worker's scheduled() handler, scheduler.mjs,
 * every 15-minute slot; site-cron.yml remains a manual fallback).
 * Roles: none. Auth: x-ugt-cron must equal UGT_CRON_SECRET (401 otherwise).
 * 200 {ok:true,released,held,library,completion,ownerApproval,artwork,merchRetirement,colourBlastActivation,degraded?:string[]}.
 * 503 {error:'editorial_check_failed'} only when the due-release check itself fails.
 */
export async function POST(req:Request){
  const secret=process.env.UGT_CRON_SECRET||'',given=req.headers.get('x-ugt-cron')||'';
  if(!secret)return reply({error:'editorial_scheduler_not_configured'},503);
  if(!cronSecretMatches(given,secret))return reply({error:'unauthorized'},401);
  // Which phase threw, so the 503 log names the step and its cause (codes only).
  let phase='staged_steps';
  try{
    const degraded:string[]=[];
    const library=await step('library',importStagedEditorialLibrary,degraded);
    const completion=await step('completion',applyStagedEditorialCompletion,degraded);
    const ownerApproval=await step('owner_approval',applyStagedOwnerEditorialApproval,degraded);
    const artwork=await step('artwork',applyStagedStoryArtwork,degraded);
    const merchRetirement=await step('merch_retirement',applyStagedLegacyMerchRetirement,degraded);
    const colourBlastActivation=await step('colour_blast_activation',applyStagedColorBlastActivation,degraded);
    phase='release_due';
    const {releasedSlugs,...outcome}=await releaseDueEditorial();
    phase='finalize';
    const paths=Array.isArray(releasedSlugs)?releasedSlugs.filter(editorialSlug).map(slug=>'/news/'+slug):[];
    if(outcome.released>0&&paths.length){
      // Crawl hints cannot publish, roll back or change the scheduler result.
      // Neither a future/held brief nor an editorial source payload is sent.
      try{after(async()=>{try{await pingIndexNow(['/','/news',...paths]);}catch{console.warn('[editorial-indexing] crawl notification unavailable');}});}
      catch{console.warn('[editorial-indexing] background notification unavailable');}
    }
    const result={ok:true,...outcome,library,completion,ownerApproval,artwork,merchRetirement,colourBlastActivation,...(degraded.length?{degraded}:{})};
    // The heartbeat is monitoring only; a KV write failure never turns a completed release into a 503.
    await recordEditorialHeartbeat(result).catch(()=>console.warn('[editorial-monitor] heartbeat unavailable'));
    invalidate('blog-published-posts');invalidate('blog-published-post-summaries');invalidate('site-posts');
    return reply(result);
  }catch(error){
    await recordEditorialHeartbeat({ok:false,error:'editorial_check_failed'}).catch(()=>{});
    console.error('[editorial-monitor] check failed; no unapproved item released',phase,failureCause(error));
    return reply({error:'editorial_check_failed'},503);
  }
}
