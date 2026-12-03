// Private storage for rendered issues: the UGT_MEDIA KV binding on Cloudflare
// (files under UGT_STORAGE_DIR on a Node host). Keys live under
// `magazine-private/`, a prefix the public /media route does not serve
// (lib/server/media.ts PREFIXES), so a PDF is only reachable through the
// paid, signed /api/magazine/download route. Slides are public marketing art,
// served only for published issues by /api/magazine/[issue]/slides/[n].
import {createHash} from 'node:crypto';
import {mediaKvStore} from '../kv-store';
import {isIssueId} from '@/lib/shared/magazine';

export const MAGAZINE_PREFIX='magazine-private/';
type Meta={contentType:string;size:number};
export function magazineStorageConfigured(){return !!mediaKvStore()}
export function magazineObjectKey(issueId:string,kind:'pdf'|'slide',bytes:Uint8Array,n=0):string{
 if(!isIssueId(issueId))throw Error('invalid_issue');
 const digest=createHash('sha256').update(bytes).digest('hex').slice(0,32);
 return kind==='pdf'?`${MAGAZINE_PREFIX}${issueId}/issue-${digest}.pdf`:`${MAGAZINE_PREFIX}${issueId}/slide-${String(n).padStart(2,'0')}-${digest}.jpg`;
}
const validKey=(key:string)=>key.startsWith(MAGAZINE_PREFIX)&&/^magazine-private\/\d{4}-\d{2}\/(?:issue-[a-f0-9]{32}\.pdf|slide-\d{2}-[a-f0-9]{32}\.jpg)$/.test(key);
export async function putMagazineObject(key:string,bytes:Uint8Array,contentType:'application/pdf'|'image/jpeg'):Promise<void>{
 const store=mediaKvStore();if(!store)throw Error('magazine_storage_not_configured');
 if(!validKey(key))throw Error('invalid_storage_key');
 await store.put(key,bytes,{metadata:{contentType,size:bytes.byteLength} satisfies Meta});
}
export async function getMagazineObject(key:string):Promise<{bytes:ArrayBuffer;contentType:string}|null>{
 const store=mediaKvStore();if(!store)throw Error('magazine_storage_not_configured');
 if(!validKey(key))return null;
 const result=await store.getWithMetadata<Meta>(key,'arrayBuffer');
 if(!result.value||!result.metadata||!['application/pdf','image/jpeg'].includes(result.metadata.contentType))return null;
 return {bytes:result.value,contentType:result.metadata.contentType};
}
export async function deleteMagazineObjects(keys:string[]):Promise<void>{
 const store=mediaKvStore();if(!store)return;
 for(const key of keys)if(validKey(key))await store.delete(key).catch(()=>{});
}
