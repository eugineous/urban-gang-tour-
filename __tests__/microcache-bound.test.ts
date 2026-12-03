import {expect,it} from 'vitest';
import {cached,cacheSize,invalidate,MAX_ENTRIES} from '../lib/server/microcache';

it('never holds more than MAX_ENTRIES settled entries, even when none have expired',async()=>{
  for(let i=0;i<MAX_ENTRIES*3;i++)await cached('bound:'+i,60_000,async()=>'x'.repeat(1000));
  expect(cacheSize()).toBeLessThanOrEqual(MAX_ENTRIES);
  // The most recent entries survive and are still served from cache.
  let calls=0;
  expect(await cached('bound:'+(MAX_ENTRIES*3-1),60_000,async()=>{calls++;return 'fresh'})).toBe('x'.repeat(1000));
  expect(calls).toBe(0);
  for(let i=0;i<MAX_ENTRIES*3;i++)invalidate('bound:'+i);
});

it('keeps coalescing in-flight work while trimming',async()=>{
  let release!:(v:string)=>void;
  const slow=cached('bound:slow',60_000,()=>new Promise<string>(r=>{release=r}));
  for(let i=0;i<MAX_ENTRIES*2;i++)await cached('bound:f'+i,60_000,async()=>'y');
  let second=0;
  const again=cached('bound:slow',60_000,async()=>{second++;return 'other'});
  release('done');
  expect(await slow).toBe('done');expect(await again).toBe('done');expect(second).toBe(0);
});

it('replaces an in-flight query abandoned past ABANDONED_MS instead of hanging every later caller',async()=>{
  const {ABANDONED_MS}=await import('../lib/server/microcache');
  const realNow=Date.now;let now=realNow();Date.now=()=>now;
  try{
    // A render that gave up early leaves a query that never settles (Workers cancelled its I/O).
    void cached('bound:abandoned',15_000,()=>new Promise<string>(()=>{}));
    let calls=0;
    const coalesced=cached('bound:abandoned',15_000,async()=>{calls++;return 'early'});
    expect(calls).toBe(0);void coalesced;
    now+=ABANDONED_MS+1;
    expect(await cached('bound:abandoned',15_000,async()=>{calls++;return 'fresh'})).toBe('fresh');
    expect(calls).toBe(1);
  }finally{Date.now=realNow;invalidate('bound:abandoned')}
});
