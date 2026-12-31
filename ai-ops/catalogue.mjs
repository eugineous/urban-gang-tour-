// Both the owner watch and the release check consume anonymous public responses.
// Keep only counts and fixed status codes. Never retain catalogue rows or errors.
export async function catalogueResult(response,key){
 const http=response.status;
 const unexpected={http,state:'unexpected_response'};
 if(http!==200||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){
  await response.body?.cancel();
  return http===200?unexpected:{http,state:'unavailable'};
 }
 const body=await response.json().catch(()=>null);
 if(body?.ok!==true||body.error)return unexpected;
 const rows=body[key];
 if(!Array.isArray(rows)||rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)||!Object.keys(row).length))return unexpected;
 return {http,state:rows.length?'readable':'empty',count:rows.length};
}
