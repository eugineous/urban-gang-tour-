import {beforeEach,describe,expect,it,vi} from 'vitest';

const state=vi.hoisted(()=>({queries:[] as {sql:string;params:unknown[]}[],schema:[] as string[]}));
vi.mock('@/lib/server/db',()=>({
  hasDb:()=>true,
  q:async(sql:string,params:unknown[]=[])=>{state.queries.push({sql,params});return []},
  qSchema:async(sql:readonly string[])=>{state.schema.push(...sql)},
}));
vi.mock('@/lib/server/urban-news-mode',()=>({urbanNewsEnabled:()=>true}));
vi.mock('@/app/_lib/news-desk',()=>({publicStoryIds:async()=>({ids:new Set(['bien-run-like-water-no-5-ke-apple-music-chart-0dbe7647','a718e86203b96bd82f16ecb4']),current:true})}));
import {POST} from '@/app/api/news/read/route';
import {NEWS_READS_SCHEMA,isBotUserAgent} from '@/lib/server/news-reads';

const UA='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
let ip=0;
function beacon(body:unknown,{origin='https://urbangangtour.co.ke',device,address,ua=UA}:{origin?:string|null;device?:string;address?:string;ua?:string}={}){
  const headers:Record<string,string>={'content-type':'text/plain;charset=UTF-8','cf-connecting-ip':address??`198.51.100.${(++ip)%250}`,'user-agent':ua};
  if(origin)headers.origin=origin;
  if(device)headers.cookie='ugt_did='+device;
  return POST(new Request('https://urbangangtour.co.ke/api/news/read',{method:'POST',headers,body:typeof body==='string'?body:JSON.stringify(body)}));
}
const inserts=()=>state.queries.filter(row=>row.sql.includes('INSERT INTO news_reads'));
beforeEach(()=>{state.queries=[];state.schema=[]});

describe('POST /api/news/read',()=>{
  it('counts one read of a public story and stores only the story id',async()=>{
    const response=await beacon({id:'a718e86203b96bd82f16ecb4'});
    expect(response.status).toBe(204);
    expect(inserts()).toHaveLength(1);
    expect(inserts()[0].params).toEqual(['a718e86203b96bd82f16ecb4']);
  });
  it('rejects cross-origin requests with 403',async()=>{
    expect((await beacon({id:'a718e86203b96bd82f16ecb4'},{origin:'https://evil.example'})).status).toBe(403);
    expect(inserts()).toHaveLength(0);
  });
  it('accepts a beacon without an Origin header (sendBeacon)',async()=>{
    expect((await beacon({id:'a718e86203b96bd82f16ecb4'},{origin:null})).status).toBe(204);
  });
  it('rejects unknown ids, extra fields and malformed bodies with 400',async()=>{
    expect((await beacon({id:'not-a-public-story'})).status).toBe(400);
    expect((await beacon({id:'a718e86203b96bd82f16ecb4',path:'/news'})).status).toBe(400);
    expect((await beacon({})).status).toBe(400);
    expect((await beacon({id:42})).status).toBe(400);
    expect((await beacon('not json')).status).toBe(400);
    expect((await beacon(['a718e86203b96bd82f16ecb4'])).status).toBe(400);
    expect((await beacon({id:'../../etc'})).status).toBe(400);
    expect(inserts()).toHaveLength(0);
  });
  it('never counts crawlers or scripts',async()=>{
    expect((await beacon({id:'a718e86203b96bd82f16ecb4'},{ua:'Googlebot/2.1 (+http://www.google.com/bot.html)'})).status).toBe(204);
    expect((await beacon({id:'a718e86203b96bd82f16ecb4'},{ua:'curl/8.4.0'})).status).toBe(204);
    expect(inserts()).toHaveLength(0);
    expect(isBotUserAgent(null)).toBe(true);
    expect(isBotUserAgent(UA)).toBe(false);
  });
  it('serves 1,000 devices behind one IP without a 429',async()=>{
    const statuses=await Promise.all(Array.from({length:1000},(_,i)=>beacon({id:'bien-run-like-water-no-5-ke-apple-music-chart-0dbe7647'},{address:'203.0.113.77',device:`venue_device_${String(i).padStart(4,'0')}`})));
    expect(statuses.filter(response=>response.status===429)).toHaveLength(0);
    expect(inserts()).toHaveLength(1000);
  });
  it('limits one device that floods the endpoint',async()=>{
    const statuses=[];
    for(let i=0;i<40;i++)statuses.push((await beacon({id:'a718e86203b96bd82f16ecb4'},{address:'203.0.113.99',device:'one_flooding_device'})).status);
    expect(statuses.filter(status=>status===429).length).toBeGreaterThan(0);
  });
});

describe('news_reads holds no identifier',()=>{
  it('has only story_id, hour and reads columns',()=>{
    const table=NEWS_READS_SCHEMA.find(sql=>sql.includes('CREATE TABLE'))!;
    const columns=[...table.matchAll(/^\s*([a-z_]+)\s+(?:TEXT|TIMESTAMPTZ|INTEGER)/gim)].map(match=>match[1]);
    expect(columns).toEqual(['story_id','hour','reads']);
    expect(table).not.toMatch(/\b(?:ip|address|cookie|device|user|agent|session|fingerprint)\b/i);
  });
});
