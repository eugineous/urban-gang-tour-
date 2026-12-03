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
 * Each operator-staged KV step is independent: the staged keys are never
 * deleted, so one malformed or stale payload used to fail every tick and stop
 * already-approved scheduled stories from going out. A failing step now reports
 * {staged:true,ok:false,error:'<step>_failed'} and the run continues; nothing
 * unapproved is released because releaseDueEditorial only releases approved items.
 */
async function step(name:string,run:()=>Promise<StepResult>,degraded:string[]):Promise<StepResult>{
  try{return await run();}
  catch{degraded.push(name);console.warn('[editorial-monitor] staged step failed:',name);return {staged:true,ok:false,error:name+'_failed'};}
}

/**
 * POST /api/internal/cron/editorial — scheduler only (GitHub Actions site-cron.yml).
 * Roles: none. Auth: x-ugt-cron must equal UGT_CRON_SECRET (401 otherwise).
 * 200 {ok:true,released,held,library,completion,ownerApproval,artwork,merchRetirement,colourBlastActivation,degraded?:string[]}.
 * 503 {error:'editorial_check_failed'} only when the due-release check itself fails.
 */
export async function POST(req:Request){
  const secret=process.env.UGT_CRON_SECRET||'',given=req.headers.get('x-ugt-cron')||'';
  if(!secret)return reply({error:'editorial_scheduler_not_configured'},503);
  if(!cronSecretMatches(given,secret))return reply({error:'unauthorized'},401);
  try{
    const degraded:string[]=[];
    const library=await step('library',importStagedEditorialLibrary,degraded);
    const completion=await step('completion',applyStagedEditorialCompletion,degraded);
    const ownerApproval=await step('owner_approval',applyStagedOwnerEditorialApproval,degraded);
    const artwork=await step('artwork',applyStagedStoryArtwork,degraded);
    const merchRetirement=await step('merch_retirement',applyStagedLegacyMerchRetirement,degraded);
    const colourBlastActivation=await step('colour_blast_activation',applyStagedColorBlastActivation,degraded);
    const {releasedSlugs,...outcome}=await releaseDueEditorial();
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
  }catch{
    await recordEditorialHeartbeat({ok:false,error:'editorial_check_failed'}).catch(()=>{});
    console.error('[editorial-monitor] check failed; no unapproved item released');
    return reply({error:'editorial_check_failed'},503);
  }
}
