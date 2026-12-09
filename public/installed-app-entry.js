/* Runs before hydration on documents opened by an installed home-screen app. */
(() => {
  const supportsStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!supportsStandalone || window.__ugtInstalledEntry) return;
  window.__ugtInstalledEntry = true;
  const root = document.documentElement;
  const phone = () => (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches)
    && Math.min(screen.width, screen.height || screen.width) <= 600;
  let previousWidth = 0;
  function setViewport() {
    if (!phone()) return;
    root.dataset.ugtStandalonePhone = 'true';
    // iOS can resume an installed window carrying a previous desktop-width
    // viewport. Normalize its physical size without disabling pinch zoom.
    if ((window.visualViewport?.scale || 1) > 1.05 || document.activeElement?.matches('input,textarea,select,[contenteditable=true]')) return;
    const width = innerWidth;
    const landscape = screen.orientation?.type?.startsWith('landscape') || Math.abs(window.orientation || 0) === 90 ||
      (!screen.orientation?.type && window.orientation === undefined && matchMedia('(orientation: landscape)').matches);
    const deviceWidth = landscape ? Math.max(screen.width,screen.height) : Math.min(screen.width,screen.height || screen.width);
    if (width === previousWidth || !deviceWidth) return;
    previousWidth = width;
    if (width > 700 && width > deviceWidth * 1.1) {
      const zoom = Math.min(3,width/deviceWidth);
      root.dataset.phoneViewport = 'wide';
      root.style.setProperty('--ugt-phone-zoom',String(zoom));
      root.style.zoom = String(zoom);
    }
  }
  setViewport();
  addEventListener('resize',setViewport);
  addEventListener('orientationchange',()=>{previousWidth=0;requestAnimationFrame(setViewport)});

  // Compare the running document with the server's release even when the
  // restored page never got as far as initializing its service worker client.
  const documentRelease = document.querySelector('meta[name="ugt-app-release"]')?.content;
  if (!documentRelease) return;
  const protectedPath = /^\/(?:admin|organizer|account|my-tickets|verify|t|tickets|receipt|checkout|orders|pay|membership|cart|book|apply|contact|contact-us|corrections|newsletter)(?:\/|$)/;
  let dirty = false;
  const moved = event => {
    if (event.target instanceof Element && event.target.closest('form,[contenteditable=true]')) dirty = true;
  };
  document.addEventListener('input',moved,true);
  document.addEventListener('change',moved,true);
  const safe = () => !dirty && !protectedPath.test(location.pathname) && !document.hidden && navigator.onLine
    && !document.querySelector('dialog[open],[aria-modal=true],[data-ugt-overlay-open]')
    && !document.activeElement?.closest('form,input,textarea,select,[contenteditable=true]');
  const routeError = 'section.current-state[role=alert]:has(> .current-actions > button.button)';
  const publicLaunch = () => /^\/(?:app\/?)?$/.test(location.pathname);
  function recoverLaunchError() {
    if (!publicLaunch() || !safe() || (!window.__ugtStartupChunkFailed && !document.querySelector(routeError))) return false;
    try {
      const key = 'ugt-app-recovered:' + documentRelease;
      const last = sessionStorage.getItem(key);
      if (last !== null && Date.now() - Number(last) < 300_000) return false;
      sessionStorage.setItem(key,String(Date.now()));
      location.reload();
      return true;
    } catch { return false; }
  }
  // A restored page may show its error after React starts. Watch the launch
  // content briefly, then use normal foreground checks for future resumes.
  if (publicLaunch() && typeof MutationObserver === 'function') {
    const launchContent = document.querySelector('main');
    if (launchContent) {
      const watch = new MutationObserver(() => {
        if (recoverLaunchError()) watch.disconnect();
      });
      watch.observe(launchContent,{childList:true,subtree:true});
      setTimeout(() => watch.disconnect(),12000);
    }
  }
  document.addEventListener('click',event => {
    if (!publicLaunch() || !safe() || !(event.target instanceof Element) ||
        !event.target.closest(routeError + ' > .current-actions > button.button')) return;
    event.preventDefault();
    event.stopPropagation();
    location.reload();
  },true);
  let checking = false;
  let lastCheck = -Infinity;
  async function check() {
    setViewport();
    if (recoverLaunchError()) return;
    if (!safe() || checking || Date.now() - lastCheck < 2000) return;
    checking = true;
    lastCheck = Date.now();
    try {
      const response = await fetch('/_ugt/app-release',{cache:'no-store',credentials:'same-origin'});
      if (!response.ok) return;
      const {release} = await response.json();
      if (release === documentRelease || typeof release !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(release) || !safe()) return;
      if (sessionStorage.getItem('ugt-installed-refresh') === release) return;
      sessionStorage.setItem('ugt-installed-refresh',release);
      location.reload();
    } catch {
      // A failed version check stays online with the currently loaded page.
    } finally { checking = false; }
  }
  addEventListener('ugt-startup-chunk-failed',() => {
    if (publicLaunch()) setTimeout(check,500);
  });
  addEventListener('pageshow',check);
  addEventListener('focus',check);
  addEventListener('online',check);
  document.addEventListener('visibilitychange',check);
  void check();
})();
