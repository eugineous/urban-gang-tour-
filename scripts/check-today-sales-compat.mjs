import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeTodaySalesResponse} from '../control-workspaces/today-sales-compat.mjs';
const req=(path='/api/admin/data?view=today',method='GET')=>new Request('https://urbangangtour.co.ke'+path,{method});
const value=(issued,comp)=>({ok:true,today:{day:'2027-01-01',paidOrders:2,revenue:500,pendingOrders:1,ticketsIssued:issued,complimentaryTickets:comp}});
test('production compatibility suppresses only an unverified complimentary count',async()=>{
 const result=Response.json(value(null,0),{headers:{'Cache-Control':'private','X-Test':'preserved','content-length':'12'}});
 const corrected=await normalizeTodaySalesResponse(result,req());
 assert.equal(corrected.status,200);assert.deepEqual(await corrected.json(),value(null,null));assert.equal(corrected.headers.get('cache-control'),'private, no-store');assert.equal(corrected.headers.get('x-test'),'preserved');assert.equal(corrected.headers.get('content-length'),null);
});
test('real zeros, accepted nonzero counts, other routes and authorization failures unchanged',async()=>{
 for(const [data,request,status] of [[value(0,0),req(),200],[value(9,3),req(),200],[value(null,null),req(),200],[value(null,0),req('/api/admin/data?view=orders'),200],[value(null,0),req('/api/admin/data?view=today','POST'),200],[{error:'unauthorized'},req(),401],[{error:'unavailable'},req(),503]]){
  const response=Response.json(data,{status});assert.equal(await normalizeTodaySalesResponse(response,request),response);
 }
});
