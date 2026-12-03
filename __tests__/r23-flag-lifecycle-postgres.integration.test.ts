/** Opted-in (UGT_URBAN_NEWS_PG_FIXTURE=1), network-none disposable PostgreSQL only; never DATABASE_URL.
 * Runs the breaking-flag read, the withdraw flag CTE and the owner clear on real SQL. */
import {afterAll,beforeAll,describe,expect,it as testCase,vi} from 'vitest';
import {DisposablePostgres} from './helpers/disposable-postgres';
import type {DiscoveredNews,UrbanNewsDraft} from '@/lib/shared/urban-news';
const fixture=vi.hoisted(()=>({query:undefined as unknown as (sql:string,params?:unknown[])=>Promise<Record<string,unknown>[]>,schema:undefined as unknown as (sql:string)=>Promise<void>}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:(sql:string,params?:unknown[])=>fixture.query(sql,params),qSchema:(sql:string)=>fixture.schema(sql)}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn(),revalidateTag:vi.fn()}));
import {createUrbanNewsCandidate,saveUrbanNewsDraft,publishUrbanNews,retractUrbanNews,clearUrbanNewsBreaking} from '@/lib/server/urban-news-store';
import {urbanNewsDraftHash} from '@/lib/server/urban-news-policy';
import {readBreakingSetting} from '@/app/api/site-data/breaking/flag';
const source:DiscoveredNews={url:'https://example.test/breaking-fixture',title:'Fixture announcement',publisher:'Fixture publisher',country:'KE',language:'en',observedAt:'2026-11-17T00:00:00Z',provider:'manual'};
const draft:UrbanNewsDraft={headline:'Fictional fixture breaking announcement',dek:'Fixture reporting only.',body:['The fictional fixture artist announced a release.'],category:'music',country:'KE',verification:'attributed',subjectKind:'public_figure',risk:'routine',evidence:[{id:'source-1',url:'https://example.test/breaking-fixture',publisher:'Fixture publisher',title:'Fixture announcement',observedAt:'2026-11-17T00:00:00Z',publishedAt:null,excerpt:'Fixture excerpt',rights:'public_facts',role:'primary',independenceKey:'fixture-publisher',checked:true}],claims:[{text:'A fixture release was announced.',evidenceIds:['source-1']}],image:'/media/admin-stories/ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff/photo.webp',imageAlt:'Licensed fixture photo',imageRights:'licensed',author:'Urban News',disclosure:'Prepared with AI assistance and reviewed.'};
const approve=(item:{id:string;revision:number;liveRevision:number|null},d=draft)=>({id:item.id,expectedRevision:item.revision,expectedLiveRevision:item.liveRevision,approvedHash:urbanNewsDraftHash(d),checks:{facts:true,rights:true,attribution:true}});
const it=(name:string,run:()=>Promise<void>)=>testCase(name,run,30000);
describe.skipIf(process.env.UGT_URBAN_NEWS_PG_FIXTURE!=='1')('breaking flag lifecycle on real SQL',()=>{
 const pg=new DisposablePostgres();
 const flag=(url:string,extra:Record<string,unknown>={})=>({id:'engine-fixture',headline:'Fixture breaking headline',url,active:true,source:'news-engine',...extra});
 const setFlag=(value:unknown)=>pg.query(`INSERT INTO settings(key,value) VALUES('urban-news:breaking',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value`,[JSON.stringify(value)]);
 const stored=async()=>JSON.parse(String((await pg.query("SELECT value::text AS value FROM settings WHERE key='urban-news:breaking'"))[0].value));
 beforeAll(async()=>{
  if(process.env.UGT_EDITORIAL_SQL_CONTAINER||process.env.UGT_NATIVE_POSTGRES_ROOT)throw Error('fresh_network_none_fixture_required');
  pg.start();let ready=false;for(let n=0;n<30&&!ready;n++){try{ready=pg.ready()}catch{}if(!ready)await new Promise(resolve=>setTimeout(resolve,200))}if(!ready)throw Error('fixture_startup_unavailable');
  fixture.query=async(sql,params)=>{const rows=await pg.query(sql,params);return rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,typeof value==='string'&&(value.startsWith('{')||value.startsWith('['))?JSON.parse(value):value])))};
  fixture.schema=async(sql)=>{await pg.schema(sql)};
  await pg.schema(`CREATE TABLE posts(slug TEXT PRIMARY KEY,headline TEXT NOT NULL,section TEXT,image TEXT,dek TEXT,body JSONB,published BOOLEAN NOT NULL DEFAULT false,date DATE NOT NULL DEFAULT CURRENT_DATE,updated_at TIMESTAMPTZ NOT NULL DEFAULT now()); CREATE TABLE audit_log(id BIGSERIAL PRIMARY KEY,actor TEXT,action TEXT,detail JSONB); INSERT INTO posts(slug,headline,published) VALUES('unpublished-fixture','Unpublished fixture',false);`);
 },30000);
 afterAll(()=>pg.stop());
 it('serves a flag for a published story through edits, hides unpublished slugs, passes briefs and clears on retract',async()=>{
  const candidate=await createUrbanNewsCandidate(source,'fixture-editor','breaking-read');
  const saved=await saveUrbanNewsDraft(candidate.id,1,draft,'fixture-editor');
  const live=await publishUrbanNews(approve(saved),'fixture-owner');
  const url='/news/'+live.slug;
  await setFlag(flag(url));
  // substring() must return the slug capture, or the published post would never match.
  expect(await readBreakingSetting()).toMatchObject({id:'engine-fixture',url});
  // An edit moves the candidate to stage 'draft' while the live snapshot keeps serving.
  const edited=await saveUrbanNewsDraft(live.id,live.revision,{...draft,headline:'Edited fixture breaking announcement'},'fixture-editor');
  expect(edited.stage).toBe('draft');expect(edited.liveRevision).toBe(live.liveRevision);
  expect(await readBreakingSetting()).toMatchObject({url});
  await setFlag(flag('/news/unpublished-fixture'));expect(await readBreakingSetting()).toBeNull();
  await setFlag(flag('/news/no-such-fixture'));expect(await readBreakingSetting()).toBeNull();
  await setFlag(flag('/news/brief/2026-12-03'));expect(await readBreakingSetting()).toMatchObject({url:'/news/brief/2026-12-03'});
  await setFlag(flag('/news/global'));expect(await readBreakingSetting()).toMatchObject({url:'/news/global'});
  // Retract unpublishes the post and, in the same statement, deactivates the flag pointing at it.
  await setFlag(flag(url));
  const retracted=await retractUrbanNews(edited.id,edited.revision,'Fixture facts did not hold up.','fixture-owner');
  expect(retracted.stage).toBe('retracted');
  expect(await stored()).toMatchObject({url,active:false});
  expect(await readBreakingSetting()).toBeNull();
 });
 it('owner clear deactivates any active flag once and writes one audit_log row',async()=>{
  await setFlag(flag('/news/brief/2026-12-03',{source:'desk'}));
  expect(await clearUrbanNewsBreaking('fixture-owner')).toEqual({cleared:true});
  expect(await stored()).toMatchObject({active:false});
  expect(await clearUrbanNewsBreaking('fixture-owner')).toEqual({cleared:false});
  const audit=await pg.query("SELECT actor,detail::text AS detail FROM audit_log WHERE action='urbanNews.breaking.clear'");
  expect(audit).toHaveLength(1);expect(audit[0].actor).toBe('fixture-owner');
  expect(JSON.parse(String(audit[0].detail))).toEqual({id:'engine-fixture',url:'/news/brief/2026-12-03',source:'desk'});
 });
});
