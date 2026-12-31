// Compatibility for the current production Next bundle while the source route
// is rebuilt. Never fabricate a compensating count when the ticket query failed.
// Authorization and the underlying read continue through the existing gate.
export async function normalizeTodaySalesResponse(response,request){
 const url=new URL(request.url);
 if(request.method!=='GET'||url.pathname!=='/api/admin/data'||url.searchParams.get('view')!=='today'||response.status!==200||!response.headers.get('content-type')?.includes('application/json'))return response;
 let data;try{data=await response.clone().json()}catch{return response}
 if(data?.ok!==true||!data.today||data.today.ticketsIssued!==null||data.today.complimentaryTickets===null)return response;
 const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');headers.delete('etag');headers.set('Cache-Control','private, no-store');
 return Response.json({...data,today:{...data.today,complimentaryTickets:null}},{status:response.status,headers});
}
