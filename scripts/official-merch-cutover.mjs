import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

import {replaceColorBlast} from '../lib/official-merch-replacement.mjs';
export {replaceColorBlast} from '../lib/official-merch-replacement.mjs';
const origin = 'https://urbangangtour.co.ke';

export async function loadReplacementCatalogue() {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('../data/official-merch.ts', import.meta.url))],
    bundle: true, write: false, platform: 'node', format: 'esm',
  });
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
}

async function main() {
  const catalogue = await loadReplacementCatalogue();
  if (process.argv.length === 2) {
    console.log(JSON.stringify({
      mode: 'plan', archive: catalogue.retiredColorBlastIds,
      replacements: catalogue.officialMerchProducts.map(({id, name, image}) => ({id, name, image})),
    }, null, 2));
    return;
  }
  if (process.argv.length !== 3 || process.argv[2] !== '--apply') throw new Error('usage: node scripts/official-merch-cutover.mjs [--apply]');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL_required');
  // Ensure the production storefront understands the new collection before
  // moving catalogue rows. A successful WebP fetch alone only proves storage.
  const response = await fetch(origin+'/api/site-data/products', {cache: 'no-store', signal: AbortSignal.timeout(12000)});
  const body = response.ok ? await response.json() : null;
  if (!Array.isArray(body?.products) || body.products.some(product => catalogue.isRetiredColorBlastProduct(product.id))) {
    throw new Error('production_storefront_still_serves_color_blast');
  }
  const sample = catalogue.officialMerchProducts[0];
  const asset = await fetch(origin+sample.image, {method: 'HEAD', signal: AbortSignal.timeout(12000)});
  if (!asset.ok || !asset.headers.get('content-type')?.startsWith('image/webp')) throw new Error('production_replacement_artwork_missing');

  const {Pool} = await import('@neondatabase/serverless');
  const pool = new Pool({connectionString: process.env.DATABASE_URL, max: 1});
  try {
    const client = await pool.connect();
    try { console.log(await replaceColorBlast(client, catalogue)); }
    finally { client.release(); }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // The operator sees activation errors without a database URL or driver text.
    const message = error instanceof Error ? error.message : '';
    console.error(/^(?:usage: |DATABASE_URL_required$|production_|replacement_|expected_active_made_to_order_)/.test(message) ? message : 'official_merch_cutover_failed');
    process.exitCode = 1;
  });
}
