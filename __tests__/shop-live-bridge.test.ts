import {it,expect,vi} from 'vitest';
import {wrapLiveWorker} from '../shop-live-bridge.mjs';

it('uses one release for shopping and main navigation, preserving private responses and artwork',async()=>{
 const live={fetch:vi.fn(async()=>new Response('main'))};
 const env={SHOP_RENDERER:{fetch:vi.fn(async()=>new Response('asset'))}};
 const worker=wrapLiveWorker(live);
 const read=(path:string)=>worker.fetch(new Request('https://urbangangtour.co.ke'+path),env,{});
 for(const path of ['/shop','/shop/ugt-hoodie','/shop/category/apparel','/cart','/checkout']){
  const response=await read(path);
  expect(await response.text()).toBe('main');
  if(!path.startsWith('/shop'))expect(response.headers.get('Cache-Control')).toBe('private, no-store');
 }
 expect(env.SHOP_RENDERER.fetch).not.toHaveBeenCalled();
 expect(await (await read('/merch/official/hoodie/black.webp')).text()).toBe('asset');
});
