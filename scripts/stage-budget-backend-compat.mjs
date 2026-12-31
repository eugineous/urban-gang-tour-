import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
export const BASE_WORKER_SHA='b943c9b5cc055497de013df8485f600441484c001a51747314307e1cdd0bb0e1';
export const HELPER_SOURCE_SHA='ba4c3c24e5e785d1516ceb23721900eb680e11ff026575c16b8047392bebc80e';
export const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const anchors={"save":"                case \"budget.save\": {\n                  let a4 = I(e2.eventId), b4 = e2.data;\n                  if (!b4 || typeof b4 != \"object\") return F(\"missing_data\");\n                  if (a4) await (0, d.q)(\"UPDATE ops_events SET name=COALESCE(NULLIF($1,''),name), school=$2, event_date=COALESCE($3,event_date), distance_band=$4, updated_at=now() WHERE id=$5\", [H(b4.eventName, 200), H(b4.school, 200), J(b4.eventDate), H(b4.distanceBand || \"near\", 10), a4]);\n                  else {\n                    let c5 = H(b4.eventName, 200);\n                    if (!c5) return F(\"missing_event_name\");\n                    a4 = (await (0, d.q)(\"INSERT INTO ops_events (name, school, event_date, distance_band) VALUES ($1,$2,$3,$4) RETURNING id\", [c5, H(b4.school, 200), J(b4.eventDate), H(b4.distanceBand || \"near\", 10)]))[0].id;\n                  }\n                  let c4 = await (0, d.q)(\"SELECT COALESCE(MAX(version),0)+1 AS next FROM ops_budgets WHERE event_id=$1\", [a4]), f2 = Number(c4[0].next), g2 = await (0, d.q)(\"INSERT INTO ops_budgets (event_id, version, data) VALUES ($1,$2,$3) RETURNING id, version, created_at\", [a4, f2, JSON.stringify(b4)]);\n                  return await (0, m.el)(\"ops.budget.save\", { eventId: a4, version: f2 }), j.NextResponse.json({ ok: true, eventId: a4, row: g2[0] });\n                }\n","pre":"            } else if (X[c3] && !(0, k.z9)(a3, X[c3])) return F(\"forbidden\", 403);\n            if (!(0, d.hasDb)()) return F(\"db_not_configured\", 503);\n","get":"                case \"event\": {\n                  if (!e2) return F(\"missing_id\");\n                  let b4 = await (0, d.q)(\"SELECT * FROM ops_events WHERE id=$1\", [e2]);"};
// Exact already-deployed Magazine corrections and security guards.
const magazinePreserve=["async function y(a2) {\n          await i();\n          let b2 = await (0, f.q)(\"SELECT count(*)::text AS n FROM magazine_purchases p JOIN orders o ON o.id=p.order_id WHERE p.issue_id=$1 AND o.status IN ('paid','fulfilled')\", [a2]);\n          const raw=b2[0]?.n, count=typeof raw==='string'&&/^\\d+$/.test(raw)?Number(raw):NaN;\n          if(!Number.isSafeInteger(count)||count<0)throw Error('buyer_count_unavailable');\n          return count;\n        }","async function w(a3) {\n            return { id: a3.id, title: a3.title, monthLabel: a3.monthLabel, status: a3.status, priceKes: a3.priceKes, revision: a3.revision, cover: a3.cover, sections: { letter: a3.sections.letter, coverStory: a3.sections.coverStory?.headline ?? null, editions: a3.sections.features.editions.map((a4) => ({ label: a4.label, count: a4.stories.length })), charts: a3.sections.charts.rows.length, events: a3.sections.events.recap.length + a3.sections.events.upcoming.length }, rendered: !!a3.pdfKey, pdfBytes: a3.pdfBytes, slides: a3.slides.map((a4) => ({ n: a4.n, bytes: a4.bytes })), expectedSlides: a3.status === \"building\" ? 0 : (0, p.n)(a3).length, copySource: a3.copySource, copyProvider: a3.copyProvider, instagram: a3.instagram, autoPublish: a3.autoPublish, titleLocked: a3.titleLocked, buyers: await (0, l.xL)(a3.id).catch(() => null), createdAt: a3.createdAt, updatedAt: a3.updatedAt, publishedAt: a3.publishedAt };\n          }","async function x(a3) {\n            let b3 = await u(a3, \"read\");\n            if (b3) return b3;\n            try {\n              let a4 = await (0, l.ts)();\n              return t({ buyerCountsVersion: 1, issues: await Promise.all(a4.map(w)), instagram: { autopost: (0, o._Z)() }, defaults: { priceKes: q.PV }, storage: (0, m.kr)(), renderDispatch: !!process.env.GH_DISPATCH_TOKEN });\n            } catch {\n              return t({ error: \"magazine_unavailable\" }, 503);\n            }\n          }","async function u(a3, b3) {\n            return await (0, f.XD)(a3) ? (b3 === \"delete\" ? (0, f.jm)(a3) : (0, f.z9)(a3, \"content\")) ? b3 === \"read\" || (0, g.o)(a3) ? (0, h.if)(\"admin-magazine:\" + (0, h.Nr)(a3), b3 === \"read\" ? 120 : 30, 6e4) ? (0, e.hasDb)() ? null : t({ error: \"db_not_configured\" }, 503) : t({ error: \"too_many_requests\" }, 429) : t({ error: \"bad_origin\" }, 403) : t({ error: \"forbidden\" }, 403) : t({ error: \"unauthorized\" }, 401);\n          }","async function z(a2) {\n          if (await y(a2) > 0) return { deleted: false, keys: [], blocked: \"issue_has_buyers\" };\n          let b2 = await t(a2), c2 = await (0, f.q)(\"DELETE FROM magazine_issues WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM magazine_purchases p JOIN orders o ON o.id=p.order_id WHERE p.issue_id=$1 AND o.status IN ('paid','fulfilled')) RETURNING id\", [a2]);\n          return { deleted: c2.length === 1, keys: c2.length ? b2 : [] };\n        }"];
const preValidation=`            if (c3 === "budget.save") {
              if (e2.eventId !== null && (!Number.isSafeInteger(e2.eventId) || e2.eventId <= 0)) return F("invalid_event_id");
              if (!e2.data || typeof e2.data !== "object" || Array.isArray(e2.data)) return F("missing_data");
              if (!ugtBudgetSaveCompat.validBudgetExpectation(e2.eventId, e2.expectedVersion, e2.expectedEventRevision)) return F("budget_revision_required", 428);
              if (!H(e2.data.eventName, 200)) return F("missing_event_name");
            }
`;
const save=`                case "budget.save": {
                  const eventId=e2.eventId, data=e2.data, expectedVersion=e2.expectedVersion, expectedEventRevision=e2.expectedEventRevision;
                  const pool=(0,d.db)();
                  if (!pool) return F("db_not_configured",503);
                  try {
                    const saved=await ugtBudgetSaveCompat.saveBudgetVersion(pool,{eventId,expectedVersion,expectedEventRevision,data,header:[H(data.eventName,200),H(data.school,200),J(data.eventDate),H(data.distanceBand || "near",10)]});
                    await (0,m.el)("ops.budget.save",{eventId:saved.eventId,version:saved.row.version});
                    return j.NextResponse.json({ok:true,...saved});
                  } catch (error) {
                    if (error instanceof ugtBudgetSaveCompat.BudgetConflict) return F(error.code,error.status);
                    throw error;
                  }
                }
`;
export async function makePlan(helperSource){
 if(sha(helperSource)!==HELPER_SOURCE_SHA)throw Error('candidate Budgeter helper source hash mismatch');
 const {code}=await transform(helperSource,{loader:'ts',format:'cjs',target:'es2022',minify:false});
 // Scoped CJS object avoids adding new Worker module exports/bindings.
 if(/\brequire\s*\(/g.test(code))throw Error('Unexpected dependency in budget helper');
 const closure='\nconst ugtBudgetSaveCompat=(()=>{const module={exports:{}};const exports=module.exports;\n'+code+'\nreturn module.exports;})();\n';
 return {baseSha:BASE_WORKER_SHA,routeMarker:'.open-next/server-functions/default/.next/server/app/api/admin/ops/route.js',exportMarker:'export {LiveHub,tourLimiter as SharedRateLimiter,tourProtected as default};',preserve:magazinePreserve,patches:[
  {before:anchors.pre,after:anchors.pre.replace('            if (!(0, d.hasDb)())',preValidation+'            if (!(0, d.hasDb)())')},
  {before:anchors.get,after:anchors.get.replace('SELECT * FROM ops_events WHERE id=$1', "SELECT *, COALESCE(EXTRACT(EPOCH FROM updated_at)::text,'none') AS budget_revision FROM ops_events WHERE id=$1")},
  {before:anchors.save,after:save},
 ],closure};
}
// Pure, portable patch. Caller MUST separately hash-pin bytes to plan.baseSha.
// Suitable for an authorized connector read-only dry run; never uploads.
export function patchBudgetWorker(text,plan){
 if(text.includes('ugtBudgetSaveCompat')||text.split(plan.routeMarker).length!==2||text.split(plan.exportMarker).length!==2)throw Error('Unexpected live Worker graph');
 if(!Array.isArray(plan.preserve)||plan.preserve.length!==5||!plan.preserve.every(a=>text.split(a).length===2))throw Error('Magazine compatibility or permission/deletion guard mismatch');
 let result=text;
 for(const {before,after} of plan.patches){
  if(before===after||result.split(before).length!==2)throw Error('Budget backend exact anchor mismatch');
  result=result.replace(before,after);
 }
 const suffix='\n//# sourceMappingURL=worker.js.map\n';
 if(!result.endsWith(suffix))throw Error('Unexpected live worker source map suffix');
 result=result.slice(0,-suffix.length)+plan.closure+suffix;
 if(!plan.preserve.every(a=>result.split(a).length===2))throw Error('Magazine compatibility disturbed');
 // Invert only the approved Budgeter edits. Everything else must be exact.
 let reversed=result.replace(plan.closure,'');
 for(const {before,after} of [...plan.patches].reverse()){
  if(reversed.split(after).length!==2)throw Error('Reverse anchor mismatch');
  reversed=reversed.replace(after,before);
 }
 if(reversed!==text)throw Error('Unrelated Worker bytes changed');
 return result;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const [, ,workerPath,helperPath,outPath]=process.argv;
 if(!workerPath||!helperPath||!outPath)throw Error('Usage: stage-budget-backend-compat.mjs worker.js budget-save.ts output.mjs');
 const worker=await readFile(workerPath,'utf8'),helper=await readFile(helperPath,'utf8');
 const plan=await makePlan(helper);
 if(sha(worker)!==plan.baseSha)throw Error('Live Worker hash changed; re-audit, do not patch');
 const patched=patchBudgetWorker(worker,plan);
 await writeFile(outPath,patched,{flag:'wx'});
 console.log(JSON.stringify({before:plan.baseSha,after:sha(patched),chars:patched.length,patchCount:plan.patches.length}));
}
