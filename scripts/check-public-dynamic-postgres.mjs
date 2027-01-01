import assert from 'node:assert/strict';
import pg from 'pg';
import {readDynamicProjection,MAGAZINE_SQL} from '../public-dynamic-projection.mjs';
// Deliberately hard-coded local synthetic PostgreSQL, never existing configured DB.
const c=new pg.Client({host:'127.0.0.1',port:5432,database:'ugt_public_dynamic_fixture',user:'postgres',password:'fixture-only'});
await c.connect();
try{
 await c.query(`CREATE TEMP TABLE magazine_issues(id text primary key,title text,price_kes integer,cover jsonb,sections jsonb,status text,pdf_key text,slides jsonb)`);
 const cover={headline:'Synthetic public headline',image:{src:'/assets/cover.webp',alt:'Cover',credit:'Synthetic credit'},coverLines:['Public'],standfirst:'Public'};
 const sections={coverStory:{body:['PAID_CONTENT_MUST_NOT_LEAK']},features:{editions:[{stories:[{body:['PAID_CONTENT_MUST_NOT_LEAK']}]},{stories:[]}]},charts:{rows:[{track:'PAID_CONTENT_MUST_NOT_LEAK'}],stories:[]},events:{recap:[],upcoming:[{name:'PAID_CONTENT_MUST_NOT_LEAK'}]}};
 for(const [id,status,key,price] of [['2026-12','published','SECRET_PDF_STORAGE_KEY',523],['2026-11','published',null,99],['2026-10','unpublished','SECRET_UNPUBLISHED_KEY',99],['2026-09','building','SECRET_BUILD_KEY',99]]){
  await c.query('INSERT INTO magazine_issues VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,'Synthetic '+id,price,JSON.stringify(cover),JSON.stringify(sections),status,key,JSON.stringify([{n:1,key:'SECRET_SLIDE_KEY',bytes:300}])]);
 }
 const v=await readDynamicProjection('/magazine',async(sql,args)=>{assert.equal(sql,MAGAZINE_SQL);assert.deepEqual(args,[]);return (await c.query(sql,args)).rows},null);
 assert.equal(v.issues.length,1);assert.equal(v.issues[0].id,'2026-12');assert.equal(v.issues[0].priceKes,523);assert.equal(v.issues[0].pageCount,8);
 assert.equal(v.issues[0].cover.slide,'/api/magazine/2026-12/slides/1');
 assert(!JSON.stringify(v).includes('SECRET_'));assert(!JSON.stringify(v).includes('PAID_CONTENT'));
 await c.query("UPDATE magazine_issues SET status='unpublished' WHERE id='2026-12'");
 assert.deepEqual((await readDynamicProjection('/magazine',async(s,a)=>(await c.query(s,a)).rows,null)).issues,[]);
 console.log('Synthetic local PostgreSQL: exact published/priced index and computed page count, unpublished/unrendered excluded, storage keys and paid content never projected');
}finally{await c.end()}
