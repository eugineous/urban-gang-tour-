/**
 * Release 7 app shell. People come for three jobs, in this order:
 *  1. read what is new and trending in entertainment news,
 *  2. find an event and buy or open tickets,
 *  3. shop merch.
 * Every surface leads with those jobs and pushes the rest (trust pages, legal,
 * seller and business links) one tap deeper instead of listing 30 links.
 *
 *  - Header (all widths): menu (phones/tablets), logo = Home, search (/search
 *    in every mode), cart (badge only when non-empty). Desktop adds the
 *    section links below, My tickets and the Get Tickets pill.
 *  - Bottom dock (phones only): News, Events, Home, Shop, Tickets. The header
 *    opens the drawer. With the newsroom off Gallery takes the News
 *    slot. Hidden on checkout, pay, admin and other focused flows (DOCK_EXCLUDED).
 *  - Drawer: the primary sections (SITE_MENU_GROUPS), then the account rows
 *    (SITE_UTILITY_NAVIGATION + the Breaking News alerts entry), then a
 *    collapsed 'About & help' group (SITE_HELP_NAVIGATION).
 *  - Footer: accordion groups on phones, open columns on wider screens
 *    (FOOTER_NAVIGATION), plus the policy row.
 *
 * Pages dropped from the menus keep their URLs; see REMOVED_NAVIGATION.
 */
export type NavigationItem=[label:string,href:string];
export type NavigationGroup={title:string;items:NavigationItem[]};

/** Desktop header sections. The logo is Home, so Home is not repeated here. */
export const PRIMARY_NAVIGATION:NavigationItem[]=[['News','/news'],['Events','/events'],['Shop','/shop'],['Gallery','/gallery'],['Book Us','/apply']];
/**
 * Drawer sections, in the order people need them. The first item of each group
 * is the section itself; the rest are one-tap shortcuts into it (news editions
 * and Trending, event types, videos). Shortcuts that only exist while the
 * Urban News newsroom is on are listed in NEWSROOM_ONLY.
 */
export const PROGRAMME_NAVIGATION:NavigationItem[]=[
 ['Experiences','/experiences'],['Impact','/impact'],['Media','/media'],['Partnerships','/partnerships'],['Our work','/our-work'],
];
export const SITE_MENU_GROUPS:NavigationGroup[]=[
 {title:'News',items:[['News','/news'],['East Africa','/news/east-africa'],['Global','/news/global'],['Trending','/news#trending']]},
 {title:'Events',items:[['Events','/events'],['Ticketed','/events?kind=ticketed'],['School shows','/events?kind=school'],['Past events','/events?period=past']]},
 {title:'Gallery & videos',items:[['Gallery','/gallery'],['Watch','/watch']]},
 {title:'Shop',items:[['Shop','/shop']]},
 {title:'Book Us',items:[['Book Us','/apply']]},
];
/** Edition shortcuts that 404 (or have no anchor) when the newsroom is switched off. */
export const NEWSROOM_ONLY:ReadonlySet<string>=new Set(['/news/east-africa','/news/global','/news#trending']);
/** The drawer sections for the current mode, without newsroom-only shortcuts when news is off. */
export function menuGroupsFor(newsMode:boolean):NavigationGroup[]{
 return newsMode?SITE_MENU_GROUPS:SITE_MENU_GROUPS.map(group=>({...group,items:group.items.filter(([,href])=>!NEWSROOM_ONLY.has(href))}));
}
/** Drawer account rows (the alerts entry renders beside them once push is configured). */
export const SITE_UTILITY_NAVIGATION:NavigationItem[]=[['My tickets','/my-tickets'],['Track merch order','/orders/track']];
/** Drawer 'About & help': collapsed by default; trust and legal pages stay one tap away. */
export const SITE_HELP_NAVIGATION:NavigationItem[]=[['About','/about'],['Contact','/contact-us'],['Advertise','/advertise'],['Partners','/partners'],['Sell tickets','/organizer/signup'],['Organizer sign-in','/organizer/login'],['Support','/support'],['Editorial policy','/editorial-policy'],['Corrections','/corrections'],['Ownership','/ownership'],['Privacy','/privacy-policy'],['Terms','/terms']];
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
// The booking invitation is the only /apply action in the footer.
export const FOOTER_NAVIGATION:NavigationGroup[]=[
 {title:'Explore',items:[...PROGRAMME_NAVIGATION,['Events','/events'],['Shop','/shop'],['Gallery','/gallery'],['Watch','/watch'],['About','/about'],['Partners','/partners'],['Sell tickets','/organizer/signup'],['Organizer sign-in','/organizer/login']]},
 {title:'Urban News',items:[['News','/news'],['Breaking news alerts','/settings/notifications'],['Email updates','/settings/notifications#alerts-email'],['Editorial policy','/editorial-policy'],['Corrections','/corrections'],['Ownership','/ownership'],['Advertise','/advertise']]},
 {title:'Help',items:[['My tickets','/my-tickets'],['Track merch order','/orders/track'],['Ticket and order support','/support'],['FAQ','/faq'],['Contact','/contact-us'],['Get the app','/app'],['Accessibility','/accessibility']]},
];
/** The policy row under the footer columns, always visible. */
export const FOOTER_POLICIES:NavigationItem[]=[['Privacy','/privacy-policy'],['Cookies','/cookie-policy'],['Terms','/terms'],['Refunds','/refund-policy']];
/** The newsroom trust pages, in footer order (each must stay in FOOTER_NAVIGATION). */
export const NEWSROOM_TRUST_PAGES=['/about','/contact-us','/editorial-policy','/corrections','/ownership'] as const;
/**
 * Links taken out of the header, menu and footer. Every URL still resolves;
 * each is reachable from the page named in `reachableFrom`.
 */
export const REMOVED_NAVIGATION=[
 {label:'Our work',href:'/portfolio',reason:'Duplicate: past events are listed on /events and their photos on /gallery.',reachableFrom:'/partners'},
 {label:'Clients',href:'/clients',reason:'Duplicate: a logo wall that repeats the partner and past-work pages.',reachableFrom:'/partners'},
 {label:'Book',href:'/book',reason:'Duplicate: "Book Us" (/apply) offers the booking form and the contact message in one place.',reachableFrom:'/apply'},
 {label:'Vendors & partners',href:'/vendors',reason:'Duplicate entry for sellers: "Sell tickets" (/organizer/signup) is the seller journey.',reachableFrom:'/partners'},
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
