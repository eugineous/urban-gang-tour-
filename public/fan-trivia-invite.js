(() => {
  const key = 'ugt-fan-trivia-invite';
  if (location.pathname !== '/') return;
  function show() {
    if (document.hidden || document.activeElement?.closest('form') ||
        document.querySelector('dialog[open],[aria-modal=true],[data-privacy-preferences],[data-membership-prompt],.current-state[role=alert]')) return;
    try {
      const last = Number(localStorage.getItem(key) || 0);
      if (Date.now()-last < 7*86400_000) return;
      localStorage.setItem(key,String(Date.now()));
    } catch { return; }
    const invite = document.createElement('aside');
    invite.className = 'fan-trivia-invite';
    invite.setAttribute('aria-label','Fan trivia invitation');
    invite.innerHTML = '<strong>Today’s fan trivia</strong><p>Three questions. Earn up to 30 points.</p><a class="trivia-primary" href="/trivia">Play now</a><button type="button" aria-label="Dismiss trivia invitation">×</button>';
    invite.querySelector('button').addEventListener('click',()=>invite.remove());
    document.body.append(invite);
  }
  setTimeout(show,6500);
})();
