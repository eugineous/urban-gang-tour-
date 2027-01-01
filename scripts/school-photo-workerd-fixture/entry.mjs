import {handleRestrictedSchoolPhotos,restrictedSchoolRuntime,schoolPhotoRateStorage,qrImage} from './ugt-restricted-school-runtime.mjs';
export class FixtureLimiter{constructor(state){this.state=state;}fetch(req){return schoolPhotoRateStorage(this.state.storage,req);}async alarm(){const s=this.state.storage;for(const [k,v] of await s.list())if(v.reset<=Date.now())await s.delete(k);}}
const live={fetch:async req=>{const cookie=req.headers.get('cookie');return Response.json(cookie==='ugt_admin=fixture-owner'?{ok:true,email:'owner@example.invalid',scope:'super_admin'}:{ok:false},{status:cookie==='ugt_admin=fixture-owner'?200:401});}};
export default {async fetch(req,env,ctx){const u=new URL(req.url);if(u.hostname==='school-photo-rate.internal')return new Response('not found',{status:404});
 const actor=req.headers.get('x-fixture-actor'),current=actor==='owner'?{version:2,email:'owner@example.invalid',token:'fixture-owner'}:actor==='staff'?{version:2,email:'staff@example.invalid',token:'fixture-staff'}:null;
 if(u.pathname==='/fixture/qr')return new Response(qrImage('https://urbangangtour.co.ke/gallery/school-koinange'));
 if(u.pathname==='/fixture/budget'){const stub=env.UGT_RATE_LIMITER.get(env.UGT_RATE_LIMITER.idFromName('fixture-budget'));return stub.fetch('https://school-photo-rate.internal/',{method:'POST',body:JSON.stringify({scope:'school-photo-attempt'})});}
 const actualEnv={...env,...(req.headers.get('x-fixture-fail')==='db'?{FAIL_DB:'yes'}:req.headers.get('x-fixture-fail')==='rate'?{UGT_RATE_LIMITER:undefined}:{})};
 return (req.headers.get('x-fixture-disabled')?await handleRestrictedSchoolPhotos(req,current,live,actualEnv,ctx):await restrictedSchoolRuntime(req,current,live,actualEnv,ctx,true))||new Response('unrelated',{status:418});}};
