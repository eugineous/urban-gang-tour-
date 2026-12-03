const STORAGE_KEY = 'ugt-update-dismissed-v1';
let dismissedRelease:string|null = null;

/** Stores only a public release identifier in this tab, never form or account data. */
export function dismissUpdate(release:string|null) {
  if (!release) return;
  dismissedRelease = release;
  try {sessionStorage.setItem(STORAGE_KEY, release);} catch {/* Current-page dismissal still works when storage is denied. */}
}

export function updateWasDismissed(release:string|null) {
  if (!release) return false;
  try {if (sessionStorage.getItem(STORAGE_KEY) === release) return true;} catch {/* Fall back to this document's memory. */}
  return dismissedRelease === release;
}

// The install banner's "Not now" lasts 14 days on this device. Only a date is
// stored. When storage is denied the dismissal holds for this document.
const INSTALL_KEY = 'ugt-install-snooze-until';
export const INSTALL_SNOOZE_MS = 14 * 86_400_000;
let installSnoozedUntil = 0;

export function dismissInstallBanner(now = Date.now()) {
  installSnoozedUntil = now + INSTALL_SNOOZE_MS;
  try {localStorage.setItem(INSTALL_KEY, String(installSnoozedUntil));} catch {/* This document still remembers. */}
}

export function installBannerDismissed(now = Date.now()) {
  let stored = 0;
  try {stored = Number(localStorage.getItem(INSTALL_KEY)) || 0;} catch {/* Fall back to this document's memory. */}
  return Math.max(stored, installSnoozedUntil) > now;
}

/** Test helper. */
export function resetInstallDismissal() {installSnoozedUntil = 0;}
