import {expect,it,vi} from 'vitest';
import {withFront} from '../front-routing.mjs';

it('isolates public programme pages and keeps checkout and admin on the active service',async()=>{
  const live={fetch:vi.fn(async()=>new Response('active'))};
  const env={FRONT_RENDERER:{fetch:vi.fn(async()=>new Response('front'))}};
  const route=withFront(live);
  for(const path of ['/','/explore','/impact/young-voices','/experiences/schools','/book?type=school','/partnerships','/media','/our-work']){
    const response=await route.fetch(new Request('https://urbangangtour.co.ke'+path,{headers:{cookie:'test=1'}}),env,{});
    expect(await response.text()).toBe('front');
  }
  for(const [path,method] of [['/api/bookings','POST'],['/','POST'],['/admin','GET'],['/media/files/test.jpg','GET'],['/membership','GET'],['/checkout','GET']]){
    expect(await (await route.fetch(new Request('https://urbangangtour.co.ke'+path,{method}),env,{})).text()).toBe('active');
  }
  expect(env.FRONT_RENDERER.fetch).toHaveBeenCalledTimes(8);
  expect((env.FRONT_RENDERER.fetch.mock.calls as unknown as [Request][])[0][0].headers.has('cookie')).toBe(false);
});

it('consolidates old directory links without losing parameters or redirecting form submissions',async()=>{
  const live={fetch:vi.fn(async()=>new Response('active'))};
  const route=withFront(live);
  for(const [old,path] of [['/contact-us','/book'],['/tour','/experiences'],['/portfolio','/gallery'],['/clients','/our-work'],['/work-with-us','/partnerships']]){
    const url='https://urbangangtour.co.ke'+old+'?type=school';
    const result=await route.fetch(new Request(url),{},{});
    expect(result.status).toBe(308);
    expect(result.headers.get('location')).toBe('https://urbangangtour.co.ke'+path+'?type=school');
    expect(await (await route.fetch(new Request(url,{method:'POST'}),{},{})).text()).toBe('active');
  }
});

it('sends the retired support URL to the help section without copying private references',async()=>{
  const live={fetch:vi.fn(async()=>new Response('active'))};
  const request=new Request('https://urbangangtour.co.ke/support?ref=private');
  const response=await withFront(live).fetch(request,{},{});
  expect(response.headers.get('location')).toBe('https://urbangangtour.co.ke/faq#faq-quick-help');
  expect(live.fetch).not.toHaveBeenCalled();
});
