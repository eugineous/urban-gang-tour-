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
    '/book':['My tickets','/my-tickets'],
    '/apply':['Start enquiry','#booking-enquiry'],
    '/shop':['View cart','/cart'],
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
        el.decoding='async';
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
          if(seen.has(post?.code)||post?.published!==true||post.audience!=='general'||!/^[\w-]{4,32}$/.test(post.code))continue;
          if(!Array.isArray(post.assets)||!post.assets.some(file=>media(file?.id)&&['video','photograph'].includes(file.kind)))continue;
          // Keep the archive as source records; create media elements only
          // for the four posts requested by this visitor.
          seen.add(post.code);items.push(post)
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
      const conserveMedia=()=>navigator.connection?.saveData||matchMedia('(pointer:coarse)').matches||
        (typeof navigator.deviceMemory==='number'&&navigator.deviceMemory<=4)||matchMedia('(prefers-reduced-motion: reduce)').matches;
      // One observer per feed, not one observer per page of posts.
      const observer=new IntersectionObserver(entries=>{
          for(const entry of entries){
            const film=entry.target;
            if(!film.isConnected){observer.disconnect();break}
            if(entry.intersectionRatio<.6){
              if(!film.paused)film.dataset.resume='true';
              film.pause();
            }
            else if(!conserveMedia()&&film.muted&&(!film.currentTime||film.dataset.resume)){
              delete film.dataset.resume;
              film.play().catch(()=>{});
            }
          }
        },{threshold:.6});
      const append=()=>{
        more.remove();
        const batch=items.splice(0,4).map(card).filter(Boolean);
        feed.append(...batch);
        if(items.length)feed.append(more);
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
    if(home&&!home.querySelector('#social-feed')){
      attachFeed(home);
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
  // Compatibility for the retained commerce renderer. Missing prices must
  // never read as zero. Never change basket data, active quotes or receipts.
  const cartPreviews={"ugt-oversized-tee":["Urban Gang Tour Oversized Tee",["black","white","royal-blue","hot-pink","lime-green","purple","cream","red","charcoal","yellow","orange"]],"ugt-hoodie":["Urban Gang Tour Pullover Hoodie",["black","cream","charcoal"]],"ugt-crewneck":["Urban Gang Tour Crewneck",["black","cream","charcoal"]],"ugt-baby-tee":["Urban Gang Tour Baby Tee",["black","white","cream"]],"ugt-jersey":["Urban Gang Tour Performance Jersey",["black","white","royal-blue"]],"ugt-snapback":["Urban Gang Tour Snapback",["black","white"]],"ugt-bucket-hat":["Urban Gang Tour Bucket Hat",["black","cream"]],"ugt-beanie":["Urban Gang Tour Cuffed Beanie",["black","cream","charcoal"]],"ugt-tote":["Urban Gang Tour Canvas Tote",["black","cream"]],"ugt-crossbody":["Urban Gang Tour Crossbody Bag",["black","royal-blue"]],"ugt-gym-sack":["Urban Gang Tour Drawstring Sack",["black","white"]],"ugt-lanyard":["Urban Gang Tour Lanyard",["black","royal-blue"]],"ugt-wristbands":["Urban Gang Tour Wristband Duo",["black-white","magenta-charcoal"]],"ugt-stickers":["Urban Gang Tour Sticker Sheet",["official-logo","magenta-edition"]],"ugt-bottle":["Urban Gang Tour 500 ml Bottle",["black","white"]],"ugt-pin-badge":["Urban Gang Tour Pin Badge",["official-logo","magenta-edition"]],"ugt-keychain":["Urban Gang Tour Acrylic Keychain",["clear-acrylic","smoke-acrylic"]],"ugt-photocards":["Urban Gang Tour Founders Photocard Pack",["founders-pack","magenta-edition"]],"ugt-poster":["Urban Gang Tour A3 Art Poster",["official-logo","magenta-edition"]],"ugt-bandana":["Urban Gang Tour Bandana",["black","cream"]],"ugt-bookmark":["Urban Gang Tour Bookmark",["official-logo","magenta-edition"]],"ugt-notepad":["Urban Gang Tour A6 Pocket Notepad",["official-logo","magenta-edition"]],"ugt-hand-fan":["Urban Gang Tour Paddle Fan",["official-logo","cream-magenta"]],"i-love-eugine-micah-hoodie":["I Love Eugine Micah Hoodie",["black","cream","royal-blue"]],"i-love-eugine-micah-t-shirt":["I Love Eugine Micah T-shirt",["black","cream","royal-blue"]],"i-love-eugine-micah-banner":["I Love Eugine Micah Banner",["black","cream","royal-blue"]],"i-love-lucy-ogunde-hoodie":["I Love Lucy Ogunde Hoodie",["black","cream","magenta"]],"i-love-lucy-ogunde-t-shirt":["I Love Lucy Ogunde T-shirt",["black","cream","magenta"]],"i-love-lucy-ogunde-banner":["I Love Lucy Ogunde Banner",["black","cream","magenta"]],"urban-gang-tour-handheld-flag":["Urban Gang Tour Handheld Flag",["black","cream","magenta"]],"urban-gang-tour-large-flag":["Urban Gang Tour Large Flag",["black","cream","magenta"]],"urban-gang-tour-rally-pennant":["Urban Gang Tour Rally Pennant",["black","cream","magenta"]],"i-love-eugine-micah-handheld-flag":["I Love Eugine Micah Handheld Flag",["black","cream","royal-blue"]],"i-love-eugine-micah-large-flag":["I Love Eugine Micah Large Flag",["black","cream","royal-blue"]],"i-love-eugine-micah-rally-pennant":["I Love Eugine Micah Rally Pennant",["black","cream","royal-blue"]],"i-love-lucy-ogunde-handheld-flag":["I Love Lucy Ogunde Handheld Flag",["black","cream","magenta"]],"i-love-lucy-ogunde-large-flag":["I Love Lucy Ogunde Large Flag",["black","cream","magenta"]],"i-love-lucy-ogunde-rally-pennant":["I Love Lucy Ogunde Rally Pennant",["black","cream","magenta"]]};
  // Retained checkout bundles show a closed-sales message even on a network error.
  // Match only catalogue failures. Payment errors and saved-order links stay intact.
  const ticketFailures=new Map([
  [
    "We could not load the live catalogue. Try again.",
    "We couldn’t check ticket availability."
  ],
  [
    "Hatukuweza kupakia orodha ya sasa. Jaribu tena.",
    "Hatukuweza kuthibitisha upatikanaji wa tiketi."
  ],
  [
    "Impossible de charger le catalogue actuel. Réessayez.",
    "Impossible de vérifier la disponibilité des billets."
  ],
  [
    "无法加载当前目录。请重试。",
    "暂时无法查询余票。"
  ],
  [
    "Не удалось загрузить актуальный каталог. Повторите.",
    "Не удалось проверить наличие билетов."
  ],
  [
    "No pudimos cargar el catálogo actual. Inténtalo de nuevo.",
    "No pudimos comprobar la disponibilidad de entradas."
  ]
]);
  function ticketLookup(main){
    const section=main.querySelector('section[class*="GuidedCheckout_checkoutPage__"]');
    if(!section)return;
    const alert=section.querySelector(':scope > .modern-alert[role="alert"]:has(button)');
    const label=new URLSearchParams(location.search).get('event')&&alert&&
      ticketFailures.get([...alert.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim());
    section.toggleAttribute('data-ticket-lookup-failed',!!label);
    const previous=section.querySelector('.tour-ticket-status');
    if(!label){previous?.remove();return}
    if(previous?.textContent===label)return;
    previous?.remove();
    alert.prepend(make('strong',label,'tour-ticket-status'));
  }
  function showPendingPrices(main){
    const list=main.querySelector('[class*="Commerce_cartItems__"]');
    if(!list||list.hasAttribute('data-catalogue-aware'))return;
    const lines=[...list.querySelectorAll('article[class*="Commerce_cartLine__"]')];
    const missing=lines.filter(line=>line.querySelector('[class*="Commerce_imageEmpty__"]')&&!line.querySelector('h2 a'));
    const grid=list.parentElement;
    const alert=main.querySelector('.modern-alert[role=alert] button');
    const loading=main.querySelector('[class*="Commerce_loading__"]');
    const pending=Boolean((alert||loading)&&missing.length);
    grid.toggleAttribute('data-price-pending',pending);
    for(const line of lines){
      const active=pending&&missing.includes(line);
      if(!active){
        line.removeAttribute('data-saved-design');
        line.querySelectorAll('.tour-cart-name,.tour-cart-photo,.tour-cart-variant').forEach(el=>el.remove());
        continue;
      }
      if(line.hasAttribute('data-saved-design'))continue;
      const tile=line.querySelector('a[href^="/shop/"]');
      if(!tile)continue;
      const id=tile.getAttribute('href').slice(6);
      const item=Object.hasOwn(cartPreviews,id)?cartPreviews[id]:null;
      const name=item?.[0]||'Saved item';
      const variant=line.querySelector('p:first-of-type span')?.textContent.replace(/\s*·\s*$/,'')||'';
      const colour=variant.split(' / ')[0].toLowerCase().replace(/[^a-z0-9]+/g,'-');
      const selected=colour||item?.[1][0];
      if(item&&item[1].includes(selected)){
        const img=make('img','','tour-cart-photo');
        img.src='/merch/official/'+id.replace(/^ugt-/,'')+'/'+selected+'.webp';
        img.alt=name;
        img.onerror=()=>img.remove();
        tile.append(img);
      }
      const heading=line.querySelector('h2');
      if(!heading)continue;
      heading.after(make('h2',name,'tour-cart-name'),make('p',variant,'tour-cart-variant'));
      line.dataset.savedDesign='';
    }
    const summary=grid.querySelector('aside[class*="Commerce_summary__"]');
    const note=summary?.querySelector('.tour-pending-price');
    if(!pending)note?.remove();
    else if(summary&&!note){
      const messages={
        "en": "Your items are saved. Check prices and availability before paying.",
        "sw": "Bidhaa zako zimehifadhiwa. Hakikisha bei na upatikanaji kabla ya kulipa.",
        "fr": "Vos articles sont enregistrés. Vérifiez le prix et la disponibilité avant de payer.",
        "zh": "商品已保存。付款前请确认价格和库存。",
        "ru": "Товары сохранены. Проверьте цены и наличие перед оплатой.",
        "es": "Artículos guardados. Comprueba los precios y la disponibilidad antes de pagar."
};
      const status=make('p',messages[document.documentElement.lang.split('-')[0]]||messages.en,'tour-pending-price');
      status.setAttribute('role','status');
      summary.prepend(status);
    }
  }
  // Filter only the albums already approved for the public page. No query
  // leaves the device, and an unavailable database cannot hide these albums.
  function albumTools(main){
    const tabs=main.querySelector('ul[aria-label="Gallery views"]');
    if(!tabs)return;
    const old=main.querySelector('.tour-albums-find');
    if(old?.dataset.view===location.search)return;
    old?.remove();
    const sections=[...main.querySelectorAll('section[aria-labelledby^="gallery-photos-"]')];
    const groups=sections.map(section=>({
      section,title:section.querySelector('h2')?.textContent.trim(),
      cards:[...section.querySelectorAll('.ugt-gallery-collections a[href^="/gallery/"]')]
    })).filter(g=>g.title&&g.cards.length);
    const box=make('div','','tour-albums-find');
    box.dataset.view=location.search;
    if(!groups.length){
      if(!new URLSearchParams(location.search).has('type')){
        box.append(link('Find your school or campus →','/gallery?type=photos#find-albums'));
        tabs.after(box);
      }
      return;
    }
    box.id='find-albums';
    const field=make('input'), label=make('label','Find an album');
    field.type='search';field.placeholder='School, campus, event or year';
    field.autocomplete='off';field.maxLength=100;
    label.append(field);
    const filters=make('div'),status=make('span'),reset=make('button','Clear filters');
    status.setAttribute('role','status');
    reset.type='button';
    let current=null;
    const normalize=value=>value.normalize('NFKC').toLowerCase().trim();
    const buttons=[null,...groups].map(group=>{
      const button=make('button',group?.title||'All');
      button.type='button';
      button.onclick=()=>{current=group;filter()};
      filters.append(button);
      return button;
    });
    function filter(){
      const terms=normalize(field.value).split(/\s+/);
      let count=0;
      for(const group of groups){
        let shown=0;
        for(const a of group.cards){
          const text=normalize([group.title,a.innerText||a.textContent,a.pathname.replace(/[-/]/g,' ')].join(' '));
          const match=(!current||current===group)&&terms.every(term=>text.includes(term));
          a.hidden=!match;
          if(match)shown++;
        }
        group.section.hidden=!shown;
        count+=shown;
      }
      buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===groups.indexOf(current)+1)));
      status.textContent=count?count+(count===1?' album':' albums'):'No albums match. Try a shorter name.';
      reset.hidden=!current&&!field.value;
    }
    reset.onclick=()=>{current=null;field.value='';filter();field.focus()};
    field.oninput=filter;
    box.append(label,filters,status,reset);
    tabs.after(box);
    filter();
    if(location.hash==='#find-albums')box.scrollIntoView({block:'start'});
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
  // Keep both React forms mounted so switching intent never discards a draft.
  function contactPaths(main){
    const pitch=main.querySelector('.booking2-pitch');
    const direct=pitch?.querySelector('form.contact-compose')?.closest('details');
    const booking=main.querySelector('#booking-enquiry');
    if(!direct||!booking||pitch.parentElement!==booking.parentElement)return;
    const section=pitch.parentElement;
    const url=new URL(location.href);
    const intent=url.searchParams.get('type');
    const specific=(intent&&intent!=='general')||url.searchParams.has('programme')||url.searchParams.has('role');
    const message=url.hash==='#direct-enquiry'||(!url.hash&&intent==='general'&&!specific);
    const plan=!message&&(url.hash==='#booking-enquiry'||specific||url.pathname==='/apply'||booking.querySelector('.booking-confirmation'));
    const mode=plan?'booking':message?'message':'choose';
    if(!pitch.querySelector('.tour-plan')){
      direct.classList.add('tour-message');
      const start=link('Plan an event','#booking-enquiry');
      start.className='tour-plan';
      start.setAttribute('aria-controls','booking-enquiry');
      const arrow=make('span','');
      arrow.setAttribute('aria-hidden','true');
      start.append(arrow);
      direct.after(start);
      const back=link('Send a general enquiry','#direct-enquiry');
      back.className='tour-general';
      direct.before(back);
      direct.addEventListener('toggle',()=>{
        if(!direct.open&&location.hash==='#direct-enquiry'){
          history.replaceState(history.state,'',location.pathname+location.search);
          schedule();
        }
      });
    }
    if(section.dataset.contactPath!==mode){
      section.dataset.contactPath=mode;
      if(plan)direct.open=false;
      if(message){
        direct.open=true;
        direct.querySelector('summary')?.focus();
      }
      if(plan&&url.hash==='#booking-enquiry')booking.scrollIntoView({block:'start'});
    }
    const form=direct.querySelector('form');
    const problem=form.querySelector('[role=alert]');
    if(problem&&!problem.querySelector('.tour-email-copy')){
      const copy=make('button','Copy message for email','tour-email-copy');
      copy.type='button';
      copy.onclick=async()=>{
        const body=['name','email','subject','message'].map(k=>form.elements.namedItem(k)?.value?.trim()).filter(Boolean).join('\n');
        if(!body)return;
        try{
          await navigator.clipboard.writeText(body);
          if(copy.isConnected)copy.textContent='Copied · Email admin@urbangangtour.co.ke';
        }catch{
          const text=form.elements.namedItem('message');
          text?.focus();text?.select();
          copy.textContent='Select Copy, then email admin@urbangangtour.co.ke';
        }
      };
      problem.append(copy);
    }
  }
  addEventListener('hashchange',schedule);
  addEventListener('popstate',schedule);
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
    if(path==='/gallery')albumTools(main);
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
      contactPaths(main);
      if(form&&!form.querySelector('.tour-assist'))enquiry(form);
    }
    if(path==='/checkout')ticketLookup(main);
    if(path==='/cart'||path==='/checkout')showPendingPrices(main);
    if(path==='/shop'){
      const alert=main.querySelector('.modern-alert[role=alert]');
      const hero=main.querySelector('[class*="ShopCatalogue_hero__"]');
      const actions=hero?.querySelector('[class*="ShopCatalogue_heroActions__"]');
      const offline=!!alert?.querySelector('button')&&alert.textContent.includes('live catalogue');
      if(hero&&actions){
        hero.toggleAttribute('data-preview-only',offline);
        const preview=actions.querySelector('.tour-browse');
        if(offline&&!preview)actions.prepend(Object.assign(link('View designs','/shop/lookbook'),{className:'tour-browse'}));
        if(!offline)preview?.remove();
      }
      if(offline&&!alert.querySelector('.tour-assist')){
        const help=make('div','','tour-assist');
        help.append(
          link('Ask about merchandise',subject('Merchandise availability')));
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
    if(location.pathname==='/'||/^\/(events|gallery|book|apply|contact-us|contact|shop|checkout|cart)\/?$/.test(location.pathname))schedule();
  });
  observer.observe(document.body,{childList:true,subtree:true});
  schedule();
  });
})();
