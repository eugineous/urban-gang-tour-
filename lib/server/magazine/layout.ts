// The magazine's print layout (A4 portrait PDF) and its Instagram carousel
// (1080x1350 slides), as self-contained HTML in the UGT design system:
// magenta #c60073, ink #0a0a0a, Cabinet Grotesk display, Inter body.
// Rendering happens in GitHub Actions (scripts/magazine/render.mjs, headless
// Chromium): a multi-page, image-heavy issue with web fonts is far beyond a
// Worker's CPU budget, and jsPDF (the Worker PDF tool) cannot embed woff2.
// Every string is HTML-escaped; every image is re-checked to be a first-party
// path we hold rights to, and printed with its credit.
import {MAGAZINE_SITE,SLIDE_HEIGHT,SLIDE_MAX,SLIDE_MIN,SLIDE_WIDTH,EDITION_LABEL,formatKes,type MagazineEvent,type MagazineImage,type MagazineIssue,type MagazineStory} from '@/lib/shared/magazine';

const esc=(value:unknown)=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const SAFE=/^\/[A-Za-z0-9][A-Za-z0-9/_.,-]{0,300}$/;
const imageUrl=(image:MagazineImage|null|undefined)=>image&&SAFE.test(image.src)&&!image.src.includes('..')?MAGAZINE_SITE+image.src:null;
const img=(image:MagazineImage|null|undefined,cls='')=>{const url=imageUrl(image);return url?`<img class="${cls}" src="${esc(url)}" alt="${esc(image!.alt)}">`:''};
const credit=(image:MagazineImage|null|undefined)=>imageUrl(image)?`<span class="credit">${esc(image!.credit)}</span>`:'';
const storyUrl=(slug:string)=>'urbangangtour.co.ke/news/'+slug;

const FONTS=`@font-face{font-family:'Cabinet Grotesk';src:url('${MAGAZINE_SITE}/assets/fonts/display/cabinet-grotesk-700-v1.woff2') format('woff2');font-weight:700}
@font-face{font-family:'Cabinet Grotesk';src:url('${MAGAZINE_SITE}/assets/fonts/display/cabinet-grotesk-500-v1.woff2') format('woff2');font-weight:500}
@font-face{font-family:'Inter';src:url('${MAGAZINE_SITE}/fonts/inter.woff2') format('woff2');font-weight:100 900}`;
const BASE=`:root{--m:#c60073;--ink:#0a0a0a;--paper:#f7f5f2;--muted:#5c5c5c;--line:rgba(10,10,10,.12);--d:'Cabinet Grotesk',Arial,sans-serif;--b:'Inter',Arial,sans-serif}
*{box-sizing:border-box;margin:0;padding:0}html,body{background:#fff;color:var(--ink);font-family:var(--b);-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1,h2,h3,.d{font-family:var(--d);font-weight:700;letter-spacing:-.02em;line-height:1.02}
img{display:block;object-fit:cover}.credit{font-size:7.5pt;color:var(--muted);letter-spacing:.01em}
.kicker{font-family:var(--b);font-size:8pt;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--m)}`;

function feature(story:MagazineStory):string{
 return `<article class="card">${img(story.image,'card-img')}<div class="card-body"><p class="kicker">${esc(story.category)}</p><h3>${esc(story.headline)}</h3>${story.dek?`<p class="dek">${esc(story.dek)}</p>`:''}<p class="url">${esc(storyUrl(story.slug))}</p>${credit(story.image)}</div></article>`;
}
function eventRow(event:MagazineEvent):string{
 return `<li class="event">${img(event.image,'event-img')}<div><p class="kicker">${esc(event.dateLabel||event.date||'Date to be announced')}</p><h3>${esc(event.name)}</h3><p class="dek">${esc([event.venue,event.city].filter(Boolean).join(', '))}</p>${credit(event.image)}</div></li>`;
}

type Page={title:string;html:string};
function innerPages(issue:MagazineIssue):Page[]{
 const s=issue.sections,pages:Page[]=[];
 pages.push({title:'From the editors',html:`<section class="page letter"><p class="kicker">From the editors</p><h2>${esc(s.letter.title)}</h2><div class="letter-body">${s.letter.paragraphs.map((p,i)=>`<p${i===0?' class="first"':''}>${esc(p)}</p>`).join('')}</div><p class="sign d">${esc(s.letter.byline)}</p><p class="role">Editors, Urban News</p>`});
 if(s.coverStory){const c=s.coverStory;pages.push({title:'Cover story',html:`<section class="page cover-story">${img(c.image,'hero')}<div class="cs-head"><p class="kicker">Cover story · ${esc(EDITION_LABEL[c.edition])} edition</p><h2>${esc(c.headline)}</h2>${c.dek?`<p class="standfirst">${esc(c.dek)}</p>`:''}<p class="by">By ${esc(c.author)}</p></div><div class="cols">${c.body.slice(0,7).map(p=>`<p>${esc(p)}</p>`).join('')}</div><p class="more">Read the full story at ${esc(storyUrl(c.slug))}</p>${credit(c.image)}`})}
 for(const edition of s.features.editions){
  if(!edition.stories.length)continue;
  pages.push({title:edition.label+' edition',html:`<section class="page features"><p class="kicker">Most read · ${esc(edition.label)} edition</p><h2>${esc(edition.label)}</h2><p class="intro">${esc(s.features.intro)}</p><div class="grid">${edition.stories.map(feature).join('')}</div>`});
 }
 if(s.charts.rows.length||s.charts.stories.length){
  pages.push({title:'The charts',html:`<section class="page charts"><p class="kicker">The charts</p><h2>On repeat</h2><p class="intro">${esc(s.charts.intro)}</p>${s.charts.rows.length?`<ol class="chart">${s.charts.rows.map((row,i)=>`<li><span class="pos d">${i+1}</span><div><h3>${esc(row.track)}</h3><p>${esc(row.artist)}</p></div><span class="meta">Peak #${row.peak} · ${row.daysOn} day${row.daysOn===1?'':'s'} · ${esc(row.market)}</span></li>`).join('')}</ol><p class="credit">Chart positions: Apple Music public charts, tracked by Urban News.</p>`:''}${s.charts.stories.length?`<div class="grid small">${s.charts.stories.map(feature).join('')}</div>`:''}`});
 }
 if(s.events.recap.length||s.events.upcoming.length){
  pages.push({title:'Events',html:`<section class="page events"><p class="kicker">Urban Gang Tour</p><h2>Out and about</h2><p class="intro">${esc(s.events.intro)}</p><div class="ev-cols">${s.events.recap.length?`<div><h3 class="sub">This month</h3><ul>${s.events.recap.map(eventRow).join('')}</ul></div>`:''}${s.events.upcoming.length?`<div><h3 class="sub">Coming up</h3><ul>${s.events.upcoming.map(eventRow).join('')}</ul><p class="more">Tickets at urbangangtour.co.ke/events</p></div>`:''}</div>`});
 }
 return pages;
}

const PRINT_CSS=`${FONTS}${BASE}
@page{size:A4;margin:0}
.page{position:relative;width:210mm;height:297mm;padding:18mm 16mm 22mm;overflow:hidden;page-break-after:always;break-after:page;background:#fff}
.page:last-child{page-break-after:auto}
.page h2{font-size:34pt;margin:4mm 0 5mm}
.folio{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;font-size:7.5pt;color:var(--muted);border-top:1px solid var(--line);padding-top:3mm}
.folio b{color:var(--m)}
.cover{padding:0;background:var(--ink);color:#fff}
.cover .bg{position:absolute;inset:0;width:100%;height:100%}
.cover .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,10,10,.55) 0%,rgba(10,10,10,0) 28%,rgba(10,10,10,.15) 52%,rgba(10,10,10,.92) 100%)}
.cover .bar{position:absolute;left:0;right:0;top:0;height:5mm;background:var(--m)}
.mast{position:absolute;left:14mm;right:14mm;top:12mm}
.mast .name{font-family:var(--d);font-weight:700;font-size:78pt;line-height:.86;letter-spacing:-.045em;text-transform:uppercase}
.mast .name span{color:var(--m)}
.mast .meta{display:flex;justify-content:space-between;margin-top:3mm;font-size:9pt;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.lines{position:absolute;left:14mm;top:118mm;width:78mm;list-style:none}
.lines li{font-family:var(--d);font-weight:700;font-size:15pt;line-height:1.08;margin-bottom:5mm;padding-left:4mm;border-left:2.2mm solid var(--m)}
.cover-head{position:absolute;left:14mm;right:14mm;bottom:20mm}
.cover-head h1{font-size:40pt;line-height:.98;max-width:170mm}
.cover-head p{font-size:11pt;margin-top:4mm;max-width:150mm;color:rgba(255,255,255,.86)}
.cover .foot{position:absolute;left:14mm;right:14mm;bottom:8mm;display:flex;justify-content:space-between;font-size:7.5pt;color:rgba(255,255,255,.75)}
.cover .foot .credit{color:rgba(255,255,255,.75)}
.contents{display:grid;grid-template-columns:62mm 1fr;padding:0}
.contents .side{background:var(--m);color:#fff;padding:18mm 10mm}
.contents .side h2{font-size:46pt;color:#fff}
.contents .side p{font-size:10pt;line-height:1.5}
.contents ol{list-style:none;padding:22mm 14mm}
.contents li{display:grid;grid-template-columns:14mm 1fr;gap:4mm;padding:5mm 0;border-bottom:1px solid var(--line)}
.contents li .n{font-family:var(--d);font-weight:700;font-size:22pt;color:var(--m)}
.contents li h3{font-size:15pt}.contents li p{font-size:9pt;color:var(--muted);margin-top:1.5mm}
.letter .letter-body{columns:2;column-gap:8mm;font-size:10.5pt;line-height:1.6}
.letter .letter-body p{margin-bottom:4mm;break-inside:avoid-column}
.letter .first::first-letter{font-family:var(--d);font-weight:700;font-size:44pt;float:left;line-height:.8;margin:1.5mm 2.5mm 0 0;color:var(--m)}
.letter .sign{font-size:20pt;margin-top:8mm;color:var(--m)}.letter .role{font-size:9pt;color:var(--muted)}
.cover-story{padding-top:0}
.cover-story .hero{width:calc(100% + 32mm);margin:0 -16mm;height:110mm}
.cs-head{margin-top:7mm}.cs-head h2{font-size:30pt;margin:3mm 0}
.standfirst{font-size:12pt;line-height:1.45;color:#333}.by{font-size:9pt;font-weight:700;margin-top:3mm}
.cols{columns:2;column-gap:8mm;font-size:9.6pt;line-height:1.55;margin-top:6mm}.cols p{margin-bottom:3mm}
.more{font-size:9pt;font-weight:700;color:var(--m);margin:4mm 0 2mm}
.intro{font-size:11pt;line-height:1.5;color:#333;max-width:150mm;margin-bottom:7mm}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
.card{border:1px solid var(--line);border-radius:5mm;padding:2mm;break-inside:avoid;background:#fff}
.card-img{width:100%;aspect-ratio:4/3;border-radius:3.5mm;background:#e5e5e5}
.card-body{padding:3mm 2mm 2mm}.card h3{font-size:13pt;margin:1.5mm 0 2mm}
.card .dek{font-size:8.6pt;line-height:1.45;color:#333;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.card .url{font-size:7.5pt;color:var(--m);margin:2mm 0 1mm;font-weight:700}
.grid.small .card-img{aspect-ratio:16/9}
.chart{list-style:none;margin-bottom:4mm}
.chart li{display:grid;grid-template-columns:14mm 1fr auto;align-items:center;gap:4mm;padding:3mm 0;border-bottom:1px solid var(--line)}
.chart .pos{font-size:22pt;color:var(--m)}.chart h3{font-size:12.5pt}.chart p{font-size:9pt;color:var(--muted)}.chart .meta{font-size:8pt;color:var(--muted)}
.ev-cols{display:grid;grid-template-columns:1fr 1fr;gap:8mm}.sub{font-size:15pt;margin-bottom:3mm}
.events ul{list-style:none}.event{display:grid;grid-template-columns:24mm 1fr;gap:3mm;padding:3mm 0;border-bottom:1px solid var(--line)}
.event-img{width:24mm;height:30mm;border-radius:2.5mm;background:#e5e5e5}.event h3{font-size:11.5pt;margin:1mm 0}.event .dek{font-size:8.5pt;color:var(--muted)}
.back{background:var(--ink);color:#fff}
.back .kicker{color:#ff5fb8}.back h2{color:#fff;font-size:40pt}
.promos{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin-top:8mm}
.promo{border:1px solid rgba(255,255,255,.18);border-radius:5mm;padding:7mm;min-height:52mm}
.promo h3{font-size:16pt;margin-bottom:3mm}.promo p{font-size:9.5pt;line-height:1.5;color:rgba(255,255,255,.82)}.promo .go{color:#ff5fb8;font-weight:700;margin-top:4mm;font-size:9pt}
.back .sig{position:absolute;left:16mm;right:16mm;bottom:16mm;display:flex;justify-content:space-between;align-items:flex-end}
.back .sig .name{font-family:var(--d);font-weight:700;font-size:40pt;text-transform:uppercase;letter-spacing:-.04em;line-height:.9}.back .sig .name span{color:var(--m)}
.back .sig p{font-size:9pt;color:rgba(255,255,255,.75);text-align:right}`;

function nextMonth(issueId:string){const y=Number(issueId.slice(0,4)),m=Number(issueId.slice(5,7));return new Date(Date.UTC(m===12?y+1:y,m===12?0:m,1)).toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}

/** The full print document. Page order: cover, contents, inner pages, back page. */
export function magazineHtml(issue:MagazineIssue):string{
 const inner=innerPages(issue),month=issue.monthLabel;
 const cover=`<section class="page cover">${imageUrl(issue.cover.image)?img(issue.cover.image,'bg'):''}<div class="shade"></div><div class="bar"></div>
  <div class="mast"><p class="name">Urban<br><span>News</span></p><div class="meta"><span>${esc(month)}</span><span>${esc(formatKes(issue.priceKes))}</span></div></div>
  <ul class="lines">${issue.cover.coverLines.slice(0,4).map(line=>`<li>${esc(line)}</li>`).join('')}</ul>
  <div class="cover-head"><p class="kicker" style="color:#ff5fb8">Cover story</p><h1>${esc(issue.cover.headline)}</h1><p>${esc(issue.cover.standfirst)}</p></div>
  <div class="foot"><span>urbangangtour.co.ke/magazine</span>${credit(issue.cover.image)}</div></section>`;
 const contents=`<section class="page contents"><div class="side"><p class="kicker" style="color:#fff">Inside</p><h2>${esc(month.split(' ')[0])}</h2><p>${esc(issue.cover.standfirst)}</p></div>
  <ol>${inner.map((page,i)=>`<li><span class="n">${String(i+3).padStart(2,'0')}</span><div><h3>${esc(page.title)}</h3></div></li>`).join('')}<li><span class="n">${String(inner.length+3).padStart(2,'0')}</span><div><h3>Back page</h3><p>Advertising, tickets and more from Urban Gang Tour</p></div></li></ol></section>`;
 const folio=(n:number)=>`<div class="folio"><span><b>Urban News Magazine</b> · ${esc(month)}</span><span>${n}</span></div></section>`;
 const back=`<section class="page back"><p class="kicker">From Urban Gang Tour</p><h2>More from us</h2><div class="promos">${issue.sections.promos.slice(0,4).map(p=>`<div class="promo"><h3>${esc(p.title)}</h3><p>${esc(p.body)}</p><p class="go">urbangangtour.co.ke${esc(p.href)}</p></div>`).join('')}</div>
  <div class="sig"><p class="name">Urban<br><span>News</span></p><p>Next issue: 1 ${esc(nextMonth(issue.id))}<br>Edited by ${esc(issue.sections.letter.byline)}<br>© Urban Gang Tour. All rights reserved.</p></div></section>`;
 const body=[cover,contents,...inner.map((page,i)=>page.html+folio(i+3)),back].join('\n');
 return `<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><title>${esc(issue.title)}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`;
}

const SLIDE_CSS=`${FONTS}${BASE}
html,body{width:${SLIDE_WIDTH}px;height:${SLIDE_HEIGHT}px;overflow:hidden}
.s{position:relative;width:${SLIDE_WIDTH}px;height:${SLIDE_HEIGHT}px;overflow:hidden;background:#fff;padding:80px}
.s .kicker{font-size:22px}
.s h1{font-size:96px;line-height:.95}.s h2{font-size:74px;line-height:.98;margin:22px 0}
.s p.lede{font-size:34px;line-height:1.35;color:#333}
.tag{position:absolute;left:80px;bottom:56px;font-size:22px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--m)}
.num{position:absolute;right:80px;bottom:56px;font-size:22px;color:var(--muted)}
.s .credit{position:absolute;right:80px;top:28px;font-size:17px}
.dark{background:var(--ink);color:#fff}.dark p.lede{color:rgba(255,255,255,.85)}.dark .num{color:rgba(255,255,255,.6)}
.pink{background:var(--m);color:#fff}.pink .kicker,.pink .tag{color:#fff}.pink p.lede{color:#fff}.pink .num{color:rgba(255,255,255,.8)}
.full{padding:0}.full .bg{position:absolute;inset:0;width:100%;height:100%}
.full .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,10,10,.5) 0%,rgba(10,10,10,0) 30%,rgba(10,10,10,.2) 50%,rgba(10,10,10,.94) 100%)}
.full .in{position:absolute;left:80px;right:80px;bottom:120px;color:#fff}
.full .credit{color:rgba(255,255,255,.75)}
.mast{position:absolute;left:72px;top:64px;font-family:var(--d);font-weight:700;font-size:150px;line-height:.84;letter-spacing:-.05em;text-transform:uppercase;color:#fff}.mast span{color:var(--m)}
.issue{position:absolute;right:80px;top:84px;font-size:26px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#fff;text-align:right}
.photo{width:100%;height:640px;border-radius:36px;margin-bottom:44px;background:#e5e5e5}
.list{list-style:none;margin-top:30px}.list li{display:grid;grid-template-columns:90px 1fr;gap:20px;padding:22px 0;border-bottom:2px solid var(--line);font-family:var(--d);font-weight:700;font-size:40px;line-height:1.05}
.list li span{color:var(--m)}.pink .list li span,.dark .list li span{color:#ff5fb8}.dark .list li{border-color:rgba(255,255,255,.16)}
.quote{font-family:var(--d);font-weight:700;font-size:64px;line-height:1.08;margin-top:40px}
.quote::before{content:'“';display:block;font-size:180px;line-height:.6;color:var(--m)}
.cta h2{font-size:104px}.cta .price{display:inline-block;margin-top:40px;background:#fff;color:var(--m);border-radius:999px;padding:22px 44px;font-family:var(--d);font-weight:700;font-size:52px}
.cta .url{font-size:42px;font-weight:700;margin-top:36px}`;

const slideDoc=(issue:MagazineIssue,body:string)=>`<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><title>${esc(issue.title)}</title><style>${SLIDE_CSS}</style></head><body>${body}</body></html>`;
function firstSentence(paragraphs:string[]):string{const text=paragraphs[0]||'';const match=/^(.{30,220}?[.!?])(\s|$)/.exec(text);return match?match[1]:text.slice(0,200)}

/** 6 to 10 carousel slides: cover, inside, letter, highlights, charts, events, then the buy slide. */
export function slideHtml(issue:MagazineIssue):{n:number;html:string}[]{
 const s=issue.sections,month=issue.monthLabel,bodies:string[]=[];
 const highlights=[...s.features.editions.flatMap(e=>e.stories)].sort((a,b)=>b.reads-a.reads).filter(st=>st.slug!==s.coverStory?.slug);
 bodies.push(`<div class="s full dark">${imageUrl(issue.cover.image)?img(issue.cover.image,'bg'):''}<div class="shade"></div><p class="mast">Urban<br><span>News</span></p><p class="issue">${esc(month)}<br>Magazine</p>${credit(issue.cover.image)}<div class="in"><p class="kicker" style="color:#ff5fb8">Cover story</p><h1 style="margin-top:18px">${esc(issue.cover.headline)}</h1></div>`);
 bodies.push(`<div class="s pink"><p class="kicker">Inside the ${esc(month)} issue</p><h2>What is in it</h2><ul class="list">${[s.coverStory?.headline,...issue.cover.coverLines].filter(Boolean).slice(0,5).map((line,i)=>`<li><span>${String(i+1).padStart(2,'0')}</span>${esc(line)}</li>`).join('')}</ul>`);
 bodies.push(`<div class="s dark"><p class="kicker">From the editors</p><p class="quote">${esc(firstSentence(s.letter.paragraphs))}</p><p class="lede" style="margin-top:40px">${esc(s.letter.byline)}</p>`);
 const extras=(s.charts.rows.length?1:0)+(s.events.recap.length||s.events.upcoming.length?1:0);
 const storySlots=Math.max(0,SLIDE_MAX-4-extras);
 for(const story of highlights.slice(0,Math.min(4,storySlots)))bodies.push(`<div class="s">${img(story.image,'photo')}${credit(story.image)}<p class="kicker">${esc(EDITION_LABEL[story.edition])} edition · ${esc(story.category)}</p><h2>${esc(story.headline)}</h2>`);
 if(s.charts.rows.length)bodies.push(`<div class="s dark"><p class="kicker">The charts</p><h2>On repeat in ${esc(month.split(' ')[0])}</h2><ul class="list">${s.charts.rows.slice(0,5).map((row,i)=>`<li><span>${i+1}</span>${esc(row.track)} · ${esc(row.artist)}</li>`).join('')}</ul>`);
 const events=s.events.upcoming.length?s.events.upcoming:s.events.recap;
 if(events.length)bodies.push(`<div class="s"><p class="kicker">${s.events.upcoming.length?'Coming up':'This month'}</p><h2>Urban Gang Tour</h2><ul class="list">${events.slice(0,4).map(e=>`<li><span>${esc((e.dateLabel||e.date||'').slice(0,6))}</span>${esc(e.name)}</li>`).join('')}</ul>`);
 for(const promo of s.promos){if(bodies.length>=SLIDE_MIN-1)break;bodies.push(`<div class="s"><p class="kicker">Urban Gang Tour</p><h2>${esc(promo.title)}</h2><p class="lede">${esc(promo.body)}</p>`)}
 bodies.push(`<div class="s pink cta"><p class="kicker">Out now</p><h2>Get the full ${esc(month)} issue</h2><p class="lede">Every page, every story, every chart. A premium PDF to keep.</p><span class="price">${esc(formatKes(issue.priceKes))}</span><p class="url">Buy the full issue at urbangangtour.co.ke/magazine</p>`);
 const total=Math.min(bodies.length,SLIDE_MAX);
 const kept=bodies.length>SLIDE_MAX?[...bodies.slice(0,SLIDE_MAX-1),bodies[bodies.length-1]]:bodies;
 return kept.map((body,i)=>({n:i+1,html:slideDoc(issue,`${body}<p class="tag">Urban News Magazine</p><p class="num">${i+1}/${total}</p></div>`)}));
}
