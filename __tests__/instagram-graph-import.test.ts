import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {collectGraphInstagram,graphMediaToWebPost,InstagramTokenError} from '../scripts/instagram-graph-media.mjs';

const CDN='https://scontent-fixture.cdninstagram.com/v/t51/';
const reel={id:'17900000000000001',media_type:'VIDEO',media_url:CDN+'reel.mp4',thumbnail_url:CDN+'reel.jpg',permalink:'https://www.instagram.com/reel/AbCdEf123/',caption:'Owned fixture reel',timestamp:'2026-06-27T10:40:24+0000',username:'urban_newsgang'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});

describe('official Instagram API discovery (owner token)',()=>{
 it('maps an owned reel to the web-JSON shape the archiver already validates',()=>{
  const post=graphMediaToWebPost(reel);
  expect(post).toMatchObject({pk:reel.id,code:'AbCdEf123',user:{username:'urban_newsgang'},media_type:2});
  expect(post.video_versions[0].url).toBe(reel.media_url);
 });
 it('never accepts another account or a non-Instagram media host',()=>{
  expect(graphMediaToWebPost({...reel,username:'someone_else'})).toBeNull();
  expect(graphMediaToWebPost({...reel,media_url:'https://evil.test/reel.mp4'})).toBeNull();
 });
 it('lists only urban_newsgang media and skips posts already archived',async()=>{
  const calls:string[]=[];
  const fetcher=async(url:string)=>{calls.push(url);return url.includes('/me?')?json({username:'urban_newsgang'}):json({data:[reel,{...reel,id:'17900000000000002',permalink:'https://www.instagram.com/p/Known12345/'}]})};
  const result=await collectGraphInstagram('fixture-token-0123456789',{knownCodes:new Set(['Known12345']),fetcher});
  expect(result.posts.map((post:{code:string})=>post.code)).toEqual(['AbCdEf123']);
  expect(result.knownVisible).toBe(1);
  expect(calls.every(url=>url.startsWith('https://graph.instagram.com/'))).toBe(true);
 });
 it('refuses a token that belongs to a different account',async()=>{
  await expect(collectGraphInstagram('fixture-token-0123456789',{fetcher:async()=>json({username:'not_ours'})})).rejects.toThrow('only_owned_instagram_allowed');
 });
 it('reports a missing or expired token by name so the workflow can explain it',async()=>{
  await expect(collectGraphInstagram('')).rejects.toBeInstanceOf(InstagramTokenError);
  await expect(collectGraphInstagram('fixture-token-0123456789',{fetcher:async()=>json({error:{type:'OAuthException'}},400)})).rejects.toThrow('instagram_access_token_invalid_or_expired');
 });
});

describe('import workflow',()=>{
 const text=readFileSync('.github/workflows/instagram-import.yml','utf8');
 it('reads the optional owner secret and names it when the public page is hidden',()=>{
  expect(text).toContain('INSTAGRAM_ACCESS_TOKEN: ${{ secrets.INSTAGRAM_ACCESS_TOKEN }}');
  expect(text).toContain('instagram_access_token_invalid_or_expired');
  expect(text).toMatch(/::notice title=Instagram import skipped::/);
 });
 it('does not install the signed-out browser when the API token is set',()=>{
  expect(text).toMatch(/if \[ -z "\$INSTAGRAM_ACCESS_TOKEN" \]; then\s+python -m pip/);
 });
});
