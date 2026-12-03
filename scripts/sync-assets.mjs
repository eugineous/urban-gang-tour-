// Copies /assets -> /public/assets before dev/build so Next serves owned media
// without physically relocating the files in git (keeps the diff small).
import { cp, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const src = path.join(root, 'assets');
const destDir = path.join(root, 'public');
const dest = path.join(destDir, 'assets');

// A font file that is really an HTML error page (a failed CDN download saved
// under a .woff2 name) silently falls back to system type in production. Fail
// the build instead: every shipped .woff2 must start with the wOF2 signature.
async function assertRealWoff2(dir) {
  if (!existsSync(dir)) return;
  for (const entry of await readdir(dir, { recursive: true })) {
    const name = String(entry);
    if (!name.toLowerCase().endsWith('.woff2')) continue;
    const head = (await readFile(path.join(dir, name))).subarray(0, 4).toString('latin1');
    if (head !== 'wOF2') throw new Error(`[sync-assets] ${name} is not a woff2 file (signature ${JSON.stringify(head)})`);
  }
}

async function main() {
  if (!existsSync(src)) {
    console.warn('[sync-assets] no /assets dir found, skipping');
    return;
  }
  await assertRealWoff2(path.join(src, 'fonts'));
  await mkdir(destDir, { recursive: true });
  // .orig.* are local pre-compression masters (gitignored) - never ship them
  // These three committed public files are already compressed. Copying their
  // source masters over them silently undid the previous performance fix.
  const optimized = new Set(['poster.png', 'video/hero-1.mp4', 'video/hero-main.mp4']);
  await cp(src, dest, { recursive: true, preserveTimestamps: true, filter: (p) => {
    if (/\.orig\.[a-z0-9]+$/i.test(p)) return false;
    const rel = path.relative(src, p).split(path.sep).join('/');
    return !(optimized.has(rel) && existsSync(path.join(dest, rel)));
  } });
  const s = await stat(dest);
  console.log('[sync-assets] copied /assets -> /public/assets', s.isDirectory() ? '(ok)' : '');
  await import('./build-light-media.mjs');
}

main().catch((e) => {
  console.error('[sync-assets] failed:', e);
  process.exit(1);
});
