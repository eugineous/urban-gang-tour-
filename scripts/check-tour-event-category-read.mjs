// Run with isolated PGlite (no production connection): UGT_PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node scripts/check-tour-event-category-read.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const src=await readFile(new URL('../app/api/admin/ops/route.ts',import.meta.url),'utf8');
const block=src.split('case "tourEvents": {')[1].split('case "products": {')[0];
const cols=block.match(/const cols = `([^\x60]+)`;/)[1];
const expression=block.match(/rows: rows\.map\(([^\n]+)\) \}\);/)[1];
const project=new Function('return ('+expression+')')();
const db=new PGlite();await db.waitReady;
await db.exec(`CREATE TABLE tour_events(id text, slug text, kind text, name text, event_date date, date_label text, event_time text, venue text, city text, accent text, status text, priority int, image text, description text, tiers jsonb, logo text, testimonial text, recovery jsonb, partner_details jsonb, previous_start_at timestamp, created_at timestamp, updated_at timestamp);
INSERT INTO tour_events(id,name) VALUES('legacy','Fixture');`);
const get=async()=> (await db.query('SELECT '+cols+' FROM tour_events ORDER BY id')).rows.map(project);
let rows=await get();assert.equal(rows.length,1);assert.equal(Object.hasOwn(rows[0],'category_id'),false);assert.equal(Object.hasOwn(rows[0],'category_known'),false);
await db.exec("ALTER TABLE tour_events ADD COLUMN category_id text; INSERT INTO tour_events(id,name,category_id) VALUES('assigned','Fixture assigned','school-category');");
rows=await get();assert.equal(rows[0].category_id,'school-category');assert.equal(rows[1].category_id,null);assert(rows.every(r=>!Object.hasOwn(r,'category_known')));
await db.close();console.log('PASS old schema omits unknown category; existing schema distinguishes assigned and explicit null (local synthetic SQL only)');
