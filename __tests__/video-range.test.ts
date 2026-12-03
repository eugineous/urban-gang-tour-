import {describe,expect,it,vi} from 'vitest';
// @ts-expect-error - plain ESM module without type declarations
import {VIDEO_PATH,parseRange,serveVideo} from '../video-range.mjs';

const bytes=new Uint8Array(Array.from({length:1000},(_,i)=>i%251));
const env=(status=200)=>({ASSETS:{fetch:vi.fn(async()=>new Response(status===404?null:bytes,{status,headers:{'Content-Type':'video/mp4','Content-Length':String(bytes.length)}}))}});
const req=(path:string,range?:string,method='GET')=>new Request('https://urbangangtour.co.ke'+path,{method,headers:range?{Range:range}:{}});

describe('video byte ranges (owner request: videos play instantly)',()=>{
 it('matches owned video paths only',()=>{
  for(const ok of ['/media-library/archive/lucy.mp4','/media-library/27f5ad575212db6a.mp4','/assets/video/hero-main.mp4'])expect(VIDEO_PATH.test(ok),ok).toBe(true);
  for(const bad of ['/media-library/a.jpg','/media-library/../x.mp4','/news/x.mp4','/media-library/archive/lucy.mp4?x=1'])expect(VIDEO_PATH.test(bad),bad).toBe(false);
 });
 it('parses single byte ranges',()=>{
  expect(parseRange('bytes=0-99',1000)).toEqual({start:0,end:99});
  expect(parseRange('bytes=900-',1000)).toEqual({start:900,end:999});
  expect(parseRange('bytes=-100',1000)).toEqual({start:900,end:999});
  expect(parseRange('bytes=0-5000',1000)).toEqual({start:0,end:999});
  for(const bad of ['bytes=1000-','bytes=5-1','items=0-1','bytes=-','bytes=0-1,5-6'])expect(parseRange(bad,1000),bad).toBeNull();
 });
 it('answers a range with 206 and exactly those bytes, cacheable',async()=>{
  const response=await serveVideo(req('/media-library/archive/lucy.mp4','bytes=10-19'),env());
  expect(response.status).toBe(206);
  expect(response.headers.get('Content-Range')).toBe('bytes 10-19/1000');
  expect(response.headers.get('Accept-Ranges')).toBe('bytes');
  expect(response.headers.get('Cache-Control')).toMatch(/max-age=2592000/);
  expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([...bytes.slice(10,20)]);
 });
 it('serves the whole file with Accept-Ranges, 416 for an impossible range, and leaves other paths to the app',async()=>{
  const whole=await serveVideo(req('/media-library/archive/lucy.mp4'),env());
  expect(whole.status).toBe(200);expect(whole.headers.get('Accept-Ranges')).toBe('bytes');
  expect((await serveVideo(req('/media-library/archive/lucy.mp4','bytes=5000-'),env())).status).toBe(416);
  expect(await serveVideo(req('/news'),env())).toBeNull();
  expect(await serveVideo(req('/media-library/missing.mp4'),env(404))).toBeNull();
  expect(await serveVideo(req('/media-library/archive/lucy.mp4',undefined,'POST'),env())).toBeNull();
 });
});
