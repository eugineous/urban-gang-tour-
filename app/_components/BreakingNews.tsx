import BreakingNewsBar from './BreakingNewsBar';
import {readLiveBreaking} from '@/app/api/site-data/breaking/flag';

// The same keys BreakingNewsBar uses. A server component cannot read constants
// exported from a 'use client' module, so a test keeps the two in step.
export const DISMISS_STORAGE_KEY='ugt:breaking-dismissed';
export const DISMISS_COOKIE='ugt_brk_dismissed';

/**
 * Hides a flag this reader already dismissed before the bar paints, so the
 * dismissed bar never flashes and then collapses. The id is checked against
 * the same pattern the server enforces before it reaches the CSS selector.
 */
export const BREAKING_DISMISSED_BOOTSTRAP=`(function(){try{var d=null;try{d=localStorage.getItem(${JSON.stringify(DISMISS_STORAGE_KEY)})}catch(e){}if(!d){var m=document.cookie.match(/(?:^|;\\s*)${DISMISS_COOKIE}=([^;]+)/);if(m)d=decodeURIComponent(m[1])}if(d&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(d)){var s=document.createElement('style');s.textContent='[data-breaking-id="'+d+'"]{display:none!important}';document.head.appendChild(s)}}catch(e){}})();`;

/**
 * Server half of the BREAKING bar: reads the live flag during the server
 * render and hands it to the client bar, which keeps polling for updates and
 * hides itself at expiry. Mount it under the sticky header (from the root
 * layout, passed into AppShell as a node) — never the client bar on its own,
 * which would insert itself after first paint and shift the page.
 */
export default async function BreakingNews(){
  const flag=await readLiveBreaking();
  return <>
    {flag&&<script dangerouslySetInnerHTML={{__html:BREAKING_DISMISSED_BOOTSTRAP}}/>}
    <BreakingNewsBar initial={flag}/>
  </>;
}
