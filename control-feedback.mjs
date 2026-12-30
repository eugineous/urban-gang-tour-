// Shared interaction feedback. Only actual application state indicates a wait.
export const feedback=`
:where(button,a[href],[role=button],summary,input[type=submit]){touch-action:manipulation;-webkit-tap-highlight-color:#c5006626}
:where(button,a[href],[role=button],summary,input[type=submit]):focus-visible{outline:3px solid #c70066;outline-offset:4px}
@media(prefers-reduced-motion:no-preference){
 :where(button,a[href],[role=button],summary,input[type=submit]):active:not(:disabled,[aria-disabled=true]){scale:.975;transition:scale .09s ease}
 :where(button,[role=button])[aria-busy=true]{cursor:progress;animation:tourWait 1s ease-in-out infinite alternate}
 :where(button[type=submit],form button:not([type]),button[aria-busy=true]):disabled:not([aria-disabled=true]){transition:opacity .15s}
 :where(button,[role=button],input[type=submit]):not(:disabled,[aria-disabled=true]){transition:scale .14s ease,filter .14s ease}
 :where(button,[role=button],summary):focus-visible{animation:tourFocus .35s ease-out}
 @keyframes tourFocus{from{outline-offset:0}to{outline-offset:4px}}
 @keyframes tourWait{to{opacity:.68}}
}
@media(hover:hover){:where(button,[role=button],summary):hover:not(:disabled,[aria-disabled=true]){cursor:pointer;filter:brightness(.96)}}
`;

// The same sheet reaches server-rendered pages and panels mounted during navigation.
export const pageFeedback=feedback+`
@media screen {
 :root{--tour-rose:#bd0062;--tour-halo:#de087219;--tour-ease:cubic-bezier(.2,.75,.25,1)}
 :is(.application-content,.cr-shell,main) :is(input:not([type=hidden]),textarea,select):focus-visible{
  outline:2px solid var(--tour-rose);outline-offset:2px;box-shadow:0 0 0 6px var(--tour-halo)
 }
 :is(input,textarea,select):user-invalid{outline:2px solid #b42318;outline-offset:2px}
 :is(button,a[href],[role=button],summary,[role=tab]):focus-visible{outline:3px solid var(--tour-rose);outline-offset:3px;box-shadow:0 0 0 3px white}
 :where(button,[role=button])[aria-busy=true]{cursor:progress}
 :is(.cr-loading,[class*="Commerce_loading__"]):not(:empty)::before{
  content:"";display:inline-block;width:.88em;height:.88em;margin-inline-end:.6em;vertical-align:-.12em;
  border:2px solid #d600702b;border-top-color:var(--tour-rose);border-radius:50%
 }
 :is([class*="TicketAccess_page__"],[class*="auth_shell__"],.cr-main){
  background-image:radial-gradient(ellipse 75% 260px at 100% 0,#f9017810,transparent),radial-gradient(ellipse 60% 300px at 0 0,#734ee410,transparent)
 }
 :is([class*="TicketAccess_panel__"],[class*="auth_panel__"],.cr-panel,.cr-system-card){
  box-shadow:0 1px 2px #26031906,0 9px 30px -16px #46083220
 }
 :is([class*="TicketAccess_panel__"],[class*="auth_panel__"],.cr-panel):focus-within{border-color:#cc126c55}
 .cr-shell .cr-topbar{box-shadow:0 4px 24px -12px #50003320}
 .cr-shell .cr-nav-button[aria-current=page],.cr-shell .cr-primary:not(:disabled),[class*="auth_formCard__"] [class*="auth_submit__"]:enabled{
  background:linear-gradient(110deg,#c50066,#a40062);color:white;box-shadow:0 5px 14px -6px #a4006269
 }
 .cr-page-head h1::before,:is([class*="gallery_sectionHead__"],[class*="EventDiscovery_sectionHeading__"],[class*="HomeFront_sectionHead__"]) h2::before{
  content:"";display:inline-block;width:.17em;height:.76em;margin-right:.34em;border-radius:1em;
  background:linear-gradient(#e70078,#ac0059);transform:skew(-10deg)
 }
 [role=status][data-kind=success]::before{
  content:"";display:inline-block;flex:none;width:.44em;height:.85em;margin:.16em .36em .24em .2em;
  border:solid currentColor;border-width:0 .17em .17em 0;transform:rotate(45deg)
 }
 :is(.desktop-nav,.cr-phone-dock) a[aria-current=page]{text-decoration:underline;text-underline-offset:.42em;text-decoration-color:#ed1684;text-decoration-thickness:2px}
 :is([class*="gallery_chip__"],[class*="EventDiscovery_chips__"] a,[role=tab])[aria-selected=true],
 :is([class*="gallery_chip__"],[class*="EventDiscovery_chips__"] a)[aria-current=page]{box-shadow:0 0 0 3px var(--tour-halo)}
}
@media screen and (prefers-reduced-motion:no-preference){
 @keyframes tourSpin{to{rotate:1turn}}
 @keyframes tourRise{from{opacity:.65;translate:0 7px}}
 @keyframes tourCheck{from{scale:.35;opacity:0}70%{scale:1.15}}
 @keyframes tourGlide{from{translate:0 12px;opacity:.78}to{translate:0;opacity:1}}
 :is(.cr-loading,[class*="Commerce_loading__"]):not(:empty)::before{animation:tourSpin .85s linear infinite}
 [role=status][data-kind=success]::before{animation:tourCheck .36s var(--tour-ease)}
 :is([role=alert],[role=status][data-kind],.cr-page-head,.cr-savebar,details[open]>:not(summary),[class*="TicketAccess_intro__"],[class*="auth_aside__"],[class*="EventDiscovery_intro__"],[class*="gallery_intro__"],[class*="ShopCatalogue_heroCopy__"],[class*="InfoPage_hero__"],[class*="BookingForm_booking__"] h1){
  animation:tourRise .3s var(--tour-ease)
 }
 :is(.inline-arrow,.menu-arrow,.cr-nav-icon,[class*="gallery_storyRing__"],[class*="gallery_card__"],[class*="Programmes_tile__"],[class*="InfoPage_linkCard__"],.cr-quick-row a){
  transition:translate .24s var(--tour-ease),box-shadow .24s ease
 }
 :is([class*="gallery_frameLink__"],[class*="HomeFront_albumPhoto__"],[class*="Programmes_photo__"]){overflow:clip}
 :is([class*="gallery_frameLink__"],[class*="HomeFront_albumPhoto__"],[class*="Programmes_photo__"]) img{transition:scale .48s var(--tour-ease)}
 :is([class*="gallery_frameLink__"],[class*="HomeFront_albumPhoto__"],[class*="Programmes_photo__"]):active img{scale:1.03}
 @media(hover:hover) and (pointer:fine){
  :is(a,button):hover :is(.inline-arrow,.menu-arrow,.cr-nav-icon){translate:3px 0}
  :is([class*="gallery_frameLink__"],[class*="HomeFront_albumPhoto__"],[class*="Programmes_photo__"]):hover img{scale:1.045}
  :is([class*="gallery_card__"],[class*="Programmes_tile__"],[class*="InfoPage_linkCard__"],.cr-quick-row a):hover{translate:0 -3px}
  a:hover [class*="gallery_storyRing__"]{translate:0 -2px;box-shadow:0 0 0 4px var(--tour-halo)}
 }
 @supports(animation-timeline:view()) and (animation-range:entry 0% entry 30%){
  :is([class*="gallery_sectionHead__"],[class*="HomeFront_sectionHead__"],[class*="TourExamples_stories__"],[class*="BookingForm_process__"],[class*="EventDiscovery_organizer__"]){
   animation:tourGlide linear both;animation-timeline:view();animation-range:entry 0% entry 35%
  }
 }
}
`;

// Decorative only. No form values, requests or app state are read or changed.
export const interactions=String.raw`(()=>{
 const reduce=matchMedia('(prefers-reduced-motion:reduce)');
 const running=new WeakMap();
 function highlight(el,color){
  if(!el?.animate||reduce.matches)return;
  running.get(el)?.cancel();
  const shadow=getComputedStyle(el).boxShadow;
  const base=shadow==='none'?'':', '+shadow;
  running.set(el,el.animate([
   {boxShadow:'0 0 0 1px '+color+base},
   {boxShadow:'0 0 0 7px transparent'+base}
  ],{duration:380,easing:'ease-out'}));
 }
 document.addEventListener('click',event=>{
  const el=event.target.closest?.('button,summary,a[href],[role=button],[role=tab],input[type=submit]');
  if(!el||el.closest(':disabled,[aria-disabled=true],[inert]')||reduce.matches)return;
  if(el.offsetHeight<=96)highlight(el,'rgba(221,0,112,.36)');
 },true);
 document.addEventListener('invalid',event=>{
  if(event.target.matches?.('input,textarea,select'))highlight(event.target,'rgba(184,35,24,.45)');
 },true);
})();`;
