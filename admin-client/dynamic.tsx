import {lazy,Suspense,type ComponentType} from 'react';
type Options={ssr?:boolean;loading?:ComponentType<any>};
export default function dynamic(loader:()=>Promise<any>,options:Options={}){
 const Lazy=lazy(async()=>{const m=await loader();return {default:m.default??m}});
 const Loading=options.loading;
 return function DeferredTool(props:any){return <Suspense fallback={Loading?<Loading/>:null}><Lazy {...props}/></Suspense>};
}
