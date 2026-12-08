import {describe,expect,it,vi} from 'vitest';
// @ts-expect-error - plain ESM script without type declarations
import {APIFY_ACTOR_URL,apifyPostToWebPost,collectApifyInstagram} from '../scripts/instagram-apify-media.mjs';

const cdn=(name:string)=>`https://scontent-jnb1-1.cdninstagram.com/v/t51.2885-15/${name}.jpg`;
const video=(name:string)=>`https://scontent-jnb1-1.cdninstagram.com/o1/v/t16/${name}.mp4`;
const image=(n:number,extra:Record<string,unknown>={})=>({id:String(1000000000+n),type:'Image',shortCode:'Cabc'+n+'xyz',caption:'Tabasamu Kids '+n,timestamp:'2026-11-29T10:00:00.000Z',ownerUsername:'urban_newsgang',displayUrl:cdn('p'+n),...extra});

describe('Apify Instagram discovery (no Instagram API, owner decision 3 Dec 2026)',()=>{
 it('reshapes photos, videos and carousels of urban_newsgang into the web shape',()=>{
  expect(apifyPostToWebPost(image(1))).toMatchObject({code:'Cabc1xyz',media_type:1,user:{username:'urban_newsgang'},caption:{text:'Tabasamu Kids 1'},taken_at:Date.parse('2026-11-29T10:00:00.000Z')/1000});
  expect(apifyPostToWebPost(image(2,{type:'Video',videoUrl:video('v2')}))).toMatchObject({media_type:2,video_versions:[{url:video('v2')}]});
  const carousel=apifyPostToWebPost(image(3,{type:'Sidecar',childPosts:[image(31),image(32,{type:'Video',videoUrl:video('v32')})]}));
  expect(carousel).toMatchObject({media_type:8,carousel_media_count:2});
 });
 it('refuses other accounts, malformed codes and non-Instagram media hosts',()=>{
  expect(apifyPostToWebPost(image(4,{ownerUsername:'someone_else'}))).toBeNull();
  expect(apifyPostToWebPost(image(5,{shortCode:'../x'}))).toBeNull();
  expect(apifyPostToWebPost(image(6,{displayUrl:'https://evil.example/p.jpg'}))).toBeNull();
  expect(apifyPostToWebPost(image(7,{type:'Video',videoUrl:'https://evil.example/v.mp4'}))).toBeNull();
 });
 it('calls the Apify actor with a bearer token and skips posts already archived',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify([image(1),image(2),image(3,{ownerUsername:'other'})]),{headers:{'content-type':'application/json'}}));
  const result=await collectApifyInstagram('apify_api_'+'x'.repeat(30),{knownCodes:new Set(['Cabc1xyz']),fetcher});
  expect(fetcher).toHaveBeenCalledWith(APIFY_ACTOR_URL,expect.objectContaining({method:'POST',headers:expect.objectContaining({Authorization:'Bearer apify_api_'+'x'.repeat(30)})}));
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown[])[1] && ((fetcher.mock.calls[0] as unknown as [string,{body:string}])[1].body)))).toMatchObject({directUrls:['https://www.instagram.com/urban_newsgang/'],resultsType:'posts'});
  expect(result.knownVisible).toBe(1);
  expect(result.posts.map((post:{code:string})=>post.code)).toEqual(['Cabc2xyz']);
 });
 it('names the owner fix for a missing or refused token and empty credits',async()=>{
  await expect(collectApifyInstagram('')).rejects.toThrow('apify_token_missing');
  const status=(code:number)=>vi.fn(async()=>new Response('{}',{status:code}));
  await expect(collectApifyInstagram('t'.repeat(30),{fetcher:status(401)})).rejects.toThrow('apify_token_invalid');
  await expect(collectApifyInstagram('t'.repeat(30),{fetcher:status(402)})).rejects.toThrow('apify_credits_exhausted');
  await expect(collectApifyInstagram('t'.repeat(30),{fetcher:status(500)})).rejects.toThrow('apify_unavailable');
 });
});
