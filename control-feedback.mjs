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
