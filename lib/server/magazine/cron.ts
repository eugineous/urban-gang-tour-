// One scheduler pass for the magazine (called every 15-minute slot):
//  1. on the 1st (Africa/Nairobi), build the previous month's issue if it does
//     not exist yet, then ask GitHub Actions to render it;
//  2. every pass, retry any unsent "your issue is ready" emails.
// Both steps are idempotent, so overlapping or repeated ticks change nothing.
import {buildMagazineIssue,dueIssue,type BuildDeps} from './build';
import {deliverPendingMagazineEmails} from './access';
import {dispatchMagazineRender} from './dispatch';

export type MagazineCronResult={ok:true;due:string|null;build:string;render?:string;emails:{sent:number;failed:number}};
export async function runMagazineCron(now:number,deps:BuildDeps&{dispatch?:(issueId:string)=>Promise<string>}={}):Promise<MagazineCronResult>{
 const due=dueIssue(now);
 let build='not_due',render:string|undefined;
 if(due){
  const result=await buildMagazineIssue(due,{},deps);
  build=result.ok?(result.built?'built':result.code):result.code;
  if(result.ok&&result.built)render=await (deps.dispatch??dispatchMagazineRender)(due);
 }
 const emails=await deliverPendingMagazineEmails(10).catch(()=>({sent:0,failed:0}));
 return {ok:true,due,build,...(render?{render}:{}),emails};
}
