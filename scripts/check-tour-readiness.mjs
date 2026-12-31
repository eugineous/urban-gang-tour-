// Anonymous GETs only. Never log response bodies, redirects, credentials or customer data.
import {catalogueResult} from '../ai-ops/catalogue.mjs';
import {pathToFileURL} from 'node:url';
const endpoints={
  runtime:'/api/health',
  events:'/api/site-data/events',
  products:'/api/site-data/products',
};
export async function checkReadiness(fetcher=fetch,timeout=12000){
  const results=await Promise.all(Object.entries(endpoints).map(async ([key,path])=>{
    const signal=AbortSignal.timeout(timeout);
    try{
      const response=await fetcher('https://urbangangtour.co.ke'+path,{
        method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',signal,
        headers:{Accept:'application/json'},
      });
      if(key!=='runtime')return [key,await catalogueResult(response,key)];
      const http=response.status;
      if(http!==200||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){
        await response.body?.cancel();
        return [key,{http,state:http===200?'unexpected_response':'unavailable'}];
      }
      const body=await response.json().catch(()=>null);
      if(body?.ok!==true)return [key,{http,state:'unexpected_response'}];
      return [key,{http,state:'responding'}];
    }catch{
      return [key,{state:signal.aborted?'timeout':'unreachable'}];
    }
  }));
  const checks=Object.fromEntries(results);
  const readable=checks.runtime.state==='responding'&&['products','events'].every(key=>['readable','empty'].includes(checks[key].state));
  return {checkedAt:new Date().toISOString(),scope:'public catalogue reads',readable,checks};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=await checkReadiness();
  console.log(JSON.stringify(report,null,2));
  if(!report.readable)process.exitCode=1;
}
