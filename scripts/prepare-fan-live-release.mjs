// Apply the feature to the exact live Worker when the membership source is
// newer than the source checkout. Fails closed on an unexpected bundle.
import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MEMBERSHIP_QUOTE,priceCompiledMembership} from '../lib/membership-pricing.mjs';

const [active,output] = process.argv.slice(2);
if (!active || !output) throw Error('Use: prepare-fan-live-release.mjs <live release directory> <output directory>');
const root = fileURLToPath(new URL('../',import.meta.url));
const liveAssets = [
  'static/chunks/app/layout-88262c56771c5677.js',
  'static/chunks/app/account/page-18cfb76b39399c45.js',
  'static/chunks/app/membership/page-1b914214c420f03b.js',
];
const publish = async (path,contents) => writeFile(resolve(output,path),contents);
function replaceOne(source,before,after) {
  if (source.split(before).length!==2) throw Error(`Unexpected compiled source: ${before.slice(0,120)}`);
  return source.replace(before,after);
}
await mkdir(output,{recursive:true,mode:0o700});
await mkdir(resolve(output,'lib/fan-trivia'),{recursive:true});
let worker = await readFile(resolve(active,'worker-patched.js'),'utf8');
if (!/"name"|name: "Fan"/.test(worker) || !worker.includes('Join the Gang from KES 5.')) throw Error('Wrong active membership release');
worker = priceCompiledMembership(worker);
worker = replaceOne(worker,'initialTier: (0, g.TF)(b3) ? b3 : "insider"','initialTier: (0, g.TF)(b3) ? b3 : "fan"');
const pricing = {};
for (const asset of liveAssets) {
  const filename = `${asset.split('/').pop().slice(0,-3)}-${MEMBERSHIP_QUOTE}.js`;
  if (!worker.includes(asset)) throw Error(`Missing asset reference: ${asset}`);
  worker = worker.replaceAll(asset,`static/chunks/ugt-membership/${filename}`);
  const old = await readFile(resolve(output,'assets',asset.split('/').pop()),'utf8');
  let next = priceCompiledMembership(old);
  if (next===old) throw Error(`Missing price in ${asset}`);
  if (asset.includes('/membership/')) {
    next=replaceOne(next,'fetch("/api/membership/checkout",{method:"POST",headers:{"Content-Type":"application/json"}',
      `fetch("/api/membership/checkout",{method:"POST",headers:{"Content-Type":"application/json","X-UGT-Membership-Quote":"${MEMBERSHIP_QUOTE}"}`);
    next=replaceOne(next,'let m={invalid_email:',
      'let m={membership_price_changed:"Membership prices have changed. Reload this page to see the current prices before paying.",invalid_email:');
  }
  pricing[filename]=next;
}
const branchStart = '(g2 = await (0, n.Q0)(f2)) && g2.state !== "prepared") return t(g2);';
worker = replaceOne(worker,branchStart,
  '(g2 = await (0, n.Q0)(f2)) && (g2.state !== "prepared" || g2.total !== e2.priceKes)) return g2.total === e2.priceKes ? t(g2) : s({ orderId: g2.orderId }, 202);');
worker = replaceOne(worker,'if (g2 = h2.attempt, await (0, p.recordPendingMembership)',
  'if (h2.attempt.total !== e2.priceKes) return s({ orderId: h2.attempt.orderId }, 202);\n                if (g2 = h2.attempt, await (0, p.recordPendingMembership)');
const limiter = '  async fetch(request3) {\n    if (request3.method !== "POST") return new Response("Method not allowed", { status: 405 });\n    const body = await request3.json().catch(() => null);';
worker = replaceOne(worker,limiter,limiter.replace('  async fetch(request3) {','  async fetch(request3) {\n    if (new URL(request3.url).hostname === "trivia.internal") return serveTriviaStorage(this.state,request3);'));
worker = replaceOne(worker,'href: "/news", children: "Read the news"','href: "/play", children: "Play TV trivia"');
const alarm = '  async alarm() {\n    const records = await this.state.storage.list();';
worker = replaceOne(worker,alarm,alarm.replace('    const records',`    const game = await this.state.storage.get('live-session');
    if (game) {
      if (game.reset <= Date.now()) await this.state.storage.deleteAll();
      else await this.state.storage.setAlarm(game.reset);
      return;
    }
    const records`));
const entry = 'var worker_default2 = installAppBridge(attachOfficialShop(createWorker(worker_default),homepageMerchChunk), name => recoveryAssets[name]);';
worker = replaceOne(worker,entry,`import {serveFanTrivia} from "./fan-trivia-bridge.mjs";
import {serveTriviaStorage} from "./lib/fan-trivia/storage.mjs";
import fanAssets from "./fan-trivia-assets.mjs";
const {trivia,pricing} = fanAssets;
var worker_default2 = installAppBridge(serveFanTrivia(attachOfficialShop(createWorker(worker_default),homepageMerchChunk),name=>trivia[name],pricing),name=>recoveryAssets[name]);`);
await publish('worker-patched.js',worker);

async function publicAssets(keys) {
  return Object.fromEntries(await Promise.all(keys.map(async key=>[key,await readFile(resolve(root,'public',key.replace(/^\//,'')),'utf8')])));
}
await publish('fan-trivia-assets.mjs','export default '+JSON.stringify({pricing,trivia:await publicAssets(['fan-trivia.css','fan-trivia.js','fan-trivia-invite.js','live-trivia.js'])})+';\n');
await publish('installed-app-assets.mjs','export default '+JSON.stringify(await publicAssets(['/sw.js','/release-client.js','installed-app-entry.js','installed-app-navigation.js','installed-app.css']))+';\n');
for(const name of ['fan-trivia-bridge.mjs','installed-app-bridge.mjs','lib/membership-pricing.mjs','lib/fan-trivia/rounds.mjs','lib/fan-trivia/question-bank.mjs','lib/fan-trivia/live.mjs','lib/fan-trivia/page.mjs','lib/fan-trivia/storage.mjs','lib/fan-trivia/http.mjs']) {
  await copyFile(resolve(root,name),resolve(output,name));
}
for (const name of ['shop-live-bridge.mjs','homepage-merch-label.mjs','settings.json']) await copyFile(resolve(active,name),resolve(output,name));
const previous = JSON.parse(await readFile(resolve(active,'staged.json'),'utf8')).id;
await publish('deployment.json',JSON.stringify({versions:[{version_id:previous,percentage:100}]}));
const meta = JSON.parse(await readFile(resolve(active,'upload-metadata.json'),'utf8'));
meta.annotations['workers/message']='Set membership from KES 50 and add free daily fan trivia';
await publish('upload-metadata.json',JSON.stringify(meta));
console.log('Prepared fan trivia and membership release against the pinned live Worker.');
