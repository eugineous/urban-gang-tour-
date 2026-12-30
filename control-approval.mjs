// Only the Worker calls this object. One instance serialises approval and
// Authenticator replay checks across all Control Room browser sessions.
import {createHmac,randomBytes,timingSafeEqual,createCipheriv,createDecipheriv} from 'node:crypto';
export const mac=(key,value)=>createHmac('sha256',key).update(value).digest('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function seal(key,value){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',Buffer.from(mac(key,'tour-approval:v1'),'hex'),iv);
 return Buffer.concat([iv,cipher.update(Buffer.from(JSON.stringify(value))),cipher.final(),cipher.getAuthTag()]).toString('base64url');
}
export function unseal(key,value){
 const bytes=Buffer.from(value,'base64url');
 const cipher=createDecipheriv('aes-256-gcm',Buffer.from(mac(key,'tour-approval:v1'),'hex'),bytes.subarray(0,12));
 cipher.setAuthTag(bytes.subarray(-16));
 return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString());
}
export function totp(secret,step){
 const bytes=Buffer.alloc(8);
 bytes.writeBigUInt64BE(BigInt(step));
 const digest=createHmac('sha1',Buffer.from(secret,'hex')).update(bytes).digest();
 return String((digest.readUInt32BE(digest[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
function base32(secret){
 const bits=Array.from(Buffer.from(secret,'hex'),n=>n.toString(2).padStart(8,'0')).join('');
 return bits.match(/.{5}/g).map(v=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(v,2)]).join('');
}
export async function approvalStorage(state,request,key){
 const {action,id,subject,hash,code,method,owner}=await request.json();
 const now=Date.now(),step=Math.floor(now/30000);
 const result=await state.storage.transaction(async tx=>{
  const device='device:'+owner;
  const paired=await tx.get(device);
  if(action==='begin'){
   const bucket=await tx.get('budget');
   const attempts=bucket?.reset>now?bucket:{count:0,reset:now+600000};
   const last=await tx.get('cool:'+subject);
   if(attempts.count>=12||last?.reset>now)return {error:'wait'};
   await tx.put('budget',{...attempts,count:attempts.count+1});
   await tx.put('cool:'+subject,{reset:now+30000});
   await tx.put('request:'+id,{subject,hash,owner,tries:0,reset:now+300000});
   return {paired:!!paired};
  }
  if(action==='pair'){
   if(paired)return {error:'already_paired'};
   const secret=randomBytes(20).toString('hex');
   await tx.put('pair:'+id,{secret:seal(key,secret),reset:now+300000,tries:0,owner});
   return {setup:base32(secret)};
  }
  const pairing=action==='confirm';
  const name=(pairing?'pair:':'request:')+id;
  const row=await tx.get(name);
  if(!row||row.reset<=now||row.owner!==owner||row.tries>=5||(!pairing&&row.subject!==subject))return {error:'expired'};
  let valid=false,matched;
  if(pairing||method==='app'){
   const stored=pairing?row:paired;
   if(stored&&!(pairing&&paired)){
    const secret=unseal(key,stored.secret);
    matched=[step,step-1,step+1].find(s=>s>(paired?.last??-1)&&equal(totp(secret,s),code));
    valid=matched!==undefined;
   }
  }else if(method==='mail')valid=equal(row.hash,mac(key,'mail:'+id+':'+code));
  if(!valid){
   await tx.put(name,{...row,tries:row.tries+1});
   return {error:row.tries===4?'expired':'invalid'};
  }
  await tx.delete(name);
  if(matched!==undefined)await tx.put(device,{secret:pairing?row.secret:paired.secret,last:matched});
  return {ok:true};
 });
 // This dedicated object never schedules the generic rate limiter alarm.
 // Sweep only ephemeral records. Keep the encrypted device across restarts.
 if(action==='begin'){
  for(const [k,v] of await state.storage.list()){
   if(v.reset<=now)await state.storage.transaction(async tx=>{
    if((await tx.get(k))?.reset<=now)await tx.delete(k);
   });
  }
 }
 return Response.json(result);
}
