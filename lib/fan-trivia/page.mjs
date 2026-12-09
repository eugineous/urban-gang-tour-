const publicPath = '/trivia';
const title = 'Fan Trivia | Urban Gang Tour';
const description = 'Play three daily questions about music, live events, Urban Gang Tour and Kenyan culture. Earn 10 points per correct answer.';
const links = [['Home','/'],['News','/news'],['Events','/events'],['Shop','/shop'],['Trivia',publicPath]];
const logo = '<img src="/assets/light-v1/ugt-logo.png.480.webp" alt="Urban Gang Tour" width="64" height="48">';

function layout(body,{staff=false,denied=false}={}) {
  const canonical = staff ? '/admin/trivia' : publicPath;
  const heading = staff?'Trivia schedule | Urban Gang Tour':title;
  return new Response(`<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#c60073"><title>${heading}</title><meta name="description" content="${description}"><meta property="og:title" content="${heading}"><meta property="og:description" content="${description}"><meta property="og:url" content="https://urbangangtour.co.ke${canonical}"><link rel="canonical" href="https://urbangangtour.co.ke${canonical}"><link rel="manifest" href="/manifest.json"><link rel="apple-touch-icon" href="/icon-192.png"><link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="/_ugt/trivia/fan-trivia.css?v=1"><script defer src="/_ugt/trivia/fan-trivia.js?v=1"></script>${staff?'<meta name="robots" content="noindex">':''}</head><body class="trivia-page">
    <a href="#main-content" class="trivia-skip">Skip to content</a>
    <header class="site-header trivia-header"><div class="header-content"><a href="/" aria-label="Urban Gang Tour home">${logo}</a><nav aria-label="Main navigation">${links.map(([label,href])=>`<a href="${href}"${!staff&&href===publicPath?' aria-current="page"':''}>${label}</a>`).join('')}</nav></div></header>
    <main class="trivia-wrap" id="main-content">${body}</main>
    <footer class="trivia-footer"><a href="/">Urban Gang Tour</a><a href="/contact-us">Contact</a><a href="/privacy-policy">Privacy</a>${staff?'<a href="/admin">Control Room</a>':''}</footer>
  </body></html>`,{status:denied?401:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",...(staff?{'X-Robots-Tag':'noindex'}:{})}});
}

export function triviaPage() {
  return layout(`<section class="trivia-hero"><div><p class="trivia-kicker">Urban Gang Tour</p><h1>Fan Trivia</h1><p>Play three questions on music, live events and Kenyan culture. Get 10 points for every right answer.</p></div><div class="trivia-score"><span>Your points</span><strong id="trivia-total">—</strong></div></section>
    <section class="trivia-play" aria-labelledby="trivia-round-heading"><div class="trivia-round-heading"><div><p class="trivia-kicker">New round at midnight, Nairobi time</p><h2 id="trivia-round-heading">The daily fan quiz</h2></div><span id="trivia-progress" aria-live="polite"></span></div>
      <p id="trivia-status" role="status">Loading today’s questions…</p><button type="button" id="trivia-retry" class="trivia-secondary" hidden>Try again</button>
      <form id="trivia-play" hidden><div id="trivia-questions"></div><button class="trivia-primary" type="submit" disabled>Submit answers</button></form>
      <section id="trivia-review" hidden aria-label="Answer review"></section><p class="trivia-meta" id="trivia-mode">Play free. One scored attempt per day.</p>
      <noscript><p>Turn on JavaScript to load and submit the daily questions.</p></noscript>
    </section>
    <dialog class="trivia-dialog" id="trivia-result" aria-labelledby="trivia-result-title"><h2 id="trivia-result-title">Your result</h2><p id="trivia-result-copy"></p><form method="dialog"><button class="trivia-primary" autofocus>Review answers</button></form></dialog>`);
}

export function triviaAdminPage(allowed) {
  if (!allowed) return layout('<section class="trivia-play"><h1>Trivia schedule</h1><p>Sign in to the Control Room as an owner to manage questions.</p><a class="trivia-primary" href="/admin">Open Control Room</a></section>',{staff:true,denied:true});
  return layout(`<section class="trivia-play"><p class="trivia-kicker">Control Room</p><h1>Trivia schedule</h1><p>Schedule three questions for a future date. Active rounds are locked so everyone is scored against the same answers.</p>
    <form id="trivia-admin"><label>Round date in Nairobi<input name="day" type="date" required></label><button type="button" class="trivia-secondary" id="trivia-admin-load">Load date</button><p id="trivia-admin-status" role="status"></p>
    <label>Round title<input name="title" maxlength="64" required value="The daily fan quiz"></label>
    ${[1,2,3].map((n)=>`<fieldset><legend>Question ${n}</legend><label>Question<input name="prompt${n}" maxlength="150" required></label>${[1,2,3].map(option=>`<label>Option ${option}<input name="option${n}-${option}" maxlength="76" required></label>`).join('')}<label>Correct option<select name="correct${n}"><option value="0">Option 1</option><option value="1">Option 2</option><option value="2">Option 3</option></select></label><label>Explanation<textarea name="explanation${n}" maxlength="240" required></textarea></label></fieldset>`).join('')}
    <div class="trivia-actions"><button type="submit" class="trivia-primary">Save scheduled round</button><button type="button" id="trivia-admin-delete" class="trivia-secondary">Remove scheduled round</button></div></form>
    <dialog class="trivia-dialog" id="trivia-confirm-delete" aria-labelledby="trivia-delete-heading"><h2 id="trivia-delete-heading">Remove this round?</h2><p>The regular daily quiz will run on this date.</p><form method="dialog" class="trivia-actions"><button class="trivia-secondary" value="cancel" autofocus>Keep round</button><button class="trivia-primary" value="remove">Remove round</button></form></dialog></section>`,{staff:true});
}
