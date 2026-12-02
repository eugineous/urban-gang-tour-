import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {fileKeyPath,fileKvStore} from '../lib/server/kv-store';

let root='';
beforeEach(async()=>{root=await mkdtemp(join(tmpdir(),'ugt-kv-'))});
afterEach(async()=>{await rm(root,{recursive:true,force:true});vi.unstubAllEnvs();vi.resetModules()});

it('stores bytes with metadata and reads them back exactly',async()=>{
  const store=fileKvStore(root);
  const bytes=new Uint8Array([0,1,2,250,255]);
  await store.put('gallery/'+'a'.repeat(64)+'/photo.webp',bytes,{metadata:{contentType:'image/webp',size:5}});
  const got=await store.getWithMetadata<{contentType:string;size:number}>('gallery/'+'a'.repeat(64)+'/photo.webp','arrayBuffer');
  expect(new Uint8Array(got.value!)).toEqual(bytes);
  expect(got.metadata).toEqual({contentType:'image/webp',size:5});
});

it('keeps text control records, including colon keys, and deletes them',async()=>{
  const store=fileKvStore(root);
  await store.put('editorial-library/pending-v1','{"a":1}');
  await store.put('urban-news:public-snapshot:v1:latest-briefs.json','[]');
  expect(await store.get('editorial-library/pending-v1')).toBe('{"a":1}');
  expect(await store.get('urban-news:public-snapshot:v1:latest-briefs.json')).toBe('[]');
  await store.delete('editorial-library/pending-v1');
  expect(await store.get('editorial-library/pending-v1')).toBeNull();
  expect((await store.getWithMetadata('missing/key','arrayBuffer')).value).toBeNull();
});

it('lists every key with metadata across pages, like Workers KV',async()=>{
  const store=fileKvStore(root);
  for(let i=0;i<5;i++)await store.put(`admin-stories/k${i}`,'x',{metadata:{contentType:'image/png',size:1}});
  const first=await store.list<{size:number}>({limit:3});
  expect(first.keys.map(k=>k.name)).toEqual(['admin-stories/k0','admin-stories/k1','admin-stories/k2']);
  expect(first.list_complete).toBe(false);
  const rest=await store.list<{size:number}>({limit:3,cursor:first.cursor});
  expect(rest.keys.map(k=>k.name)).toEqual(['admin-stories/k3','admin-stories/k4']);
  expect(rest.list_complete).toBe(true);
  expect(rest.keys[0].metadata).toEqual({contentType:'image/png',size:1});
});

it('rejects keys that could escape the storage root',()=>{
  for(const key of ['../etc/passwd','gallery/../../x','gallery/a b','','/abs','gallery//x'])expect(()=>fileKeyPath(root,key)).toThrow('invalid_storage_key');
});

it('uses the file store on a Node server when UGT_STORAGE_DIR is set',async()=>{
  vi.stubEnv('UGT_STORAGE_DIR',root);
  const {mediaKvStore}=await import('../lib/server/kv-store');
  const store=mediaKvStore();
  expect(store).not.toBeNull();
  await store!.put('documents/x','ok');
  expect(await fileKvStore(root).get('documents/x')).toBe('ok');
});
