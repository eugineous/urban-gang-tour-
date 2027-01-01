import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

async function request(path: string, networkFails = false, rsc = false, mode = 'cors') {
  const listeners: Record<string, (event:unknown)=>void> = {};
  const fetched: string[] = [];
  const cacheWrites: string[] = [];
  const networkCacheModes: Array<string|undefined> = [];
  const headers=path.endsWith('.js')?{'Content-Type':'text/javascript'}:undefined;
  const cached = new Response('old runtime',{headers});
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, Response, Promise,
    self: { location: { origin: 'https://urbangangtour.co.ke' }, addEventListener: (name: string, handler:(event:unknown)=>void) => { listeners[name] = handler; } },
    caches: { match: async () => cached, open: async () => ({ put: async (req: any) => cacheWrites.push(req.url) }) },
    fetch: async (req: any, options?: RequestInit) => { fetched.push(req.url); networkCacheModes.push(options?.cache); if (networkFails) throw new Error('offline'); return new Response('current runtime'); },
  });
  let response: Promise<Response> | undefined;
  listeners.fetch({ request: { url: 'https://urbangangtour.co.ke' + path, method: 'GET', mode, headers: new Headers(rsc?{RSC:'1'}:{}) }, respondWith: (result: Promise<Response>) => { response = result; }, waitUntil: () => {} });
  return { text: response ? await (await response).text() : '', fetched, cacheWrites, networkCacheModes };
}

describe('deployed runtime updates', () => {
  it('answers a release identity query without activating or discarding other tabs',()=>{
    const listeners:Record<string,(event:unknown)=>void>={};let activated=0;const replies:unknown[]=[];
    vm.runInNewContext(readFileSync('public/sw.js','utf8'),{self:{addEventListener:(name:string,handler:(event:unknown)=>void)=>{listeners[name]=handler},skipWaiting:()=>{activated++}}});
    listeners.message({data:{type:'GET_RELEASE'},ports:[{postMessage:(message:unknown)=>replies.push(message)}]});
    expect(replies).toEqual([{release:readFileSync('public/sw.js','utf8').match(/const CACHE = '([^']+)'/)![1]}]);
    expect(activated).toBe(0);
  });
  it('fetches the current unhashed runtime instead of keeping a previous deployment', async () => {
    const result = await request('/manifest.json');
    expect(result.text).toBe('current runtime');
    expect(result.fetched).toHaveLength(1);
  });
  it('revalidates mutable images and styles despite an old cache entry', async () => {
    for (const path of ['/assets/ugt-logo.png', '/design-assets/hero.jpg', '/fonts/inter.woff2', '/release-client.js']) {
      expect((await request(path)).text).toBe('current runtime');
    }
  });
  it('can fall back to a cached runtime while offline', async () => {
    expect((await request('/manifest.json', true)).text).toBe('old runtime');
  });
  it('never substitutes cached HTML for a React navigation response', async () => {
    const result=await request('/about?_rsc=123',false,true);
    expect(result.text).toBe('');
    expect(result.cacheWrites).toHaveLength(0);
  });
  it('bypasses the browser cache for public app launches and leaves checkout untouched', async () => {
    const start = await request('/', false, false, 'navigate');
    expect(start.text).toBe('current runtime');
    expect(start.networkCacheModes).toEqual(['no-store']);
    expect(start.cacheWrites).toEqual([]);
    expect((await request('/checkout', false, false, 'navigate')).fetched).toEqual([]);
  });
  it('retains cache-first behavior only for immutable compiled bundles', async () => {
    const result = await request('/_next/static/chunks/hashed.js');
    expect(result.text).toBe('old runtime');
    expect(result.fetched).toHaveLength(0);
  });
  it('isolates pinned home, programme and booking bundles from documents and unversioned routes',async()=>{
    for(const prefix of ['/_ugt_home_r','/_ugt_book_r','/__ugt_r_']){
      const path=prefix+'78d0a307c5b1a8140087/_next/static/chunks/page.js';
      expect((await request(path,true)).text).toBe('old runtime');
      for(const invalid of [path+'?token=test',path.replace('/_next/static','/status'),path.replace('78d0','INVALID'),path.replace('.js','.html')]){
        expect((await request(invalid)).text).toBe('');
      }
      expect((await request(path,false,true)).text).toBe('');
    }
  });
  it('keeps membership payment and status pages on the network',async()=>{
    for(const path of ['/membership','/membership/success?ref=fixture']){
      const result=await request(path,true,false,'navigate');
      expect(result.fetched).toHaveLength(0);
      expect(result.text).toBe('');
    }
  });

  it('discards an HTML cache hit for a startup script and bypasses a malformed network response', async () => {
    const listeners:Record<string,(event:unknown)=>void> = {};
    const calls:Array<string|undefined> = [];
    const writes:Response[] = [];
    const pending:Promise<unknown>[] = [];
    const response = (text:string,type:string) => new Response(text,{headers:{'Content-Type':type,'Content-Length':String(Buffer.byteLength(text))}});
    vm.runInNewContext(readFileSync('public/sw.js','utf8'),{
      URL,Response,Promise,
      self:{location:{origin:'https://urbangangtour.co.ke'},addEventListener:(name:string,handler:(event:unknown)=>void)=>{listeners[name]=handler;}},
      caches:{match:async()=>response('<html>stale</html>','text/html'),open:async()=>({put:async(_:unknown,value:Response)=>writes.push(value),keys:async()=>[]})},
      fetch:async(_:unknown,options?:RequestInit)=>{calls.push(options?.cache);return calls.length===1?response('<html>wrong</html>','text/html'):response('window.ready=true','text/javascript');},
    });
    let result:Promise<Response>|undefined;
    listeners.fetch({request:{url:'https://urbangangtour.co.ke/_next/static/chunks/main-app-123.js',method:'GET',headers:new Headers()},respondWith:(value:Promise<Response>)=>{result=value;},waitUntil:(value:Promise<unknown>)=>pending.push(value)});
    expect(await (await result!).text()).toBe('window.ready=true');
    expect(calls).toEqual([undefined,'no-store']);
    await Promise.all(pending);
    expect(writes).toHaveLength(1);
    expect(writes[0].headers.get('Content-Type')).toBe('text/javascript');
  });

});
