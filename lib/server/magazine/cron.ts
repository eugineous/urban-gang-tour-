// One scheduler pass for the magazine (called every 15-minute slot):
//  1. only for explicit issue creation on the 1st (Africa/Nairobi), build the previous month's issue if it does
//     not exist yet, then ask GitHub Actions to render it;
//  2. every pass, retry any unsent "your issue is ready" emails.
// Both steps are idempotent, so overlapping or repeated ticks change nothing.
import {buildMagazineIssue,dueIssue,type BuildDeps} from './build';
import {deliverPendingMagazineEmails} from './access';
import {dispatchMagazineRender} from './dispatch';

type MagazineCronBase={due:string|null;build:string;render?:string};
type DeliveryCounts={sent:number;failed:number};
export type MagazineCronResult=MagazineCronBase&({ok:true;emails:DeliveryCounts}|{ok:false;error:'magazine_delivery_unavailable';emails:null}|{ok:false;error:'magazine_delivery_failed';emails:DeliveryCounts});
export async function runMagazineCron(now:number,deps:BuildDeps&{createIssue?:boolean;dispatch?:(issueId:string)=>Promise<string>}={}):Promise<MagazineCronResult>{
 // Keep paid delivery retries active after general publishing retires.
 const due=deps.createIssue===true?dueIssue(now):null;
 let build='not_due',render:string|undefined;
 if(due){
  const result=await buildMagazineIssue(due,{},deps);
  build=result.ok?(result.built?'built':result.code):result.code;
  if(result.ok&&result.built)render=await (deps.dispatch??dispatchMagazineRender)(due);
 }
 const result={due,build,...(render?{render}:{})};
 // An unavailable paid-delivery queue is not an empty queue. Preserve the
 // existing idempotent retry and never claim successful delivery on failure.
 try{
  const emails=await deliverPendingMagazineEmails(10);
  return emails.failed>0?{...result,ok:false,error:'magazine_delivery_failed',emails}:{...result,ok:true,emails};
 }catch{return {...result,ok:false,error:'magazine_delivery_unavailable',emails:null}}
}
