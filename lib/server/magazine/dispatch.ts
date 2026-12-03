// Asks GitHub Actions to render an issue (.github/workflows/magazine.yml) right
// after it is built, using the same GH_DISPATCH_TOKEN the scheduler already
// uses for the news refresh workflow. Optional: without the token the
// workflow's own monthly schedule (03:00 UTC on the 1st) renders the issue.
import {isIssueId} from '@/lib/shared/magazine';

const DISPATCH_URL='https://api.github.com/repos/eugineous/urban-gang-tour-/actions/workflows/magazine.yml/dispatches';
export async function dispatchMagazineRender(issueId:string,fetcher:typeof fetch=fetch):Promise<'dispatched'|'not_configured'|'failed'>{
 const token=process.env.GH_DISPATCH_TOKEN;
 if(!token||!isIssueId(issueId))return 'not_configured';
 try{
  const response=await fetcher(DISPATCH_URL,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10_000),headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'site-scheduler','X-GitHub-Api-Version':'2022-11-28'},body:JSON.stringify({ref:'main',inputs:{issue:issueId}})});
  await response.arrayBuffer().catch(()=>undefined);
  return response.ok?'dispatched':'failed';
 }catch{return 'failed'}
}
