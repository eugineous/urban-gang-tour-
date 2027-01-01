// Owner issuance is deliberately not exposed as a production route. The
// caller must supply a verified per-operation owner authorization callback.
import {createHmac,randomBytes} from 'node:crypto';
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',id=/^[a-f0-9]{32}$/;
const hash=(secret,code)=>createHmac('sha256',secret).update('code\0'+code).digest('hex');
export function createSchoolPhotoOwnerReview({authority,verifyOwner,secret,enabled=false,now=Date.now}={}){
 async function authorized(req){return enabled&&typeof secret==='string'&&secret.length>=32&&authority&&typeof verifyOwner==='function'&&await verifyOwner(req)===true;}
 return {
  async issue(req,{album,assetIds,expiresAt}={}){
   if(!await authorized(req))return null;
   const expiry=typeof expiresAt==='string'?Date.parse(expiresAt):NaN;
   if(!id.test(album)||!Array.isArray(assetIds)||assetIds.length<1||assetIds.length>500||new Set(assetIds).size!==assetIds.length||assetIds.some(a=>!id.test(a))||!Number.isFinite(expiry)||expiry<=now()||expiry>now()+7*86400000)return null;
   const code=Array.from(randomBytes(20),n=>alphabet[n&31]).join(''),grantId=randomBytes(16).toString('hex');
   const row=await authority.issue({id:grantId,album,codeHash:hash(secret,code),assetIds,expiresAt:new Date(expiry).toISOString()});
   if(!row||row.id!==grantId)return null;
   // Only return once after durable grant confirmation. No code stored or logged.
   return {id:grantId,code:code.match(/.{1,5}/g).join('-'),qrUrl:'https://urbangangtour.co.ke/school-photos#'+code,expiresAt:row.expires_at};
  },
  async revokeGrant(req,grant){return !!(await authorized(req)&&id.test(grant)&&await authority.revokeGrant(grant));},
  async withdrawAsset(req,asset){return !!(await authorized(req)&&id.test(asset)&&await authority.revokeAsset(asset));}
 };
}
