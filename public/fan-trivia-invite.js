(() => {
  const key = 'ugt-fan-trivia-invite';
  if (location.pathname !== '/') return;
  const deadline = Date.now() + 60_000;
  const blockingPanels = 'dialog[open],[aria-modal=true],[data-privacy-preferences],[data-membership-prompt],[data-install-banner],#push-panel,[data-notifications] [data-notification],.current-state[role=alert]';
  function show() {
    if (document.querySelector('[data-tour-stage]') || location.pathname !== '/' || Date.now() > deadline) return;
    const busy = document.hidden || document.activeElement?.closest('form') ||
      Array.from(document.querySelectorAll(blockingPanels)).some(panel =>
        panel.getClientRects().length > 0 && getComputedStyle(panel).visibility !== 'hidden');
    if (busy) {
      // Give the active prompt or form time to finish before offering trivia.
      setTimeout(show,1800);
      return;
    }
    try {
      const last = Number(localStorage.getItem(key) || 0);
      if (Date.now()-last < 7*86400_000) return;
      localStorage.setItem(key,String(Date.now()));
    } catch { return; }
    const invite = document.createElement('aside');
    invite.className = 'fan-trivia-invite';
    invite.setAttribute('aria-label','Fan trivia invitation');
    invite.innerHTML = '<strong>Today’s fan trivia</strong><p>One question at a time. Earn points as you play.</p><a class="trivia-primary" href="/play">Play now</a><button type="button" aria-label="Dismiss trivia invitation">×</button>';
    invite.querySelector('button').addEventListener('click',()=>invite.remove());
    document.body.append(invite);
  }
  setTimeout(show,6500);
})();
