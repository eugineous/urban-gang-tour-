// Delegation record contains only authority metadata, never an owner session or provider credential.
export const delegatedCloudDurationDays=90;
export const delegatedCloudKey='cloud-delegation';
export function cloudDelegationValid(record,grant,epoch,legacyCutoff,now=Date.now()){
 if(grant?.delegationId)return !!record&&!record.revoked&&record.id===grant.delegationId&&record.epoch===epoch&&record.expires===grant.grantExpires&&record.expires>now;
 // Once a real owner has chosen or revoked the independent grant, legacy tokens cannot resurrect.
 return !record&&now<legacyCutoff;
}
export function cloudDelegationView(record,epoch,now=Date.now()){
 if(!record||record.epoch!==epoch)return null;
 return {id:record.id,expires:record.expires,revoked:record.revoked===true,active:record.revoked!==true&&record.expires>now};
}
