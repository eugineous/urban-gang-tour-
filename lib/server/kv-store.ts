// Host-independent key/value storage for uploads and private control records.
// On Cloudflare the UGT_MEDIA Workers KV binding is used unchanged. On a plain
// Node server (next start) the same interface is backed by files under
// UGT_STORAGE_DIR, so uploads and staged records survive restarts and deploys.
import {mkdir,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {getCloudflareContext} from '@opennextjs/cloudflare';

type ListKey<M>={name:string;metadata?:M};
export interface KvStore {
  get(key:string):Promise<string|null>;
  get(key:string,type:'text'):Promise<string|null>;
  getWithMetadata<M>(key:string,type:'arrayBuffer'):Promise<{value:ArrayBuffer|null;metadata:M|null}>;
  put(key:string,value:string|Uint8Array,options?:{metadata?:unknown}):Promise<void>;
  delete(key:string):Promise<void>;
  list<M>(options:{cursor?:string;limit:number;prefix?:string}):Promise<{keys:ListKey<M>[];list_complete:boolean;cursor?:string}>;
}

const SEGMENT=/^[A-Za-z0-9._:-]+$/;
// Keys are validated per segment and percent-encoded, so ':' and other KV-legal
// characters are safe on every filesystem and no key can escape the root.
export function fileKeyPath(root:string,key:string){
  const parts=key.split('/');
  if(!key||key.length>512||parts.some(part=>!SEGMENT.test(part)||part==='.'||part==='..'))throw Error('invalid_storage_key');
  const base=resolve(root,'objects');
  const path=resolve(base,...parts.map(encodeURIComponent));
  if(!path.startsWith(base+sep))throw Error('invalid_storage_key');
  return path;
}

async function atomicWrite(path:string,data:string|Uint8Array){
  await mkdir(resolve(path,'..'),{recursive:true});
  const temp=path+'.'+randomUUID()+'.tmp';
  await writeFile(temp,data);
  await rename(temp,path);
}

async function walk(dir:string,prefix:string[]=[]):Promise<string[]>{
  let entries;
  try{entries=await readdir(dir,{withFileTypes:true})}catch{return []}
  const keys:string[]=[];
  for(const entry of entries){
    if(entry.isDirectory())keys.push(...await walk(join(dir,entry.name),[...prefix,decodeURIComponent(entry.name)]));
    else if(!entry.name.endsWith('.meta.json')&&!entry.name.endsWith('.tmp'))keys.push([...prefix,decodeURIComponent(entry.name)].join('/'));
  }
  return keys;
}

export function fileKvStore(root:string):KvStore{
  const readMeta=async<M>(path:string)=>{try{return JSON.parse(await readFile(path+'.meta.json','utf8')) as M}catch{return null}};
  return {
    async get(key:string){try{return await readFile(fileKeyPath(root,key),'utf8')}catch{return null}},
    async getWithMetadata<M>(key:string){
      const path=fileKeyPath(root,key);
      try{const value=await readFile(path);return {value:value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength) as ArrayBuffer,metadata:await readMeta<M>(path)}}
      catch{return {value:null,metadata:null}}
    },
    async put(key,value,options){
      const path=fileKeyPath(root,key);
      await atomicWrite(path,value);
      if(options?.metadata!==undefined)await atomicWrite(path+'.meta.json',JSON.stringify(options.metadata));
      else await rm(path+'.meta.json',{force:true});
    },
    async delete(key){const path=fileKeyPath(root,key);await rm(path,{force:true});await rm(path+'.meta.json',{force:true})},
    async list<M>({cursor,limit,prefix}:{cursor?:string;limit:number;prefix?:string}){
      const all=(await walk(resolve(root,'objects'))).filter(name=>!prefix||name.startsWith(prefix)).sort();
      const start=cursor?Number(cursor):0;
      const page=all.slice(start,start+limit);
      const keys=await Promise.all(page.map(async name=>({name,metadata:(await readMeta<M>(fileKeyPath(root,name)))??undefined})));
      const next=start+page.length;
      return next<all.length?{keys,list_complete:false,cursor:String(next)}:{keys,list_complete:true};
    },
  } as KvStore;
}

let fileStore:KvStore|undefined;
/** The upload/control-record store for the current host, or null when none is configured. */
export function mediaKvStore():KvStore|null{
  try{
    const binding=(getCloudflareContext().env as unknown as {UGT_MEDIA?:KvStore}).UGT_MEDIA;
    if(binding)return binding;
  }catch{}
  const root=process.env.UGT_STORAGE_DIR;
  if(!root)return null;
  return fileStore??=fileKvStore(root);
}
