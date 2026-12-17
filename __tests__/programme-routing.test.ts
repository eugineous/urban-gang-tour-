import {expect,it,vi} from 'vitest';
import {withFront} from '../front-routing.mjs';

it('isolates public programme pages and keeps checkout and admin on the active service',async()=>{
  const live={fetch:vi.fn(async()=>new Response('active'))};
  const env={FRONT_RENDERER:{fetch:vi.fn(async()=>new Response('front'))}};
  const route=withFront(live);
  for(const path of ['/','/impact/young-voices','/experiences/schools','/book?type=school','/partnerships','/media','/our-work']){
    const response=await route.fetch(new Request('https://urbangangtour.co.ke'+path,{headers:{cookie:'test=1'}}),env,{});
    expect(await response.text()).toBe('front');
  }
  for(const [path,method] of [['/api/bookings','POST'],['/','POST'],['/admin','GET'],['/media/files/test.jpg','GET'],['/membership','GET'],['/checkout','GET']]){
    expect(await (await route.fetch(new Request('https://urbangangtour.co.ke'+path,{method}),env,{})).text()).toBe('active');
  }
  expect(env.FRONT_RENDERER.fetch).toHaveBeenCalledTimes(7);
  expect((env.FRONT_RENDERER.fetch.mock.calls as unknown as [Request][])[0][0].headers.has('cookie')).toBe(false);
});
