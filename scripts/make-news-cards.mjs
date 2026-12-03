// Urban News story cards: first-party graphics for stories that have no photo
// of their own (automated chart briefs, daily briefs). Google News, Top
// Stories and Discover need an article image; these are honest Urban News
// graphics (our wordmark, our type, our colours), never a fabricated photo
// and never another publisher's or platform's artwork.
//
// Run once and commit the output:
//   node scripts/make-news-cards.mjs
//
// Text is converted to vector outlines with fontkit (a transitive dependency
// of Next) from the site's own Cabinet Grotesk display face, so the bitmap
// never depends on whichever system fonts librsvg finds. sharp renders each
// SVG and writes a mozjpeg JPEG per crop. Every crop is composed for its own
// aspect ratio rather than cut from one frame, so nothing important is lost.
//
// Output: public/news-cards/<kind>-v<VERSION>-<16x9|4x3|1x1|16x9-800>.jpg. The version
// is in the filename: change the art, bump VERSION (and NEWS_CARD_VERSION in
// app/_lib/seo.ts) so cached copies are never stale.
import sharp from 'sharp';
import * as fontkit from 'fontkit';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VERSION = 1;
const OUT = 'public/news-cards';
const QUALITY = 82;

// Same art direction as app/tokens.css.
const C = {
  magenta: '#c60073',
  magentaDeep: '#7a0047',
  magentaSoft: '#ff4fa8',
  ink: '#0a0a0a',
  ink2: '#5c5c5c',
  ink3: '#9a9a9a',
  bg: '#ffffff',
  tint: '#f5f5f5',
};

export const CROPS = [
  { name: '16x9', width: 1600, height: 900 },
  { name: '4x3', width: 1600, height: 1200 },
  { name: '1x1', width: 1200, height: 1200 },
];

// Smaller on-page variants (srcset candidates for the story cover on phones),
// drawn from a full-size crop's art and scaled down, so they look identical.
// Not used as NewsArticle/og images, which stay at 1200px or wider.
export const SMALL = [
  { name: '16x9-800', width: 800, height: 450, art: CROPS[0] },
];

export const CARDS = [
  { kind: 'chart', kicker: 'CHARTS', title: ['Charts'], sub: 'Song rankings, tracked daily', motif: 'chart' },
  { kind: 'brief', kicker: 'DAILY BRIEF', title: ['Daily', 'Brief'], sub: 'The day’s stories, in short', motif: 'brief' },
  { kind: 'kenya', kicker: 'KENYA EDITION', title: ['Kenya'], sub: 'Entertainment, sport and culture', motif: 'kenya' },
  { kind: 'east-africa', kicker: 'EAST AFRICA EDITION', title: ['East', 'Africa'], sub: 'Entertainment, sport and culture', motif: 'region' },
  { kind: 'global', kicker: 'GLOBAL EDITION', title: ['Global'], sub: 'Entertainment, sport and culture', motif: 'global' },
];

function fontFile(name) {
  for (const dir of ['assets/fonts/display', 'public/assets/fonts/display']) {
    const file = join(dir, name);
    if (existsSync(file)) return file;
  }
  throw Error('missing font ' + name + ' (run from the repository root)');
}
const BOLD = fontkit.openSync(fontFile('cabinet-grotesk-700-v1.woff2'));
const MEDIUM = fontkit.openSync(fontFile('cabinet-grotesk-500-v1.woff2'));

/** Width of a run of text in px at `size`, with `tracking` in em. */
function measure(font, text, size, tracking = 0) {
  const run = font.layout(text);
  const scale = size / font.unitsPerEm;
  const advance = run.positions.reduce((sum, p) => sum + p.xAdvance, 0) * scale;
  return advance + tracking * size * Math.max(0, run.glyphs.length - 1);
}

/** Text as one SVG path (baseline at y). */
function text(font, value, { x, y, size, fill, tracking = 0, anchor = 'start', opacity = 1 }) {
  const run = font.layout(value);
  const scale = size / font.unitsPerEm;
  const width = measure(font, value, size, tracking);
  let cursor = anchor === 'end' ? x - width : anchor === 'middle' ? x - width / 2 : x;
  const parts = [];
  run.glyphs.forEach((glyph, index) => {
    const pos = run.positions[index];
    const d = glyph.path.toSVG();
    if (d) parts.push(`<path transform="translate(${(cursor + pos.xOffset * scale).toFixed(2)} ${(y - pos.yOffset * scale).toFixed(2)}) scale(${scale.toFixed(5)} ${(-scale).toFixed(5)})" d="${d}"/>`);
    cursor += pos.xAdvance * scale + tracking * size;
  });
  return `<g fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}>${parts.join('')}</g>`;
}

const capHeight = (font, size) => (font.capHeight || 700) / font.unitsPerEm * size;

// ---------------------------------------------------------------- motifs
// Each draws inside the ink panel (x, y, w, h). Abstract and first-party:
// no maps, flags, logos, artwork or names.

function chartMotif(x, y, w, h) {
  const rows = [1, 0.78, 0.62, 0.5, 0.38];
  const pad = Math.min(w, h) * 0.13;
  const top = y + pad, bottom = y + h - pad;
  const rowH = (bottom - top) / rows.length;
  const barH = Math.min(rowH * 0.5, 54);
  const numSize = Math.min(rowH * 0.42, 48);
  const numW = measure(BOLD, '00', numSize, 0.02) + numSize * 0.7;
  const barX = x + pad + numW;
  const barMax = x + w - pad - barX;
  let out = '';
  rows.forEach((length, i) => {
    const cy = top + rowH * (i + 0.5);
    out += text(BOLD, String(i + 1).padStart(2, '0'), { x: x + pad, y: cy + capHeight(BOLD, numSize) / 2, size: numSize, fill: i === 0 ? '#ffffff' : '#ffffff', opacity: i === 0 ? 1 : 0.42, tracking: 0.02 });
    out += `<rect x="${barX}" y="${cy - barH / 2}" width="${barMax}" height="${barH}" rx="${barH / 2}" fill="#ffffff" fill-opacity=".07"/>`;
    out += `<rect x="${barX}" y="${cy - barH / 2}" width="${barMax * length}" height="${barH}" rx="${barH / 2}" fill="${i === 0 ? 'url(#bar)' : C.magenta}" fill-opacity="${i === 0 ? 1 : 0.85 - i * 0.14}"/>`;
  });
  // A small "moving up" chip on the leader.
  const chip = barH * 0.9, cy0 = top + rowH * 0.5;
  const cx = barX + barMax * rows[0] - chip / 2 - barH * 0.12;
  out += `<circle cx="${cx}" cy="${cy0}" r="${chip / 2 - 4}" fill="#ffffff"/>`;
  out += `<path d="M${cx - chip * 0.17} ${cy0 + chip * 0.08} L${cx} ${cy0 - chip * 0.12} L${cx + chip * 0.17} ${cy0 + chip * 0.08}" fill="none" stroke="${C.magenta}" stroke-width="${Math.max(4, chip * 0.09)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return out;
}

function briefMotif(x, y, w, h) {
  const s = Math.min(w, h);
  const cw = Math.min(w * 0.66, s * 0.92), ch = Math.min(h * 0.6, cw * 0.72);
  const cx = x + (w - cw) / 2 + s * 0.05, cy = y + (h - ch) / 2 + s * 0.05;
  const r = s * 0.05;
  const step = s * 0.075;
  let out = '';
  out += `<rect x="${cx - step * 2}" y="${cy - step * 2}" width="${cw}" height="${ch}" rx="${r}" fill="#ffffff" fill-opacity=".08"/>`;
  out += `<rect x="${cx - step}" y="${cy - step}" width="${cw}" height="${ch}" rx="${r}" fill="${C.magenta}" fill-opacity=".55"/>`;
  out += `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="${r}" fill="#ffffff"/>`;
  const p = cw * 0.1, lineH = ch * 0.075;
  // Tag, headline lines, body lines.
  out += `<rect x="${cx + p}" y="${cy + p}" width="${cw * 0.26}" height="${lineH}" rx="${lineH / 2}" fill="${C.magenta}"/>`;
  const headY = cy + p + lineH * 2.1;
  out += `<rect x="${cx + p}" y="${headY}" width="${cw - p * 2}" height="${lineH * 1.35}" rx="${lineH * 0.3}" fill="${C.ink}"/>`;
  out += `<rect x="${cx + p}" y="${headY + lineH * 2}" width="${(cw - p * 2) * 0.7}" height="${lineH * 1.35}" rx="${lineH * 0.3}" fill="${C.ink}"/>`;
  [0, 1, 2].forEach(i => {
    const ly = headY + lineH * (4.4 + i * 1.6);
    out += `<rect x="${cx + p}" y="${ly}" width="${(cw - p * 2) * [1, 0.92, 0.6][i]}" height="${lineH * 0.62}" rx="${lineH * 0.31}" fill="${C.ink}" fill-opacity=".14"/>`;
  });
  return out;
}

function rings(cx, cy, radius, count, opacity = 0.16) {
  let out = '';
  for (let i = 1; i <= count; i++) out += `<circle cx="${cx}" cy="${cy}" r="${(radius * i / count).toFixed(1)}" fill="none" stroke="#ffffff" stroke-opacity="${opacity}" stroke-width="2"/>`;
  return out;
}

function pin(cx, cy, size) {
  return `<circle cx="${cx}" cy="${cy}" r="${size * 2.4}" fill="${C.magenta}" fill-opacity=".18"/>`
    + `<circle cx="${cx}" cy="${cy}" r="${size * 1.4}" fill="${C.magenta}" fill-opacity=".35"/>`
    + `<circle cx="${cx}" cy="${cy}" r="${size}" fill="url(#dot)"/>`
    + `<circle cx="${cx}" cy="${cy}" r="${size * 0.36}" fill="#ffffff"/>`;
}

function kenyaMotif(x, y, w, h) {
  const s = Math.min(w, h);
  const cx = x + w / 2, cy = y + h / 2, R = s * 0.4;
  let out = rings(cx, cy, R, 4);
  out += `<path d="M${cx - R} ${cy}H${cx + R}M${cx} ${cy - R}V${cy + R}" stroke="#ffffff" stroke-opacity=".12" stroke-width="2"/>`;
  out += pin(cx, cy, s * 0.05);
  out += text(BOLD, 'KE', { x: x + w - s * 0.1, y: y + h - s * 0.1, size: s * 0.08, fill: '#ffffff', opacity: 0.5, anchor: 'end', tracking: 0.08 });
  return out;
}

function regionMotif(x, y, w, h) {
  const s = Math.min(w, h);
  const cx = x + w / 2, cy = y + h / 2;
  const pts = [[-0.22, -0.2], [0.18, -0.26], [0.27, 0.05], [0.02, 0.06], [-0.24, 0.18], [0.12, 0.27]].map(([dx, dy]) => [cx + dx * s, cy + dy * s]);
  const links = [[0, 1], [1, 2], [0, 3], [1, 3], [2, 3], [3, 4], [3, 5], [2, 5], [4, 5]];
  let out = rings(cx, cy, s * 0.42, 3, 0.1);
  out += links.map(([a, b]) => `<line x1="${pts[a][0]}" y1="${pts[a][1]}" x2="${pts[b][0]}" y2="${pts[b][1]}" stroke="#ffffff" stroke-opacity=".28" stroke-width="3"/>`).join('');
  pts.forEach(([px, py], i) => { out += i === 3 ? pin(px, py, s * 0.045) : `<circle cx="${px}" cy="${py}" r="${s * 0.022}" fill="#ffffff"/><circle cx="${px}" cy="${py}" r="${s * 0.042}" fill="none" stroke="${C.magentaSoft}" stroke-opacity=".7" stroke-width="3"/>`; });
  out += text(BOLD, 'EA', { x: x + w - s * 0.1, y: y + h - s * 0.1, size: s * 0.08, fill: '#ffffff', opacity: 0.5, anchor: 'end', tracking: 0.08 });
  return out;
}

function globalMotif(x, y, w, h) {
  const s = Math.min(w, h);
  const cx = x + w / 2, cy = y + h / 2, R = s * 0.36;
  let out = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${C.magenta}" fill-opacity=".14" stroke="#ffffff" stroke-opacity=".5" stroke-width="3"/>`;
  [0.35, 0.7].forEach(k => { out += `<ellipse cx="${cx}" cy="${cy}" rx="${R * k}" ry="${R}" fill="none" stroke="#ffffff" stroke-opacity=".28" stroke-width="2.5"/>`; });
  out += `<line x1="${cx}" y1="${cy - R}" x2="${cx}" y2="${cy + R}" stroke="#ffffff" stroke-opacity=".28" stroke-width="2.5"/>`;
  [-0.5, 0, 0.5].forEach(k => {
    const yy = cy + R * k, half = Math.sqrt(1 - k * k) * R;
    out += `<line x1="${cx - half}" y1="${yy}" x2="${cx + half}" y2="${yy}" stroke="#ffffff" stroke-opacity=".28" stroke-width="2.5"/>`;
  });
  // An orbit with one magenta point.
  out += `<ellipse cx="${cx}" cy="${cy}" rx="${R * 1.2}" ry="${R * 0.4}" transform="rotate(-18 ${cx} ${cy})" fill="none" stroke="${C.magentaSoft}" stroke-opacity=".8" stroke-width="3"/>`;
  const a = (-18 * Math.PI) / 180, ox = R * 1.2 * Math.cos(0.9), oy = R * 0.4 * Math.sin(0.9);
  out += pin(cx + ox * Math.cos(a) - oy * Math.sin(a), cy + ox * Math.sin(a) + oy * Math.cos(a), s * 0.035);
  return out;
}

const MOTIFS = { chart: chartMotif, brief: briefMotif, kenya: kenyaMotif, region: regionMotif, global: globalMotif };

// ---------------------------------------------------------------- layout

function cardSvg(card, { width: W, height: H }) {
  const wide = W / H > 1.5;
  const m = Math.round(Math.min(W, H) * 0.085);
  // Text column; the ink panel sits beside it (16:9) or below it (4:3, 1:1).
  const col = wide ? { x: m, y: m, w: W * 0.5 - m, h: H - 2 * m } : { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
  const radius = Math.min(W, H) * 0.045;

  // Wordmark: magenta tile + URBAN NEWS.
  const markSize = Math.round(Math.min(W, H) * 0.036);
  const tile = markSize * 1.18;
  let svg = `<rect x="${col.x}" y="${col.y}" width="${tile}" height="${tile}" rx="${tile * 0.24}" fill="${C.magenta}"/>`;
  svg += `<path d="M${col.x + tile * 0.28} ${col.y + tile * 0.7}V${col.y + tile * 0.48}M${col.x + tile * 0.5} ${col.y + tile * 0.7}V${col.y + tile * 0.3}M${col.x + tile * 0.72} ${col.y + tile * 0.7}V${col.y + tile * 0.4}" stroke="#ffffff" stroke-width="${tile * 0.11}" stroke-linecap="round"/>`;
  svg += text(BOLD, 'URBAN NEWS', { x: col.x + tile + markSize * 0.55, y: col.y + tile / 2 + capHeight(BOLD, markSize) / 2, size: markSize, fill: C.ink, tracking: 0.16 });

  // Title, fitted to the column width and (stacked) to the height left above
  // a panel at least 38% of the card tall.
  const kickerSize = Math.round(Math.min(W, H) * 0.026);
  const subSize = Math.round(Math.min(W, H) * 0.036);
  const capRatio = capHeight(BOLD, 1);
  // Block height = fixed part + titleSize * per-size part.
  const fixedH = kickerSize * 3.1 + subSize * 2.2;
  const gap = m * 0.6;
  const textTop = col.y + tile * (wide ? 1 : 1.9);
  // Stacked crops may set a two-line title on one line when that reads larger.
  const fit = title => {
    const perSize = capRatio + 0.96 * (title.length - 1);
    const widest = Math.max(...title.map(line => measure(BOLD, line, 100, -0.035)));
    let size = Math.min(wide ? H * 0.2 : H * 0.16, (col.w / widest) * 100 * 0.98);
    if (!wide) size = Math.min(size, (H - m - H * 0.38 - gap - textTop - fixedH) / perSize);
    return { title, perSize, size };
  };
  const options = wide || card.title.length === 1 ? [fit(card.title)] : [fit(card.title), fit([card.title.join(' ')])];
  const best = options.reduce((a, b) => (b.size > a.size ? b : a));
  const title = best.title, perSize = best.perSize, titleSize = best.size;
  const lineGap = titleSize * 0.96;
  const blockH = fixedH + titleSize * perSize;
  let yy;
  let panel;
  if (wide) {
    const bottom = col.y + col.h - subSize * 1.6;
    yy = textTop + (bottom - textTop - blockH) / 2 + kickerSize;
    panel = { x: W * 0.54, y: m * 0.75, w: W * 0.46 - m * 0.75, h: H - m * 1.5 };
  } else {
    yy = textTop + kickerSize;
    const top = textTop + blockH + gap;
    panel = { x: m, y: top, w: W - 2 * m, h: H - m - top };
  }

  // Kicker pill.
  const kW = measure(BOLD, card.kicker, kickerSize, 0.14) + kickerSize * 1.6;
  const kH = kickerSize * 2;
  svg += `<rect x="${col.x}" y="${yy - kH / 2 - capHeight(BOLD, kickerSize) / 2}" width="${kW}" height="${kH}" rx="${kH / 2}" fill="${C.magenta}" fill-opacity=".1"/>`;
  svg += text(BOLD, card.kicker, { x: col.x + kickerSize * 0.8, y: yy, size: kickerSize, fill: C.magenta, tracking: 0.14 });
  yy += kickerSize * 2.1 + capHeight(BOLD, titleSize);
  title.forEach((line, i) => {
    svg += text(BOLD, line, { x: col.x - titleSize * 0.04, y: yy + lineGap * i, size: titleSize, fill: C.ink, tracking: -0.035 });
  });
  yy += lineGap * (title.length - 1);
  // Magenta full stop after the last title line: the brand accent.
  const last = title[title.length - 1];
  const dotX = col.x - titleSize * 0.04 + measure(BOLD, last, titleSize, -0.035) + titleSize * 0.06;
  svg += `<circle cx="${dotX + titleSize * 0.07}" cy="${yy - titleSize * 0.07}" r="${titleSize * 0.075}" fill="${C.magenta}"/>`;
  yy += subSize * 1.9;
  svg += text(MEDIUM, card.sub, { x: col.x, y: yy, size: subSize, fill: C.ink2 });

  // Footer (wide only; stacked crops keep the panel as the base).
  if (wide) {
    const fs = Math.round(Math.min(W, H) * 0.024);
    const fy = col.y + col.h;
    svg += `<rect x="${col.x}" y="${fy - fs * 2.1}" width="${fs * 2.4}" height="3" fill="${C.magenta}"/>`;
    svg += text(MEDIUM, 'urbangangtour.co.ke/news', { x: col.x, y: fy, size: fs, fill: C.ink3, tracking: 0.02 });
  }

  // Ink panel with the motif.
  const motif = MOTIFS[card.motif](panel.x, panel.y, panel.w, panel.h);
  const panelSvg = `<g clip-path="url(#panel)"><rect x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}" fill="url(#ink)"/>`
    + `<circle cx="${panel.x + panel.w}" cy="${panel.y}" r="${Math.max(panel.w, panel.h) * 0.75}" fill="url(#glow)"/>`
    + `<rect x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}" fill="url(#grid)"/>${motif}</g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="ink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#16121a"/><stop offset="1" stop-color="${C.ink}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="${C.magenta}" stop-opacity=".55"/><stop offset=".55" stop-color="${C.magenta}" stop-opacity=".12"/><stop offset="1" stop-color="${C.magenta}" stop-opacity="0"/></radialGradient>
<radialGradient id="wash" cx="0" cy="1" r="1"><stop offset="0" stop-color="${C.magenta}" stop-opacity=".07"/><stop offset=".6" stop-color="${C.magenta}" stop-opacity="0"/></radialGradient>
<linearGradient id="bar" x1="0" x2="1"><stop offset="0" stop-color="${C.magenta}"/><stop offset="1" stop-color="${C.magentaSoft}"/></linearGradient>
<radialGradient id="dot"><stop offset="0" stop-color="${C.magentaSoft}"/><stop offset="1" stop-color="${C.magenta}"/></radialGradient>
<pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#ffffff" fill-opacity=".07"/></pattern>
<clipPath id="panel"><rect x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}" rx="${radius}"/></clipPath>
</defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/>
<rect width="${W}" height="${H}" fill="url(#wash)"/>
${svg}
${panelSvg}
</svg>`;
}

export function cardFile(kind, crop) {
  return `${kind}-v${VERSION}-${crop}.jpg`;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  // `--small` writes only the small on-page variants; a kind name limits to one card.
  const args = process.argv.slice(2);
  const smallOnly = args.includes('--small');
  const only = args.find(arg => !arg.startsWith('--'));
  for (const card of CARDS) {
    if (only && card.kind !== only) continue;
    for (const crop of smallOnly ? SMALL : [...CROPS, ...SMALL]) {
      const svg = cardSvg(card, crop.art ?? crop);
      const file = join(OUT, cardFile(card.kind, crop.name));
      const jpeg = await sharp(Buffer.from(svg), { density: 72 })
        .resize(crop.width, crop.height)
        .flatten({ background: C.bg })
        .jpeg({ quality: QUALITY, mozjpeg: true, chromaSubsampling: '4:4:4', progressive: true })
        .toBuffer();
      writeFileSync(file, jpeg);
      if (process.env.CARD_SVG) writeFileSync(file.replace(/\.jpg$/, '.svg'), svg);
      const kb = statSync(file).size / 1024;
      console.log(`${file}  ${crop.width}x${crop.height}  ${kb.toFixed(1)} KB${kb > 150 ? '  (over 150 KB)' : ''}`);
    }
  }
}

main().catch(error => { console.error(error); process.exit(1); });
