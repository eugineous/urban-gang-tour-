// The React header marks its first effect with data-elevated. Static
// trivia pages can mount immediately. Neither path changes server form data.
function afterMount(header,callback){
  if(!header)return;
  if(header.hasAttribute('data-elevated'))return callback();
  const observer=new MutationObserver(()=>{observer.disconnect();callback()});
  observer.observe(header,{attributes:true,attributeFilter:['data-elevated']});
}
if(/^\/(play|trivia)$/.test(location.pathname)){
  const header=document.querySelector('.trivia-header');
  if(header){
    header.classList.add('site-header');
    header.dataset.elevated='false';
    header.querySelector('nav')?.classList.add('desktop-nav');
    header.querySelector('a')?.classList.add('brand');
  }
  const footer=document.querySelector('.trivia-footer');
  if(footer){
    footer.dataset.siteFooter='true';
    footer.insertAdjacentHTML('afterbegin','<div class="ContactChrome_columns__trivia"></div>');
  }
}
// Compatibility for shops rendered before the product and design grids split.
// Keep the inputs, prices, inventory and submit controls entirely app-owned.
function shopLabels(){
  if(!location.pathname.startsWith('/shop'))return;
  for(const link of document.querySelectorAll('main a[href="/shop#fan-merch"]')){
    link.href='/shop/lookbook#fan-merch';
  }
  const grid=document.getElementById('shop-product-grid');
  const note=document.querySelector('p[data-design-collection-note]');
  const mixed=grid?.querySelector('[data-shop-product]')&&grid.querySelector('[data-shop-design]');
  if(note&&mixed&&note.firstChild?.nodeValue?.startsWith('Designs are not on sale.')){
    note.firstChild.nodeValue='Order products with Add to cart. Designs marked “not on sale” can only be saved.';
  }
  if(mixed&&!document.getElementById('fan-merch')){
    mixed.id='fan-merch';
    if(location.hash==='#fan-merch')mixed.scrollIntoView();
  }
  const caption=document.querySelector('main [class*="OfficialMerchShop_imageNote__"]');
  if(caption&&document.querySelector('main .product-info [data-unavailable="false"]')){
    for(const text of caption.childNodes){
      if(text.nodeValue==='Design preview. Sample pending.')text.nodeValue='Studio mockup.';
    }
  }
}

// Older home renderers strip the newsroom's new image URLs. Read the public
// edition once near the fold, using an inert template so no markup, scripts,
// third-party trackers or unrelated images are mounted in the document.
function recoverCovers(home){
  const section=home.querySelector('[data-section="news"]');
  if(!section||section.hasAttribute('aria-busy')||section.dataset.covers)return;
  const tiles=section.querySelectorAll('[data-home-story] [class*="HomeFront_newsTile__"]');
  if(!tiles.length)return;
  section.dataset.covers='pending';
  async function load(){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try{
      const response=await fetch('/news',{credentials:'omit',headers:{Accept:'text/html'},signal:controller.signal,redirect:'error'});
      if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))return;
      const edition=document.createElement('template');
      edition.innerHTML=await response.text();
      const covers=new Map();
      for(const img of edition.content.querySelectorAll('main a[href^="/news/"] img[src]')){
        const path=img.closest('a').getAttribute('href');
        const src=img.getAttribute('src');
        // Remote photos must already be on a published story card with its
        // explicit no-referrer policy. Never reuse arbitrary page imagery.
        const cited=img.closest('[data-has-photo]')&&img.referrerPolicy==='no-referrer'&&
          /^https:\/\/[a-z0-9.-]+\/[^?#]+\.(?:webp|avif|png|jpe?g)$/i.test(src);
        if(cited||/^\/(?:media\/(?:news|admin-stories)\/[a-f0-9]{64}|news\/photos)\/[a-z0-9_-]+\.(?:webp|avif|png|jpe?g)$/i.test(src)){
          covers.set(path,src);
        }
      }
      for(const tile of tiles){
        const src=covers.get(tile.closest('[data-home-story]').dataset.homeStory);
        if(!src||!tile.isConnected)continue;
        const photo=new Image(640,360);
        photo.alt='';
        photo.referrerPolicy='no-referrer';
        photo.decoding='async';
        photo.onload=()=>{
          if(!tile.isConnected||tile.parentElement.querySelector('img'))return;
          tile.hidden=true;
          tile.after(photo);
        };
        photo.src=src;
      }
    }catch{/* The original story links stay readable during a network failure. */}
    finally{clearTimeout(timer);section.dataset.covers='done'}
  }
  if(!('IntersectionObserver' in window))return load();
  const observer=new IntersectionObserver(entries=>{
    if(!entries.some(e=>e.isIntersecting))return;
    observer.disconnect();
    load();
  },{rootMargin:'550px'});
  observer.observe(section);
}

/* Mobile chrome for the live public shell while its older compiled layouts are in use. */
(() => {
  const root = document.documentElement;
  const handset = matchMedia('(max-width: 1023px), (max-device-width: 600px) and (pointer: coarse)');
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (standalone && location.pathname === '/app' && !location.search && !location.hash) {
    location.replace('/');
    return;
  }

  const glyphs = {
    menu:'M4 6h16M4 12h16M4 18h16', close:'m6 6 12 12M18 6 6 18',
    search:'M20 20l-4.2-4.2M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
    cart:'M3 4h2l2.3 11h11l2-8H6m3 12h.01m8 0h.01',
    gallery:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h.01',
    events:'M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1zm3-2v4m8-4v4M4 10h16',
    home:'m3 11 9-8 9 8M5 10v11h5v-6h4v6h5V10',
    shop:'M4 10v10h16V10M3 10l2-6h14l2 6M3 10c0 3 5 3 6 0 1 3 5 3 6 0 1 3 6 3 6 0M10 20v-4h4v4',
    contact:'M3 4h18v13H9l-5 4v-4H3zM7 9h10M7 12h6',
  };
  const icons = name => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;
  const pending = /^\/(?:checkout|pay|admin|organizer|receipt|tickets|t|verify|reels)(?:\/|$)/;
  const tabs = [
    ['Events','/events','events',/^\/(?:events|ticketing|tour-stops)(?:\/|$)/],
    ['Gallery','/gallery','gallery',/^\/gallery(?:\/|$)/],
    ['Home','/','home',/^\/$/],
    ['Shop','/shop','shop',/^\/shop(?:\/|$)/],
    ['Contact','/book','contact',/^\/(?:contact|contact-us|book|apply)\/?$/],
  ];
  // Keep fixed controls away from purchase, staff and account flows.
  const showTabs = path => /^\/(?:events|gallery|shop|about|book|contact|contact-us|apply)?\/?$/.test(path)
    || /^\/gallery\/[^/]+\/?$/.test(path);
  const primary=[['Home','/'],['Events','/events'],['Gallery','/gallery'],['Shop','/shop'],['About','/about'],['Contact','/book']];
  const menuLinks=[...primary,['My tickets','/my-tickets'],['Track an order','/orders/track'],['Cart','/cart'],['Account','/account'],['Search','/search'],['Help','/faq']];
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
        ${renderLinks(primary)}
        <div class="tour-tools">${renderLinks(menuLinks.slice(primary.length))}</div>
      </nav>
      <nav aria-label="Site pages">${renderLinks(menuLinks)}</nav>
    </dialog>`;
  const trigger = container.querySelector('.ugt-phone-menu');
  const dialog = container.querySelector('dialog');
  const dock = container.querySelector('.ugt-phone-tabs');
  const cart = container.querySelector('.ugt-phone-cart');
  const count = cart.querySelector('span');
  const links = Array.from(dock.querySelectorAll('a'));
  // Only opt public browsing routes into the shared tour layout. Payment,
  // checkout, ticket validation, staff and account screens keep their own controls.
  const sections = new Set('account cart trivia play terms privacy-policy cookie-policy refund-policy accessibility editorial-policy corrections ownership international ticket-terms ticketing partners vendors affiliates press guides author for-you news-preferences marketplace settings welcome explore events news shop gallery about book apply contact-us experiences impact partnerships media our-work podcasts webinars search tour-stops membership my-tickets faq advertise watch hosts profile'.split(' '));
  const action = container.querySelector('.ugt-stage-tickets');
  const destinations = {
    '/partnerships':['Work with us','#ways-to-work'],
    '/our-work':['Partnerships','/partnerships'],
    '/experiences':['Plan an event','/book'],
    '/experiences/schools':['2027 enquiry','/book?type=school&programme=schools&season=2027#booking-enquiry'],
    '/experiences/production':['Get a quote','/book?type=public&programme=production#booking-enquiry'],
    '/book':['Start enquiry','#booking-enquiry'],
    '/apply':['Start enquiry','#booking-enquiry'],
    '/shop':['Shop all','#merchandise-catalogue'],
    '/events':['My tickets','/my-tickets'],
    '/faq':['Ticket help','#faq-quick-help'],
    '/account':['My tickets','/my-tickets'],
    '/cart':['Shop','/shop'],
    '/my-tickets':['Ticket help','/faq#faq-quick-help'],
    '/orders/track':['Order help','/faq#faq-quick-help'],
    '/explore':['Search','/search'],
    '/about':['Contact','/book'],
    '/news':['Latest news','#latest'],
    '/gallery':['Watch films','#gallery-latest-films']
  };
  function setSection(path,header){
    const section=path.split('/')[1];
    const transaction=/^\/(membership|my-tickets)\/.+|\/(checkout|pay|payment|receipt|success|verify|validate|confirmation)(\/|$)/.test(path);
    const styled=Boolean(header)&&(sections.has(section)||path==='/orders/track'||/^\/organizer\/(signup|login)$/.test(path))&&!transaction;
    if(styled)root.dataset.ugtSection=section;
    else delete root.dataset.ugtSection;
    const target=destinations[path.replace(/\/$/,'')] ||
      (section==='shop'?['Shop all','/shop']:section==='news'?['All news','/news']:null);
    const [label,href]=target && (!target[1].startsWith('#') || document.getElementById(target[1].slice(1)))
      ? target : ['Get Tickets','/events'];
    action.innerHTML='<span class="tour-roll"><span></span><span aria-hidden="true"></span></span>';
    for(const face of action.querySelectorAll('.tour-roll span'))face.textContent=label;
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
  let lastQuantity=0;
  function updateCount() {
    const originalCart = previousHeader?.querySelector('.cart-link');
    const quantity = Number(originalCart?.querySelector('.cart-count')?.textContent || 0);
    // Adding an item after scrolling must bring the cart back within reach.
    if(quantity>lastQuantity&&location.pathname.startsWith('/shop'))root.removeAttribute('data-tour-away');
    lastQuantity=quantity;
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
    if(header && (styled || !pending.test(path))){
      // Wait for HeaderScroll's effect before touching React-owned markup.
      const mount=()=>{
        if(!header.isConnected || location.pathname!==path)return;
        const nav=header.querySelector('.desktop-nav');
        if(nav && !header.querySelector('.tour-main')){
          nav.insertAdjacentHTML('afterend','<nav aria-label="Main navigation" class="desktop-nav tour-main">'+renderLinks(primary)+'</nav>');
        }
        const book=header.querySelector('.tour-main a:last-child');
        if(book&&!book.querySelector('.tour-roll'))book.innerHTML='<span class="tour-roll"><span>Contact</span><span aria-hidden="true">Contact</span></span>';
        for(const link of header.querySelectorAll('.tour-main a')){
          if(path===link.pathname || path.startsWith(link.pathname+'/'))link.setAttribute('aria-current','page');
          else link.removeAttribute('aria-current');
        }
      };
      afterMount(header,mount);
    }
    dock.hidden = !showTabs(path);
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

// The public site is served by several generations of the application.
// Share one directory while keeping each shell's language and privacy controls.
(() => {
  const groups=[
    ['Urban Gang Tour',[['Events','/events'],['Gallery','/gallery'],['Shop','/shop'],['About','/about'],['Contact','/book']]],
    ['Organisers',[['Sell tickets','/organizer/signup'],['Organiser sign-in','/organizer/login']]],
    ['Help',[['My tickets','/my-tickets'],['Track an order','/orders/track'],['Account','/account'],['FAQ','/faq'],['Accessibility','/accessibility']]]
  ];
  const footerLinks=groups.map(([title,items])=>`<div><h2>${title}</h2>${items.map(([name,href])=>`<a href="${href}">${name}</a>`).join('')}</div>`).join('');
  const privatePage=()=>/^\/(admin|organizer|account|pay|checkout|receipt|t|tickets|verify|orders)(\/|$)/.test(location.pathname);
  function footer(){
    const columns=document.querySelector('[data-site-footer] [class*="ContactChrome_columns__"]');
    if(columns&&!columns.querySelector('.tour-footer')){
      columns.insertAdjacentHTML('beforeend','<nav class="tour-footer" aria-label="Site directory">'+footerLinks+'</nav>');
    }
  }
  // Expand editorial labels only. Never alter reference numbers, form values,
  // customer input, payment IDs, URLs or the contents of scripts.
  const labels='h1,h2,h3,h4,p,li,button,summary,a,option,figcaption,dt,dd,strong,small,label,span';
  function expand(node){
    if(node.nodeType===3 && node.data==='Past events' && node.parentElement?.closest('#past-events-title'))node.data='Recent events';
    if(node.nodeType!==3 || !/\bUGT\b/.test(node.data))return;
    const el=node.parentElement;
    if(!el?.closest(labels)||el.closest('script,style,textarea,code,pre,[contenteditable],article.news-article,[data-order-reference],option:not([value])'))return;
    node.data=node.data.replace(/\bUGT\b(?![-_\d])/g,'Urban Gang Tour');
  }
  function inspect(node){
    if(privatePage())return;
    if(node.nodeType===3)return expand(node);
    if(node.nodeType!==1||node.matches('script,style,textarea'))return;
    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
    while(walker.nextNode())expand(walker.currentNode);
    for(const el of [node,...node.querySelectorAll('[alt],[aria-label],[title]')]){
      for(const attr of ['alt','aria-label','title']){
        const value=el.getAttribute(attr);
        if(value?.includes('UGT'))el.setAttribute(attr,value.replace(/\bUGT\b(?![-_\d])/g,'Urban Gang Tour'));
      }
    }
  }
  function start(){
    footer();
    shopLabels();
    inspect(document.body);
    if(/^\/organizer\/(signup|login)$/.test(location.pathname)){
      const title=document.querySelector('main h1');
      if(title)for(const node of title.childNodes)expand(node);
    }
    if((!privatePage() || location.pathname==='/organizer/signup') && /\bUGT\b/.test(document.title))document.title=document.title.replace(/\bUGT\b/g,'Urban Gang Tour');
    new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='characterData'&&!privatePage())expand(record.target);
        for(const node of record.addedNodes){
          inspect(node);
          if(node.nodeType===1&&node.matches('main,[data-home-front],[data-section="news"],[data-home-story]')){
            const home=node.closest('[data-home-front]')||node.querySelector('[data-home-front]');
            if(home)recoverCovers(home);
          }
          if(node.nodeType===1 && (node.matches('[data-site-footer]')||node.querySelector('[data-site-footer]')))footer();
        }
      }
    }).observe(document.body,{childList:true,subtree:true,characterData:true});
  }
  afterMount(document.querySelector('.site-header'),start);
  let previous=scrollY,frame=0;
  function scroll(){
    frame=0;
    const y=Math.max(scrollY,0);
    if(Math.abs(y-previous)<12&&y>110)return;
    document.documentElement.toggleAttribute('data-tour-away',!privatePage()&&y>110&&y>previous);
    previous=y;
  }
  addEventListener('scroll',()=>{if(!frame)frame=requestAnimationFrame(scroll)},{passive:true});
})();

// A continuous, first-party feed. Only use the public, reviewed library.
(() => {
  const instagram='https://www.instagram.com/urban_newsgang/';
  const profile='https://x.com/urban_newsgang';
  const arrow='<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M5 5h14v14"/></svg>';
  const media=id=>/^ig-[0-9_]{5,81}-[a-f0-9]{16}$/.test(id)?'/instagram-media/'+id:'';
  function outgoing(label,url){
    const link=document.createElement('a');
    link.textContent=label;
    link.href=url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.className='tour-out';
    link.insertAdjacentHTML('beforeend',arrow);
    return link;
  }
  function card(post){
    if(post?.published!==true||post.audience!=='general'||!/^[\w-]{4,32}$/.test(post.code))return;
    const files=Array.isArray(post.assets)?post.assets.filter(file=>media(file?.id)&&['video','photograph'].includes(file.kind)):[];
    if(!files.length)return;
    const item=document.createElement('article');
    item.innerHTML='<div class="tour-media"></div><div class="tour-caption"><header>Instagram</header><p></p></div>';
    const copy=item.querySelector('p');
    copy.textContent=String(post.caption||'').trim();
    const track=item.querySelector('.tour-media');
    for(const file of files){
      const video=file.kind==='video';
      const el=document.createElement(video?'video':'img');
      if(video){
        el.controls=true;
        el.playsInline=true;
        el.muted=true;
        el.preload='none';
        if(media(file.poster?.id))el.poster=media(file.poster.id);
        el.setAttribute('aria-label',copy.textContent.slice(0,120)||'Urban Gang Tour video');
        el.addEventListener('play',()=>{
          for(const other of document.querySelectorAll('#social-feed video'))if(other!==el)other.pause();
        });
      }else{
        el.alt=copy.textContent.slice(0,160)||'Urban Gang Tour on Instagram';
        el.loading='lazy';
      }
      el.addEventListener('error',()=>{el.remove();if(!track.childElementCount)track.remove()},{once:true});
      el.src=media(file.id);
      track.append(el);
    }
    const url='https://www.instagram.com/p/'+post.code+'/';
    const actions=document.createElement('div');
    actions.className='tour-post-actions';
    actions.append(outgoing('Open Instagram',url));
    const share=document.createElement('button');
    share.type='button';
    share.textContent=navigator.share?'Share':'Copy link';
    share.onclick=async()=>{
      try{
        if(navigator.share)await navigator.share({url});
        else {await navigator.clipboard.writeText(url);share.textContent='Copied'}
      }catch(error){if(error.name!=='AbortError')share.replaceWith(outgoing('Open post',url))}
    };
    actions.append(share);
    item.lastElementChild.append(actions);
    return item;
  }
  function attachFeed(home){
    const panel=document.createElement('section');
    panel.id='social-feed';
    panel.tabIndex=-1;
    panel.setAttribute('aria-labelledby','tour-feed-heading');
    panel.innerHTML=`<header class="tour-feed-head"><h2 id="tour-feed-heading">On social</h2>
      <nav aria-label="Social platforms"><a href="#tour-instagram">Instagram</a><a href="#tour-x">X</a></nav></header>
      <div class="tour-stream"><div id="tour-instagram"><p role="status">Loading Instagram…</p></div>
      <aside id="tour-x"><h3>On X</h3><p>Follow @urban_newsgang for updates from the tour.</p>
      <div class="tour-post-actions"><button type="button" aria-expanded="false" aria-controls="tour-timeline">Load X posts</button></div>
      <small>Loading posts connects you to X.</small><div id="tour-timeline"></div></aside></div>`;
    const feed=panel.querySelector('#tour-instagram');
    const x=panel.querySelector('#tour-x');
    const toggle=x.querySelector('button');
    toggle.parentElement.append(outgoing('Open X',profile));
    toggle.onclick=()=>{
      const frame=x.querySelector('#tour-timeline');
      const open=!frame.firstElementChild;
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent=open?'Close X posts':'Load X posts';
      frame.replaceChildren();
      x.querySelector('small').textContent=open?'If X limits the timeline, use Open X.':'Loading posts connects you to X.';
      if(open){
        const iframe=document.createElement('iframe');
        iframe.title='Urban Gang Tour posts on X';
        iframe.sandbox='allow-scripts allow-popups allow-popups-to-escape-sandbox';
        iframe.referrerPolicy='no-referrer';
        iframe.src='/_ugt/social/timeline';
        frame.append(iframe);
      }
    };
    home.querySelector('[data-section="shop"]')?.before(panel);
    if(!panel.isConnected)home.append(panel);
    async function load(){
      const seen=new Set();
      const items=[];
      try{
        const res=await fetch('/api/instagram-library',{credentials:'omit',signal:AbortSignal.timeout(10000)});
        if(!res.ok)throw Error();
        const {archive}=await res.json();
        if(archive.account!=='urban_newsgang'||!Array.isArray(archive.posts))throw Error();
        for(const post of archive.posts.slice().sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp))){
          if(seen.has(post.code))continue;
          const item=card(post);
          if(item){seen.add(post.code);items.push(item)}
        }
      }catch{/* Leave the public profile available during an outage. */}
      if(!panel.isConnected)return;
      feed.replaceChildren();
      if(!items.length){
        feed.append(outgoing('See the tour on Instagram',instagram));
        return;
      }
      const more=document.createElement('button');
      more.type='button';more.textContent='More posts';
      const append=()=>{
        more.remove();
        const batch=items.splice(0,4);
        feed.append(...batch);
        if(items.length)feed.append(more);
        const observer=new IntersectionObserver(entries=>{
          for(const entry of entries){
            const film=entry.target;
            if(!film.isConnected){observer.disconnect();break}
            if(entry.intersectionRatio<.6){
              if(!film.paused)film.dataset.resume='true';
              film.pause();
            }
            else if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.connection?.saveData&&film.muted&&(!film.currentTime||film.dataset.resume)){
              delete film.dataset.resume;
              film.play().catch(()=>{});
            }
          }
        },{threshold:.6});
        for(const article of batch)article.querySelectorAll('video').forEach(video=>observer.observe(video));
      };
      more.onclick=append;
      append();
    }
    const near=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){near.disconnect();load()}
    },{rootMargin:'550px'});
    near.observe(panel);
    if(location.hash==='#social-feed')panel.scrollIntoView();
  }
  function attachArrows(rail){
    const controls=document.createElement('div');
    controls.className='tour-rail-control';
    controls.innerHTML='<button type="button" aria-label="Previous event">'+arrow+'</button><button type="button" aria-label="Next event">'+arrow+'</button>';
    const [prev,next]=controls.children;
    function update(){
      const remaining=rail.scrollWidth-rail.clientWidth;
      controls.hidden=remaining<2;
      prev.disabled=rail.scrollLeft<=1;
      next.disabled=rail.scrollLeft>=remaining-1;
    }
    function step(direction){
      const stride=rail.children[1]?.offsetLeft-rail.children[0]?.offsetLeft;
      rail.scrollBy({left:(stride||rail.clientWidth)*direction,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
    prev.onclick=()=>step(-1);
    next.onclick=()=>step(1);
    rail.after(controls);
    rail.addEventListener('scroll',update,{passive:true});
    new ResizeObserver(update).observe(rail);
    update();
  }
  function decorate(){
    const home=document.querySelector('[data-home-front]');
    if(home)recoverCovers(home);
    if(home&&!home.querySelector('#social-feed')){
      attachFeed(home);
      const shortcuts=home.querySelector('[data-tour-stage] nav');
      if(shortcuts&&!shortcuts.querySelector('[href="#social-feed"]')){
        shortcuts.insertAdjacentHTML('beforeend','<a class="tour-out" href="#social-feed">Social feed'+arrow+'</a>');
      }
      const rail=home.querySelector('[class*="HomeFront_railTrack__"]');
      if(rail)attachArrows(rail);
    }
    const explore=document.querySelector('.tour-directory section>div');
    if(explore&&!explore.querySelector('[href="/#social-feed"]')){
      const tile=explore.querySelector('a')?.cloneNode(true);
      if(tile){
        tile.href='/#social-feed';
        tile.querySelector('strong').textContent='Social feed';
        tile.querySelector('span').textContent='Watch the tour on Instagram and read posts on X.';
        explore.append(tile);
      }
    }
  }
  afterMount(document.querySelector('.site-header'),decorate);
  addEventListener('pageshow',()=>{if(document.querySelector('.site-header[data-elevated]'))decorate()});
})();

// The older admin shell intercepts tab clicks. Let the browser request the
// current authorised desk document when crossing into the programme renderer.
if(location.pathname==='/admin'&&!document.querySelector('script[src*="/__ugt_front/"]')){
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('a.cr-nav-button');
    if(!link||event.defaultPrevented||link.origin!==location.origin||link.pathname!=='/admin')return;
    if(['Bookings','Pipeline'].includes(new URL(link.href).searchParams.get('tab')))event.stopPropagation();
  },true);
}

// Public continuity tools for the two current renderers. Never synthesize
// inventory, an accepted booking, or payment state when a service is down.
;(()=>{
  const make=(tag,text,cls)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  const link=(text,path)=>{
    const el=make('a',text);
    el.href=path;
    return el;
  };
  const subject=title=>'mailto:admin@urbangangtour.co.ke?subject='+encodeURIComponent(title);
  // Already published completed entries in ui/data/tour-timeline.json.
  const visits=[
    ["school-lari", "Lari Boys High School", "/assets/gal/lari.jpg", "19 Jul 2026", "High schools", "Kimende, Lari"],
    ["school-gituamba", "Gituamba Girls", "/assets/gal/gituamba.jpg", "7 Jun 2026", "High schools", "Kiambu County"],
    ["school-loreto", "Loreto Kiambu Girls", "/assets/gal/loreto.jpg", "1 Jun 2026", "High schools", "Kiambu County"],
    ["school-koinange", "Senior Chief Koinange Girls", "/assets/gal/koinange.jpg", "30 May 2026", "High schools", "Kiambu County"],
    ["school-maimahiu-boys", "Mai Mahiu Boys", "/assets/gal/maimahiu-boys.jpg", "", "High schools", ""],
    ["school-maimahiu-girls", "Mai Mahiu Girls", "/assets/gal/maimahiu-girls.jpg", "", "High schools", ""],
    ["school-ngeya-girls", "Ngeya Girls", "/assets/gal/ngeya.jpg", "", "High schools", ""],
    ["school-st-augustine", "St Augustine", "/assets/gal/staugustine.jpg", "", "High schools", ""],
    ["tibs-campus", "Campus Rave 2 at Thika Institute of Business Studies", "/media-library/309ad50cd3f1b005.webp", "10 Mar 2023", "Campus", "Thika"],
    ["kips-campus-rave", "Campus Rave at KIPS Technical College", "/media-library/10a87c637b682f21.webp", 2023, "Campus", ""],
    ["machakos-campus", "Campus Rave 3 at Machakos University", "/media-library/e0333420c665590a.webp", "", "Campus", "Machakos"],
    ["uon-mr-miss-2022", "Mr & Miss University of Nairobi 2022", "/media-library/e44f035294837221.webp", 2022, "Campus", "University of Nairobi"],
    ["nairobi-choirs", "Nairobi Battle of the Choirs", "/media-library/6b3ccb72a8e7f23d.webp", "", "Live events", "Nairobi"],
    ["tecno-uon", "Tecno Spark 10 launch at the University of Nairobi", "/media-library/e7eed3b6a0479859.webp", "", "Brand activation", "University of Nairobi"],
    ["infinix-kicc", "Infinix Hot 30 at KICC", "/media-library/81fb4fee9bffbf16.webp", "", "Brand activation", "KICC, Nairobi"],
    ["tour-archive", "From the Urban Gang Tour archive", "/assets/gal/g-runway.jpg", "", "From the archive", ""]
  ];
  function archive(container){
    const campus=make('section','','tour-campus');
    const programmes=[
      ['mr-miss-uon-2026','Mr & Miss UoN 26/27','18 Dec 2026','A.S.K. Dome, Nairobi · University of Nairobi','/events/mr-miss-uon-2026.jpg'],
      ['uon-cultural-day-2026','UoN Cultural Day','20 Nov 2026','Graduation Square, University of Nairobi','cultural-day'],
      ['unifest-2026-university-of-nairobi','UniFest 2026','6 Nov 2026','Graduation Square, University of Nairobi','unifest'],
      ['satuk-award-gala-2026-technical-university-of-kenya','Mr & Miss TUK · SATUK Award Gala','Nov 2026 · Date disputed','Technical University of Kenya','satuk'],
      ['moi-mr-miss-culture-gala-2026','Mr & Miss Culture Gala Night','30 Oct 2026','Student Centre, Moi University','moi'],
      ['freshers-bash-color-blast','Freshers Bash × Color Blast','25 Sep · Year unlisted','Faculty of Agriculture, University of Nairobi','freshers'],
      ['mr-miss-air-travel-2026','Mr & Miss Air Travel','18 Sep 2026','Air Travel Karen, Nairobi','air-travel']
    ];
    const posters=make('div','','tour-posters');
    campus.append(make('h2','Campus events'),make('p','Select a poster to see the original programme. Dates and prices are historical.'),posters);
    for(const [id,title,date,venue,image] of programmes){
      const card=link('',image.startsWith('/')?image:'/events/archive/'+image);
      card.id=id;
      const img=new Image();
      img.alt='Open the full '+title+' poster';
      img.loading=posters.childElementCount<2?'eager':'lazy';
      img.src=card.href;
      const copy=make('div');
      copy.append(make('small',date),make('h3',title),make('span',venue));
      card.append(img,copy);
      posters.append(card);
    }
    const mku=make('article');
    mku.id='mku-end-of-year-bash-2026';
    const notice=make('div');
    notice.append(make('small','11 Dec 2026 · Cancelled'),make('h3','MKU End-of-Year Bash'),
      make('p','The Mount Kenya University event in Thika was cancelled shortly after it began.'));
    mku.append(notice);
    campus.append(mku);
    const cards=[...posters.children,mku];
    const panel=make('section','','tour-history');
    panel.append(make('h2','Tour galleries'),make('p','Select a stop to see the photos.'));
    const grid=make('div','','tour-history-grid');
    for(const [slug,name,src,date,category,venue] of visits){
      const a=link('','/gallery/'+slug);
      const img=new Image();
      img.alt='';img.loading='lazy';img.src=src;
      a.append(img,make('small',date?date+' · '+category:category),make('strong',name),make('span',venue));
      grid.append(a);
    }
    const missing=make('p','No archived events match this search.');
    panel.append(grid,missing);
    container.append(campus,panel);
    const target=cards.find(card=>location.hash==='#'+card.id);
    if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'center'}));
    function filter(){
      const term=document.querySelector('#event-search')?.value.trim().toLowerCase()||'';
      for(const a of grid.children)a.hidden=!a.textContent.toLowerCase().includes(term);
      for(const card of cards){
        const keywords=card.textContent+' '+card.id.replaceAll('-',' ')+(card.textContent.includes('University of Nairobi')?' UoN':'');
        card.hidden=!keywords.toLowerCase().includes(term);
      }
      posters.hidden=!posters.querySelector('a:not([hidden])');
      campus.querySelector('p').hidden=posters.hidden;
      campus.hidden=posters.hidden&&mku.hidden;
      const list=document.querySelector('[class*="EventDiscovery_layoutControls"] button:last-of-type');
      posters.classList.toggle('tour-list',list?.getAttribute('aria-pressed')==='true');
      const hasSchool=!!grid.querySelector('a:not([hidden])');
      panel.hidden=!hasSchool&&!campus.hidden;
      missing.hidden=hasSchool||!campus.hidden;
      panel.querySelector('h2').hidden=!hasSchool;
      panel.querySelector('p').hidden=!hasSchool;
    }
    filter();
    panel.refresh=filter;
  }
  function enquiry(form){
    const box=make('section','','tour-assist');
    const email=make('button','Prepare email');
    email.type='button';
    const note=make('p','If the form is unavailable, review your request in your email app and send it to the team. A date is confirmed separately.');
    const draft=make('textarea');
    draft.readOnly=true;draft.hidden=true;draft.setAttribute('aria-label','Enquiry to copy');
    email.onclick=()=>{
      if(!form.reportValidity())return;
      // Never read cookies, hidden fields, tokens or files. Nothing is
      // transmitted by the website or stored on the device by this fallback.
      const lines=[];
      for(const control of form.querySelectorAll('select,textarea,input')){
        if(box.contains(control)||control.disabled||['hidden','password','file','submit'].includes(control.type))continue;
        if(['radio','checkbox'].includes(control.type)&&!control.checked)continue;
        const label=control.labels?.[0];
        const title=label?.firstChild?.textContent?.trim()||control.name;
        const value=control.type==='checkbox'?label?.innerText.trim():control.selectedOptions?.[0]?.textContent||control.value.trim();
        if(value)lines.push([title,value].filter(Boolean).join(' — '));
      }
      const body=lines.join('\n');
      const url=subject('Event enquiry')+'&body='+encodeURIComponent(body);
      draft.hidden=false;draft.value=body;
      note.textContent='Send this request to admin@urbangangtour.co.ke. If your email app does not open, copy the details below. Nothing has been sent yet.';
      if(url.length<1800)location.href=url;
      else {draft.focus();draft.select()}
    };
    box.append(make('strong','Prefer email?'),note,email,draft);
    const reset=()=>{draft.value='';draft.hidden=true};
    form.addEventListener('input',reset);
    form.addEventListener('change',reset);
    form.append(box);
  }
  function update(){
    const path=location.pathname.replace(/\/$/,'');
    const main=document.querySelector('main');
    if(!main)return;
    if(path===''){
      const warning=main.querySelector('#home-shop p[role=status]');
      if(warning?.textContent.includes('could not load the live catalogue')&&!warning.querySelector('.tour-designs')){
        const designs=make('span','','tour-designs');
        for(const [slug,label] of [['oversized-tee','Oversized tee'],['hoodie','Pullover hoodie']]){
          const tile=link('','/shop/ugt-'+slug);
          const img=new Image();
          img.src='/merch/official/'+slug+'/black.webp';
          img.alt='';img.loading='lazy';
          tile.append(img,make('strong',label));
          designs.append(tile);
        }
        warning.replaceChildren('Preview the collection while stock checks are offline.',designs);
      }
    }
    if(path==='/events'){
      const empty=main.querySelector('[class*="EventDiscovery_empty"]');
      if(empty?.querySelector('button')&&!empty.querySelector('.tour-history')){
        const heading=main.querySelector('#explore-events-title');
        if(heading?.textContent.trim()==='Upcoming')heading.textContent='Past events';
        if(empty.querySelector('h3')?.textContent==='Events are temporarily unavailable.'){
          empty.querySelector('h3').hidden=true;
          empty.querySelector('p').textContent='New dates and ticket availability are currently unavailable.';
        }
        archive(empty);
      }
      main.querySelector('.tour-history')?.refresh();
    }
    if(['/book','/apply','/contact-us','/contact'].includes(path)){
      const heading=main.querySelector('.booking2-pitch h1');
      if(heading&&!main.querySelector('.tour-direct-contact')){
        const channels=make('address','','tour-direct-contact');
        channels.setAttribute('aria-label','Contact Urban Gang Tour');
        channels.append(link('Call +254 799 886 247','tel:+254799886247'),
          link('WhatsApp','https://wa.me/254799886247'),
          link('Email','mailto:admin@urbangangtour.co.ke'));
        heading.after(channels);
      }
      const form=main.querySelector('#booking-enquiry form');
      if(form&&!form.querySelector('.tour-assist'))enquiry(form);
    }
    if(['/shop','/checkout','/cart'].includes(path)){
      const alert=main.querySelector('.modern-alert[role=alert]');
      if(alert?.querySelector('button')&&alert.textContent.includes('live catalogue')&&!alert.querySelector('.tour-assist')){
        const help=make('div','','tour-assist');
        help.append(make('p','Stock and prices cannot be checked right now. You can still save designs or ask about availability.'),
          link('Saved designs','/shop/design-bag'),link('Ask about merchandise',subject('Merchandise availability')));
        alert.append(help);
      }
    }
  }
  let pending=false;
  function schedule(){
    if(pending)return;
    pending=true;
    requestAnimationFrame(()=>{pending=false;update()});
  }
  afterMount(document.querySelector('.site-header'),()=>{
  document.addEventListener('input',e=>{if(e.target.id==='event-search')schedule()});
  document.addEventListener('click',e=>{if(e.target.closest?.('[class*="EventDiscovery_layoutControls"]'))schedule()});
  addEventListener('pageshow',schedule);
  const observer=new MutationObserver(()=>{
    if(location.pathname==='/'||/^\/(events|book|apply|contact-us|contact|shop|checkout|cart)\/?$/.test(location.pathname))schedule();
  });
  observer.observe(document.body,{childList:true,subtree:true});
  schedule();
  });
})();

// A separate, read-only press roundup. Keep the article list, search and
// reader position intact. Never announce a source headline as our own story.
(()=>{
  let pending=false,due=0,last=0,waiting=null,limit=3,route='';
  const archiveURL='/news/latest?archive=1';
  const windowMs=48*3600000;
  // Older installed renderers can still serve a mixed, dated snapshot. Keep
  // article pages and deliberate searches intact, including deep links.
  function separateArchive(){
    const path=location.pathname.replace(/\/$/,'');
    const params=new URLSearchParams(location.search);
    if(params.get('q')?.trim())return;
    const latest=path==='/news/latest';
    const archive=latest&&params.get('archive')==='1';
    if(path&&!/^\/news(?:\/(?:latest|global|east-africa|section\/[^/]+))?$/.test(path))return;
    const root=path?document.querySelector('main'):document.querySelector('[data-section="news"]');
    if(!root)return;
    const mast=path?root.querySelector('h1')?.closest('header'):root.querySelector('header');
    if(!mast)return;
    if(!root.querySelector('a[href="'+archiveURL+'"]')&&!archive){
      const link=el('a','News archive →');
      link.href=archiveURL;
      link.className='news-archive-link';
      mast.after(link);
    }
    if(archive){
      for(const link of root.querySelectorAll('a[rel="prev"],a[rel="next"],a[href^="/news/latest?page="]')){
        const url=new URL(link.href);
        if(url.pathname==='/news/latest'&&!url.searchParams.has('archive')){
          url.searchParams.set('archive','1');link.href=url.pathname+url.search;
        }
      }
      if(!root.querySelector('a[href="/news/latest"]')){
        const back=el('a','← Latest news');
        back.href='/news/latest';back.className='news-archive-link';mast.after(back);
      }
    }
    const title=mast.querySelector('h1');
    if(latest&&title?.textContent==='From the archive'){
      title.textContent=archive?'News archive':'Latest news';
      const dek=title.parentElement.querySelector('p');
      if(dek)dek.textContent=archive?'Reports older than 48 hours from every edition.':'News from the past 48 hours.';
    }
    const now=Date.now();
    const oldLinks=new Set();
    let current=0,expired=0;
    for(const card of root.querySelectorAll('article:has(a[href^="/news/"]),[data-home-story],[data-news-story],li[data-published],li[data-story-id],li:has(a[href^="/news/"] time[datetime])')){
      const time=card.querySelector('time[datetime]');
      const at=Number(card.dataset.published)||Date.parse(time?.dateTime);
      if(!Number.isFinite(at))continue;
      const isOld=now-at>windowMs;
      if(at>now||isOld!==archive){
        card.setAttribute('data-outside-news-window','');
        const href=card.querySelector('a[href]')?.getAttribute('href');
        if(href)oldLinks.add(href);
        expired++;
      }else{
        card.removeAttribute('data-outside-news-window');
        current++;
      }
    }
    if(!archive&&expired){
      for(const link of root.querySelectorAll('a[href^="/news/"]')){
        if(oldLinks.has(link.getAttribute('href'))&&!link.closest('article')){
          (link.closest('li')||link).setAttribute('data-outside-news-window','');
        }
      }
      if(!current){
        for(const block of root.querySelectorAll('[data-front-section],section[aria-labelledby="trending-heading"],[aria-labelledby="latest-heading"],[aria-labelledby="top-stories-heading"],nav[class*="_pager"],[class*="NewsFront_hero"]')){
          if(!block.querySelector('.urban-wire'))block.setAttribute('data-outside-news-window','');
        }
      }
    }
    for(const notice of root.querySelectorAll('p[role="status"]')){
      if(notice.textContent==='Live updates are delayed. Showing published reports.')notice.hidden=true;
    }
  }
  function anchor(){
    const path=location.pathname.replace(/\/$/,'');
    if(path&&!/^\/news(?:\/(?:latest|east-africa|global))?$/.test(path))return null;
    const query=new URLSearchParams(location.search);
    for(const name of query.keys()){
      if(!/^(utm_.*|fbclid|gclid|ref)$/i.test(name))return null;
    }
    if(!path)return document.querySelector('[data-section="news"]:not([aria-busy="true"]) > header');
    return document.querySelector('main [data-news-front] > header,main[data-news-front] > header')||
      document.querySelector('main h1')?.closest('header');
  }
  function el(tag,text){
    const n=document.createElement(tag);
    n.textContent=text||'';
    return n;
  }
  function clock(value){
    return new Date(value).toLocaleString('en-KE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi',hour12:false});
  }
  function render(data,target){
    const old=document.querySelector('.urban-wire');
    if(old&&last===data.checked&&route===location.pathname)return;
    if(old?.querySelector('details[open]')||old?.contains(document.activeElement)){
      waiting=data;
      return;
    }
    waiting=null;
    if(route!==location.pathname){route=location.pathname;limit=3}
    const box=el('section');
    box.className='urban-wire';
    const top=el('header');
    top.append(el('h2','News watch'),el('small','Checked '+clock(data.checked)+' EAT'));
    box.append(top);
    const list=el('div');
    const rank=row=>(row.body.length?2:0)+(row.edition==='kenya'?1:0);
    const regional=location.pathname.match(/^\/news\/(global|east-africa)\/?$/)?.[1];
    const items=data.items.filter(row=>!regional||row.edition===regional).sort((a,b)=>rank(b)-rank(a)||Date.parse(b.date)-Date.parse(a.date));
    const selected=[];
    const publishers=new Set();
    for(const row of items){
      const publisher=row.sources[0].name;
      if(publishers.has(publisher))continue;
      publishers.add(publisher);selected.push(row);
      if(selected.length===3)break;
    }
    const ordered=selected.concat(items.filter(row=>!selected.includes(row)));
    function appendCard(row){
      const card=el('details');
      const summary=el('summary');
      summary.append(el('small',(row.body.length?'Urban News brief':row.sources[0].name+' · Press headline')+' · '+clock(row.date)),el('strong',row.headline));
      card.append(summary);
      for(const paragraph of row.body)card.append(el('p',paragraph));
      for(const src of row.sources){
        const link=el('a','Source · '+src.name+' ↗');
        link.href=src.url;link.target='_blank';link.rel='noopener noreferrer';
        card.append(link);
      }
      list.append(card);
    }
    if(ordered.length){
      box.append(list);
      const more=el('button','');
      more.type='button';
      more.style.cssText='display:block;margin:14px auto 0;min-height:44px;border:1px solid #a10056;border-radius:24px;padding:8px 18px;background:white;color:#8c0050;cursor:pointer;font-weight:600';
      function expand(){
        const start=list.childElementCount;
        for(const row of ordered.slice(start,limit))appendCard(row);
        const left=ordered.length-list.childElementCount;
        more.hidden=!left;
        more.style.display=left?'block':'none';
        more.textContent='More headlines ('+left+')';
        if(start)list.children[start]?.querySelector('summary')?.focus({preventScroll:true});
      }
      more.onclick=()=>{limit+=9;expand()};
      box.append(more);
      expand();
    }
    if(!regional&&data.chart.length){
      const chart=el('details');
      chart.className='wire-chart';
      chart.append(el('summary',data.chart[0].title));
      for(const song of data.chart.slice(1))chart.append(el('p',song.title));
      chart.append(el('small','Apple Music · '+clock(data.chart[0].observedAt)+' EAT'));
      box.append(chart);
    }
    if(!selected.length&&(regional||!data.chart.length)){old?.remove();return}

    last=data.checked;
    if(old)old.replaceWith(box);else target.after(box);
  }
  async function poll(){
    if(document.hidden)return;
    separateArchive();
    const target=anchor();
    if(!target||pending)return;
    if(waiting&&Date.now()<due&&document.querySelector('.urban-wire'))render(waiting,target);
    if(Date.now()<due&&route===location.pathname&&document.querySelector('.urban-wire'))return;
    if(Date.now()<due&&route===location.pathname&&last===0)return;
    pending=true;
    try{
      const res=await fetch('/api/site-data/news-wire',{credentials:'omit',signal:AbortSignal.timeout(10000)});
      if(!res.ok)throw Error();
      const data=await res.json();
      if(target.isConnected&&anchor()===target)render(data,target);
      due=Date.now()+295000;
    }catch{
      waiting=null;due=Date.now()+60000;
      route=location.pathname;
      if(Date.now()-last>3600000){last=0;document.querySelector('.urban-wire')?.remove()}
    }finally{pending=false}
  }
  window.setInterval(poll,15000);
  document.addEventListener('visibilitychange',poll);
  window.addEventListener('pageshow',poll);
  window.setTimeout(poll,1200);
})();
