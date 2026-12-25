/** Shared public destinations. Ticket and order tools stay in reach. */
export type NavigationItem=[label:string,href:string];
export type NavigationGroup={title:string;items:NavigationItem[]};

export const PRIMARY_NAVIGATION:NavigationItem[]=[
 ['Home','/'],['Events','/events'],['Gallery','/gallery'],['Shop','/shop'],['About','/about'],['Contact','/book'],
];
export const PROGRAMME_NAVIGATION:NavigationItem[]=[
 ['Experiences','/experiences'],['Impact','/impact'],['Media','/media'],['Partnerships','/partnerships'],['Our work','/our-work'],
];
export const SITE_MENU_GROUPS:NavigationGroup[]=PRIMARY_NAVIGATION.map(item=>({title:item[0],items:[item]}));
export const NEWSROOM_ONLY:ReadonlySet<string>=new Set(['/news/east-africa','/news/global','/news#trending']);
export function menuGroupsFor(_newsMode:boolean):NavigationGroup[]{return SITE_MENU_GROUPS}
export const SITE_UTILITY_NAVIGATION:NavigationItem[]=[['My tickets','/my-tickets'],['Track an order','/orders/track'],['Account','/account']];
export const SITE_HELP_NAVIGATION:NavigationItem[]=[['FAQ','/faq'],['Sell tickets','/organizer/signup'],['Organiser sign-in','/organizer/login'],['Accessibility','/accessibility']];
/**
 * Desktop header call to action: the magenta 'Get Tickets' pill. It opens the
 * ticketed events filter so it never repeats the Events link beside it.
 */
export const HEADER_CTA={label:'Get Tickets',href:'/events?kind=ticketed'} as const;
/** Header search: site-wide search works with or without the newsroom. */
export const HEADER_SEARCH_HREF='/search';
/**
 * Routes where the first-visit onboarding never opens: payment, ticket
 * documents, the gate scanner, the private dashboards and every cart, account,
 * booking and order-tracking flow (AppShell's transaction routes plus /apply).
 */
export const ONBOARDING_EXCLUDED=/^\/(admin|checkout|pay|verify|tickets|t|receipt|organizer|offline|cart|account|my-tickets|support|corrections|accessibility|faq|book|orders|apply)(\/|$)/;
/** Focused flows where the phone dock never shows (payment, admin, ticket documents, the gate scanner). */
export const DOCK_EXCLUDED=/^\/(checkout|pay|admin|organizer|receipt|tickets|t|verify|reels)(\/|$)/;
// Entries stay in the server HTML, with disclosure buttons on narrow screens.
export const FOOTER_NAVIGATION:NavigationGroup[]=[
 {title:'Urban Gang Tour',items:PRIMARY_NAVIGATION.slice(1)},
 {title:'Organisers',items:[['Sell tickets','/organizer/signup'],['Organiser sign-in','/organizer/login']]},
 {title:'Help',items:[...SITE_UTILITY_NAVIGATION,['FAQ','/faq'],['Accessibility','/accessibility']]},
];
/** The policy row under the footer columns, always visible. */
export const FOOTER_POLICIES:NavigationItem[]=[['Privacy','/privacy-policy'],['Cookies','/cookie-policy'],['Terms','/terms'],['Refunds','/refund-policy']];
/** Historical references for archived editorial metadata. */
export const NEWSROOM_TRUST_PAGES=['/about','/contact-us','/editorial-policy','/corrections','/ownership'] as const;
/**
 * Links taken out of the header, menu and footer. Every URL still resolves;
 * each is reachable from the page named in `reachableFrom`.
 */
export const REMOVED_NAVIGATION=[
 {label:'Our work',href:'/portfolio',reason:'Duplicate: past events are listed on /events and their photos on /gallery.',reachableFrom:'/partners'},
 {label:'Clients',href:'/clients',reason:'Duplicate: a logo wall that repeats the partner and past-work pages.',reachableFrom:'/partners'},
 {label:'Vendors & partners',href:'/vendors',reason:'Duplicate entry for sellers: "Sell tickets" (/organizer/signup) is the seller journey.',reachableFrom:'/partners'},
 {label:'For you',href:'/for-you',reason:'Duplicate of the News front page with saved preferences.',reachableFrom:'/news'},
 {label:'Reading preferences',href:'/news-preferences',reason:'A settings page, not a destination; opened from the news pages.',reachableFrom:'/news'},
] as const;
/** Nested pages retain their section context; query filters are not new sections. */
export function isNavigationCurrent(path:string,href:string){
 const target=href.split(/[?#]/)[0];
 if(target==='/')return path==='/';
 if(target==='/apply'||target==='/book')return ['/apply','/book','/contact-us','/contact'].some(route=>path===route||path.startsWith(route+'/'));
 return path===target||path.startsWith(target+'/');
}
/**
 * aria-current for drawer links: 'page' on the exact page, 'true' inside the
 * section, nothing for filtered or anchored shortcuts (the path cannot tell
 * which filter is showing, so none claims to be current).
 */
export function menuCurrent(path:string,href:string):'page'|'true'|undefined{
 if(/[?#]/.test(href))return undefined;
 if(path===href)return 'page';
 // In the drawer Contact has its own row, so Book Us claims only its own path
 // (isNavigationCurrent folds /book and /contact-us into it for the desktop nav).
 if(href==='/apply')return path.startsWith('/apply/')?'true':undefined;
 return isNavigationCurrent(path,href)?'true':undefined;
}
