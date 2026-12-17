/* Mobile chrome for the live public shell while its older compiled layouts are in use. */
(() => {
  const root = document.documentElement;
  const handset = matchMedia('(max-width: 767px), (max-device-width: 600px) and (pointer: coarse), (max-width: 1023px) and (max-height: 500px) and (pointer: coarse)');
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (standalone && location.pathname === '/app' && !location.search && !location.hash) {
    location.replace('/');
    return;
  }

  const glyphs = {
    menu:'M4 6h16M4 12h16M4 18h16', close:'m6 6 12 12M18 6 6 18',
    search:'M20 20l-4.2-4.2M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
    cart:'M3 4h2l2.3 11h11l2-8H6m3 12h.01m8 0h.01',
    news:'M4 4h16v16H4zm4 4h8m-8 4h5m-5 4h8',
    events:'M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1zm3-2v4m8-4v4M4 10h16',
    home:'m3 11 9-8 9 8M5 10v11h5v-6h4v6h5V10',
    shop:'M4 10v10h16V10M3 10l2-6h14l2 6M3 10c0 3 5 3 6 0 1 3 5 3 6 0 1 3 6 3 6 0M10 20v-4h4v4',
    tickets:'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zm12 0v2m0 2v2m0 2v2',
  };
  const icons = name => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;
  const pending = /^\/(?:checkout|pay|admin|organizer|receipt|tickets|t|verify|reels)(?:\/|$)/;
  const tabs = [
    ['News','/news','news',/^\/(?:news|for-you|news-preferences)(?:\/|$)/],
    ['Events','/events','events',/^\/(?:events|ticketing|tour-stops)(?:\/|$)/],
    ['Home','/','home',/^\/$/],
    ['Shop','/shop','shop',/^\/(?:shop|cart|orders\/track)(?:\/|$)/],
    ['Tickets','/my-tickets','tickets',/^\/(?:my-tickets|account)(?:\/|$)/],
  ];
  const menuLinks = [['Experiences','/experiences'],['Impact','/impact'],['Media','/media'],['Partnerships','/partnerships'],['Our work','/our-work'],['About','/about'],['Membership','/membership'],['Play TV trivia','/play'],['Book Us','/apply'],['Contact','/contact-us']];
  const helpLinks = [['Track an order','/orders/track'],['Account','/account'],['Help centre','/faq']];
  const renderLinks = entries => entries.map(([label,href]) => `<a href="${href}">${label}</a>`).join('');
  const container = document.createElement('div');
  container.id = 'ugt-phone-navigation';
  container.hidden = true;
  container.innerHTML = `
    <div class="ugt-phone-bar">
      <button type="button" class="ugt-phone-menu" aria-label="Open menu" aria-controls="ugt-phone-menu" aria-expanded="false">${icons('menu')}</button>
      <a class="ugt-phone-brand" href="/" aria-label="Urban Gang Tour home"><img width="64" height="44" src="/assets/light-v1/ugt-logo.png.480.webp" alt=""></a>
      <div class="ugt-phone-actions">
        <a class="ugt-stage-tickets" href="/events">Get Tickets</a>
        <a href="/search" aria-label="Search">${icons('search')}</a>
        <a href="/cart" aria-label="Cart" class="ugt-phone-cart">${icons('cart')}<span hidden aria-hidden="true"></span></a>
      </div>
    </div>
    <nav class="ugt-phone-tabs" aria-label="Main navigation">
      ${tabs.map(([label,href,icon]) => `<a href="${href}"${href==='/'?' data-home':''}><span>${icons(icon)}</span>${label}</a>`).join('')}
    </nav>
    <dialog class="ugt-phone-drawer" id="ugt-phone-menu" aria-labelledby="ugt-phone-menu-title">
      <div class="ugt-phone-drawer-heading"><h2 id="ugt-phone-menu-title">Menu</h2><button type="button" aria-label="Close menu" autofocus>${icons('close')}</button></div>
      <nav class="ugt-studio-menu" aria-label="Main sections">
        ${renderLinks([['News','/news'],['Events','/events'],['Shop','/shop'],['Gallery','/gallery'],['Book Us','/apply']])}
        <details><summary>Explore</summary>${renderLinks([['Search','/search'],['My tickets','/my-tickets'],['Cart','/cart'],...menuLinks.filter(([,href])=>href!=='/apply'),...helpLinks])}</details>
      </nav>
      <nav aria-label="Site pages">${renderLinks(menuLinks)}<details><summary>Help</summary>${renderLinks(helpLinks)}</details></nav>
    </dialog>`;
  const trigger = container.querySelector('.ugt-phone-menu');
  const dialog = container.querySelector('dialog');
  const dock = container.querySelector('.ugt-phone-tabs');
  const cart = container.querySelector('.ugt-phone-cart');
  const count = cart.querySelector('span');
  const links = Array.from(dock.querySelectorAll('a'));
  // Only opt public browsing routes into the shared tour layout. Payment,
  // checkout, ticket validation, staff and account screens keep their own controls.
  const sections = new Set('events news shop gallery about book apply contact-us experiences impact partnerships media our-work podcasts webinars search tour-stops membership my-tickets faq advertise watch hosts profile'.split(' '));
  const action = container.querySelector('.ugt-stage-tickets');
  const destinations = {
    '/book':['Start enquiry','#booking-enquiry'],
    '/apply':['Start enquiry','#booking-enquiry'],
    '/shop':['Shop all','#merchandise-catalogue'],
    '/events':['My tickets','/my-tickets'],
    '/news':['Latest news','#latest'],
    '/gallery':['Watch films','#gallery-latest-films']
  };
  function setSection(path,header){
    const section=path.split('/')[1];
    const transaction=/^\/(membership|my-tickets)\/.+|\/(checkout|pay|payment|receipt|success|verify|validate|confirmation)(\/|$)/.test(path);
    const styled=Boolean(header)&&sections.has(section)&&!transaction;
    if(styled)root.dataset.ugtSection=section;
    else delete root.dataset.ugtSection;
    const target=destinations[path.replace(/\/$/,'')];
    const [label,href]=target && (!target[1].startsWith('#') || document.getElementById(target[1].slice(1)))
      ? target : ['Get Tickets','/events'];
    action.textContent=label;
    action.setAttribute('href',href);
    for(const link of dialog.querySelectorAll('.ugt-studio-menu a')){
      if(link.pathname===path)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    return styled;
  }
  let previousHeader;
  let previousPath;
  let previousPhone;
  const countObserver = new MutationObserver(updateCount);
  function updateCount() {
    const originalCart = previousHeader?.querySelector('.cart-link');
    const quantity = Number(originalCart?.querySelector('.cart-count')?.textContent || 0);
    count.hidden = !(quantity > 0);
    count.textContent = quantity > 99 ? '99+' : String(quantity);
    cart.setAttribute('aria-label',originalCart?.getAttribute('aria-label') || 'Cart');
  }
  function sync() {
    const header = document.querySelector('.site-header');
    const path = location.pathname;
    const phone = handset.matches || root.dataset.ugtStandalonePhone === 'true';
    if (header === previousHeader && path === previousPath && phone === previousPhone) return;
    previousHeader = header;
    previousPath = path;
    previousPhone = phone;
    const show = phone && Boolean(header?.querySelector('.header-content'));
    if ((!show || container.hidden === show) && dialog.open) dialog.close();
    container.hidden = !show;
    const styled = setSection(path,header);
    dock.hidden = styled || pending.test(path);
    root.toggleAttribute('data-ugt-phone-chrome',show);
    root.toggleAttribute('data-ugt-phone-tabs',show && !dock.hidden);
    links.forEach((link,index) => {
      if (tabs[index][3].test(path)) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    countObserver.disconnect();
    if (header) countObserver.observe(header,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label']});
    updateCount();
  }
  trigger.addEventListener('click',() => {
    dialog.querySelectorAll('details[open]').forEach(item=>item.open=false);
    dialog.showModal();
    trigger.setAttribute('aria-expanded','true');
    trigger.dataset.opened = 'true';
  });
  dialog.querySelector('button').addEventListener('click',() => dialog.close());
  dialog.addEventListener('close',() => {
    trigger.setAttribute('aria-expanded','false');
    if (!container.hidden) trigger.focus({preventScroll:true});
  });
  dialog.addEventListener('click',event => {
    if(event.target.closest('a'))dialog.close();
    if(event.target===dialog){
      const rect=dialog.getBoundingClientRect();
      if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();
    }
  });
  document.body.append(container);
  sync();
  handset.addEventListener('change',sync);
  addEventListener('popstate',sync);
  addEventListener('pageshow',sync);
  // Next client navigation replaces the header or updates document metadata.
  new MutationObserver(sync).observe(document.head,{subtree:true,childList:true,characterData:true});
})();

// Older deployed shells can mount a membership invitation four seconds after
// entry. Only let it appear after the visitor reaches the end of a story.
(() => {
  let article, start, read = false, pending = false;
  function update(){
    pending = false;
    const prompt = document.querySelector('[data-membership-prompt]');
    const current = /^\/news\//.test(location.pathname) && document.querySelector('article.news-article .article-body');
    if (article !== current) {
      article = current;
      read = false;
      start = performance.now();
    }
    if (!prompt) return;
    if (!article || document.hidden) {
      prompt.removeAttribute('data-after-reading');
      return;
    }
    const heading = prompt.querySelector('h2');
    if (heading && !heading.textContent.includes('30 days')) {
      heading.append(' for 30 days');
    }
    if (!read && performance.now() - start >= 15000 && scrollY > 0 &&
        article.getBoundingClientRect().bottom <= innerHeight - 40) read = true;
    prompt.toggleAttribute('data-after-reading',read);
  }
  function schedule(){
    if (!pending) {
      pending = true;
      requestAnimationFrame(update);
    }
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('pageshow',schedule);
  document.addEventListener('visibilitychange',schedule);
  new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true});
  schedule();
})();
