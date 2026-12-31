// Legacy admin is a single browser-side application. No app-router APIs are used
// beyond LanguageProvider's pathname check.
export const usePathname=()=>window.location.pathname;
