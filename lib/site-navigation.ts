/**
 * Release 2 menu: short, plain labels for the five public journeys (news,
 * events, shop, photos, booking). Pages dropped from the menus keep their URLs;
 * see REMOVED_NAVIGATION for what moved out of the menus and why.
 */
export const PRIMARY_NAVIGATION=[['Home','/'],['News','/news'],['Events','/events'],['Shop','/shop'],['Gallery','/gallery'],['Book Us','/apply']];
/** Second menu group: genuine pages that are useful but not primary journeys. */
export const SECONDARY_NAVIGATION=[['Watch','/watch'],['About','/about'],['Partners','/partners'],['Search','/search']];
export const SITE_MENU_GROUPS=[
 {title:'Explore',items:PRIMARY_NAVIGATION},
 {title:'More',items:SECONDARY_NAVIGATION},
];
export const SITE_UTILITY_NAVIGATION=[['My tickets','/my-tickets']];
/** Release 3 desktop header call to action: the magenta 'Get Tickets' pill. */
export const HEADER_CTA={label:'Get Tickets',href:'/events'} as const;
/**
 * Routes where the first-visit onboarding never opens: payment, ticket
 * documents, the gate scanner, the private dashboards and every cart, account,
 * booking and order-tracking flow (AppShell's transaction routes plus /apply).
 */
export const ONBOARDING_EXCLUDED=/^\/(admin|checkout|pay|verify|tickets|t|receipt|organizer|offline|cart|account|my-tickets|book|orders|apply)(\/|$)/;
/**
 * Footer columns share the same real destinations, rather than a wrapped link wall.
 * Release 6: the newsroom trust pages Google News looks for (About, Contact,
 * Editorial policy, Corrections, Ownership) are all one click from every page.
 * Advertise (/advertise) and Notifications (/settings/notifications, the push
 * alert settings) are here too: the header bell is hidden on phones, so the
 * footer is a phone reader's lasting route to change topics or turn alerts
 * off. /settings/notifications is noindex and stays out of the sitemap.
 */
export const FOOTER_NAVIGATION=[
 {title:'Explore',items:[['News','/news'],['Events','/events'],['Shop','/shop'],['Gallery','/gallery'],['Watch','/watch'],['About','/about'],['Partners','/partners'],['Advertise','/advertise']]},
 {title:'Help',items:[['My tickets','/my-tickets'],['Book Us','/apply'],['Contact','/contact-us'],['Editorial policy','/editorial-policy'],['Corrections','/corrections'],['Ownership','/ownership'],['Notifications','/settings/notifications'],['Sell tickets','/organizer/login'],['Get the app','/app'],['Accessibility','/accessibility']]},
];
/** The newsroom trust pages, in footer order (each must stay in FOOTER_NAVIGATION). */
export const NEWSROOM_TRUST_PAGES=['/about','/contact-us','/editorial-policy','/corrections','/ownership'] as const;
/**
 * Links taken out of the header, menu and footer in Release 2. Every URL still
 * resolves; each is reachable from the page named in `reachableFrom`.
 */
export const REMOVED_NAVIGATION=[
 {label:'Our work',href:'/portfolio',reason:'Duplicate: past events are listed on /events and their photos on /gallery.',reachableFrom:'/partners'},
 {label:'Clients',href:'/clients',reason:'Duplicate: a logo wall that repeats the partner and past-work pages.',reachableFrom:'/partners'},
 {label:'Book',href:'/book',reason:'Duplicate: "Book Us" (/apply) offers the booking form and the contact message in one place.',reachableFrom:'/apply'},
 {label:'Vendors & partners',href:'/vendors',reason:'Duplicate entry for sellers: "Sell tickets" (/organizer/login) is the seller journey.',reachableFrom:'/partners'},
 {label:'For you',href:'/for-you',reason:'Duplicate of the News front page with saved preferences.',reachableFrom:'/news'},
 {label:'Reading preferences',href:'/news-preferences',reason:'A settings page, not a destination; opened from the news pages.',reachableFrom:'/news'},
] as const;
/** Nested pages retain their section context; query filters are not new sections. */
export function isNavigationCurrent(path:string,href:string){
 const target=href.split(/[?#]/)[0];
 if(target==='/')return path==='/';
 if(target==='/apply')return ['/apply','/book','/contact-us'].some(route=>path===route||path.startsWith(route+'/'));
 return path===target||path.startsWith(target+'/');
}
