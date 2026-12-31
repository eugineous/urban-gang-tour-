// Synthetic, exact-anchor compatibility staging for the active bundled Next Worker.
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export const BASE_WORKER_SHA='6bb89bfb2c7246e5a4cfcdd910fe9b1cf6ebe4ea6ce41b442e363a849b292ce2';
export const SOURCE_SHAS={route:'4a2d9858ef2324420f60a383efe9e8d8a1fb760c7d3d15dff961333008fad3b8',store:'cdb12d459e845e65509b05162fe09fd257eb670b2178c153bd6e66009bf74d86'};
export const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
export const compiled={
  "count": "async function y(a2) {\n          await i();\n          let b2 = await (0, f.q)(\"SELECT count(*)::text AS n FROM magazine_purchases p JOIN orders o ON o.id=p.order_id WHERE p.issue_id=$1 AND o.status IN ('paid','fulfilled')\", [a2]);\n          return Number(b2[0]?.n || 0);\n        }",
  "del": "async function z(a2) {\n          if (await y(a2) > 0) return { deleted: false, keys: [], blocked: \"issue_has_buyers\" };\n          let b2 = await t(a2), c2 = await (0, f.q)(\"DELETE FROM magazine_issues WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM magazine_purchases p JOIN orders o ON o.id=p.order_id WHERE p.issue_id=$1 AND o.status IN ('paid','fulfilled')) RETURNING id\", [a2]);\n          return { deleted: c2.length === 1, keys: c2.length ? b2 : [] };\n        }",
  "guard": "async function u(a3, b3) {\n            return await (0, f.XD)(a3) ? (b3 === \"delete\" ? (0, f.jm)(a3) : (0, f.z9)(a3, \"content\")) ? b3 === \"read\" || (0, g.o)(a3) ? (0, h.if)(\"admin-magazine:\" + (0, h.Nr)(a3), b3 === \"read\" ? 120 : 30, 6e4) ? (0, e.hasDb)() ? null : t({ error: \"db_not_configured\" }, 503) : t({ error: \"too_many_requests\" }, 429) : t({ error: \"bad_origin\" }, 403) : t({ error: \"forbidden\" }, 403) : t({ error: \"unauthorized\" }, 401);\n          }",
  "view": "async function w(a3) {\n            return { id: a3.id, title: a3.title, monthLabel: a3.monthLabel, status: a3.status, priceKes: a3.priceKes, revision: a3.revision, cover: a3.cover, sections: { letter: a3.sections.letter, coverStory: a3.sections.coverStory?.headline ?? null, editions: a3.sections.features.editions.map((a4) => ({ label: a4.label, count: a4.stories.length })), charts: a3.sections.charts.rows.length, events: a3.sections.events.recap.length + a3.sections.events.upcoming.length }, rendered: !!a3.pdfKey, pdfBytes: a3.pdfBytes, slides: a3.slides.map((a4) => ({ n: a4.n, bytes: a4.bytes })), expectedSlides: a3.status === \"building\" ? 0 : (0, p.n)(a3).length, copySource: a3.copySource, copyProvider: a3.copyProvider, instagram: a3.instagram, autoPublish: a3.autoPublish, titleLocked: a3.titleLocked, buyers: await (0, l.xL)(a3.id).catch(() => 0), createdAt: a3.createdAt, updatedAt: a3.updatedAt, publishedAt: a3.publishedAt };\n          }",
  "get": "async function x(a3) {\n            let b3 = await u(a3, \"read\");\n            if (b3) return b3;\n            try {\n              let a4 = await (0, l.ts)();\n              return t({ issues: await Promise.all(a4.map(w)), instagram: { autopost: (0, o._Z)() }, defaults: { priceKes: q.PV }, storage: (0, m.kr)(), renderDispatch: !!process.env.GH_DISPATCH_TOKEN });\n            } catch {\n              return t({ error: \"magazine_unavailable\" }, 503);\n            }\n          }"
};
export function makePlan(routeSource,storeSource){
 if(sha(routeSource)!==SOURCE_SHAS.route||sha(storeSource)!==SOURCE_SHAS.store)throw Error('Magazine source hash mismatch');
 return {baseSha:BASE_WORKER_SHA,routeMarker:'.open-next/server-functions/default/.next/server/app/api/admin/magazine/route.js',exportMarker:'export {LiveHub,tourLimiter as SharedRateLimiter,tourProtected as default};',preserve:[compiled.guard,compiled.del],patches:[
  {before:compiled.count,after:compiled.count.replace('return Number(b2[0]?.n || 0);',String.raw`const raw=b2[0]?.n, count=typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):NaN;
          if(!Number.isSafeInteger(count)||count<0)throw Error('buyer_count_unavailable');
          return count;`)},
  {before:compiled.view,after:compiled.view.replace('buyers: await (0, l.xL)(a3.id).catch(() => 0)','buyers: await (0, l.xL)(a3.id).catch(() => null)')},
  {before:compiled.get,after:compiled.get.replace('return t({ issues: await Promise.all(a4.map(w))','return t({ buyerCountsVersion: 1, issues: await Promise.all(a4.map(w))')}
 ]};
}
// Portable pure anchor patch. Caller MUST separately hash-pin the ORIGINAL live bytes.
// Multiple independent plans may be composed only after original bytes match all base hashes.
export function patchMagazineWorker(text,plan){
 if(text.includes('buyerCountsVersion')||text.split(plan.routeMarker).length!==2||text.split(plan.exportMarker).length!==2||!text.endsWith('\n//# sourceMappingURL=worker.js.map\n'))throw Error('Unexpected live Worker graph');
 for(const a of plan.preserve)if(text.split(a).length!==2)throw Error('Magazine permission/delete guard mismatch');
 let result=text;
 for(const {before,after} of plan.patches){
  if(before===after||result.split(before).length!==2)throw Error('Magazine backend exact anchor mismatch');
  result=result.replace(before,after);
 }
 return result;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const [,,workerPath,routePath,storePath,outPath]=process.argv;
 if(!workerPath||!routePath||!storePath||!outPath)throw Error('Usage: stage-magazine-backend-compat.mjs worker.js magazine/route.ts magazine/store.ts output.mjs');
 const worker=await readFile(workerPath,'utf8'),route=await readFile(routePath,'utf8'),store=await readFile(storePath,'utf8');
 const plan=makePlan(route,store);
 if(sha(worker)!==plan.baseSha)throw Error('Live Worker hash changed; re-audit, do not patch');
 const patched=patchMagazineWorker(worker,plan);
 await writeFile(outPath,patched,{flag:'wx'});
 console.log(JSON.stringify({before:plan.baseSha,after:sha(patched),chars:patched.length,patchCount:plan.patches.length}));
}

