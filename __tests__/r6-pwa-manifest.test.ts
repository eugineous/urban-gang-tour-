import { existsSync, readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

type Icon = { src: string; sizes: string; type: string; purpose?: string };
const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as {
  id: string; name: string; short_name: string; description: string; start_url: string; scope: string; display: string;
  shortcuts: { name: string; url: string; icons?: Icon[] }[]; icons: Icon[]; screenshots?: unknown[];
};
// Owned /assets are tracked outside public; prebuild copies them byte-for-byte.
// Verify their authoritative source even before build, and verify the generated
// public copy whenever it has been prepared by the build workflow.
const file = (src: string) => src.startsWith('/assets/') ? src.slice(1) : 'public' + src;

describe('web app manifest', () => {
  it('has a stable id, a tour and events description and standalone display', () => {
    expect(manifest.id).toBe('/');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.description).toMatch(/Urban Gang Tour/);
    expect(manifest.description).not.toMatch(/Urban News|Breaking news/i);
    expect(manifest.description).toMatch(/buy tickets/i);
    expect(manifest.description).toMatch(/events/i);
    expect(manifest.description.length).toBeLessThanOrEqual(300);
  });

  it('offers Events, My Tickets, gallery and contact shortcuts to real routes', async () => {
    expect(manifest.shortcuts.map(s => [s.name, s.url])).toEqual([['Events', '/events'], ['My Tickets', '/my-tickets'], ['Tour gallery','/gallery'], ['Contact Urban Gang Tour','/book']]);
    for (const url of ['/events', '/my-tickets', '/gallery', '/book']) expect(existsSync(`app${url}/page.tsx`), url).toBe(true);
    for (const icon of manifest.shortcuts.flatMap(s => s.icons ?? [])) {
      expect(existsSync(file(icon.src)), icon.src).toBe(true);
      const meta=await sharp(file(icon.src)).metadata();
      expect(`${meta.width}x${meta.height}`,icon.src).toBe(icon.sizes);
      expect(meta.format,icon.src).toBe('png');
    }
  });

  it('lists a separate maskable 512 icon and monochrome icons, all present at their declared sizes', async () => {
    const purposes = manifest.icons.map(i => i.purpose ?? 'any');
    expect(purposes).toContain('any');
    const maskable = manifest.icons.filter(i => i.purpose === 'maskable');
    expect(maskable).toHaveLength(1);
    expect(maskable[0].sizes).toBe('512x512');
    expect(manifest.icons.filter(i => i.purpose === 'any').map(i => i.src)).not.toContain(maskable[0].src);
    expect(manifest.icons.filter(i => i.purpose === 'monochrome').length).toBeGreaterThanOrEqual(1);
    for (const icon of manifest.icons) {
      expect(existsSync(file(icon.src)), icon.src).toBe(true);
      const meta = await sharp(file(icon.src)).metadata();
      expect(`${meta.width}x${meta.height}`, icon.src).toBe(icon.sizes);
      expect(meta.format, icon.src).toBe('png');
      expect(statSync(file(icon.src)).size, icon.src).toBeLessThan(120_000);
      if (icon.src.startsWith('/assets/')) {
        const built='public'+icon.src;
        if (process.env.UGT_VERIFY_GENERATED_PWA==='1') expect(existsSync(built),built).toBe(true);
        if (existsSync(built)) expect(readFileSync(built).equals(readFileSync(file(icon.src))),built).toBe(true);
        expect(readFileSync('scripts/sync-assets.mjs','utf8')).toContain('await cp(src, dest,');
      }
    }
  });

  it('keeps the maskable icon opaque to the edges (full-bleed safe zone)', async () => {
    const { data, info } = await sharp('public/icon-maskable-512.png').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const [x, y] of [[0, 0], [511, 0], [0, 511], [511, 511], [256, 4]]) expect(data[(y * info.width + x) * 4 + 3], `${x},${y}`).toBe(255);
  });

  it('ships monochrome icons as white silhouettes on transparency (the platform tints by alpha)', async () => {
    for (const src of ['/icon-badge-96.png', '/icon-monochrome-512.png']) {
      const { data } = await sharp(file(src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let opaque = 0, transparent = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 200) { opaque++; expect(Math.min(data[i], data[i + 1], data[i + 2]), src).toBeGreaterThan(240); }
        if (data[i + 3] === 0) transparent++;
      }
      expect(opaque, src).toBeGreaterThan(0);
      expect(transparent, src).toBeGreaterThan(0);
    }
  });

  it('declares screenshots only when real captures exist', () => {
    for (const shot of (manifest.screenshots ?? []) as { src: string }[]) expect(existsSync(file(shot.src)), shot.src).toBe(true);
  });
});

describe('release files are never cached', () => {
  it('serves sw.js, manifest.json and release-client.js with no-store in both runtimes', async () => {
    const worker = readFileSync('worker-runtime.mjs', 'utf8');
    expect(worker).toContain("['/sw.js','/release-client.js','/manifest.json'].includes(url.pathname)");
    const config = (await import('../next.config.mjs')).default as { headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> };
    const rules = await config.headers();
    for (const path of ['/sw.js', '/manifest.json', '/release-client.js']) {
      const rule = rules.find(r => r.source === path);
      expect(rule, path).toBeDefined();
      expect(rule!.headers.find(h => h.key === 'Cache-Control')?.value, path).toBe('no-store');
    }
  });
});
