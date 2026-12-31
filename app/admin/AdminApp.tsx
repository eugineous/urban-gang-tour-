"use client";
import {trafficSummary} from '@/lib/shared/traffic-summary';
import {ContactEmail,ContactPhone} from './ContactActions';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import ContentTab from './StoryDesk';
import StoryRecovery from './StoryRecovery';
import RefundRecorder from './RefundRecorder';
import {storyDraftContent} from '@/lib/story-draft';

import { useEffect, useState, useCallback,useRef } from "react";
import {CalendarBlank,House,BookOpen,SquaresFour,Ticket,type Icon} from "@phosphor-icons/react";
import dynamic from "next/dynamic";
import "./control-room.css";
import SystemPanel from "./SystemPanel";
import ConnectedTools from "./ConnectedTools";
import { downloadOrderReceipt } from '@/lib/client/print-order-receipt';
import {AdminNotice,useAdminNotice} from './AdminNotice';
import {verifiedRows,verifiedTrafficRows,verifiedSettingsResponse,applyRead,waiting,editSetting,canSaveSetting,sameSetting,type ReadResult,type SettingDraft} from './settings-guard';

// Urban Gang Control Room — real, database-backed admin.
// One responsive operations interface, matching the approved public design.

// UGT Ops Suite tools live in their own lazy chunks so this shell stays light.
const opsLoading = () => (
  <div className="cr-panel cr-loading" role="status">
    Loading tool…
  </div>
);
const Campaigns = dynamic(() => import('./Campaigns'), { ssr: false, loading: opsLoading });
const WebsiteStudio=dynamic(()=>import('./WebsiteStudio'),{ssr:false,loading:opsLoading});
const UrbanNewsDesk=dynamic(()=>import('./UrbanNewsDesk'),{ssr:false,loading:opsLoading});
const MagazineDesk=dynamic(()=>import('./MagazineDesk'),{ssr:false,loading:opsLoading});
const PerformancePanel=dynamic(()=>import("./PerformancePanel"),{ssr:false,loading:opsLoading});
const Budgeter = dynamic(() => import("./ops/Budgeter"), {
  ssr: false,
  loading: opsLoading,
});
const Invoices = dynamic(() => import("./ops/Invoices"), {
  ssr: false,
  loading: opsLoading,
});
const Payments = dynamic(() => import("./ops/Payments"), {
  ssr: false,
  loading: opsLoading,
});
const Contacts = dynamic(() => import("./ops/Contacts"), {
  ssr: false,
  loading: opsLoading,
});
const Suppliers = dynamic(() => import("./ops/Suppliers"), {
  ssr: false,
  loading: opsLoading,
});
const Payouts = dynamic(() => import("./ops/Payouts"), {
  ssr: false,
  loading: opsLoading,
});
const Expenses = dynamic(() => import("./ops/Expenses"), {
  ssr: false,
  loading: opsLoading,
});
const FlagshipPlanner = dynamic(() => import("./ops/FlagshipPlanner"), {ssr:false});
const Pipeline = dynamic(() => import("./ops/Pipeline"), {
  ssr: false,
  loading: opsLoading,
});
const Promos = dynamic(() => import("./ops/Promos"), {
  ssr: false,
  loading: opsLoading,
});
const Checklists = dynamic(() => import("./ops/Checklists"), {
  ssr: false,
  loading: opsLoading,
});
const Reviews = dynamic(() => import("./ops/Reviews"), {
  ssr: false,
  loading: opsLoading,
});
const Events = dynamic(() => import("./ops/Events"), {
  ssr: false,
  loading: opsLoading,
});
const EventOperations = dynamic(() => import("./ops/EventOperations"), {
  ssr: false,
  loading: opsLoading,
});
const Products = dynamic(() => import("./ops/Products"), {
  ssr: false,
  loading: opsLoading,
});
const Gallery = dynamic(() => import("./MediaDesk"), {
  ssr: false,
  loading: opsLoading,
});
const Marketplace = dynamic(() => import("./ops/Marketplace"), {
  ssr: false,
  loading: opsLoading,
});
const MerchDesk = dynamic(() => import("./ops/MerchDesk"), {
  ssr: false,
  loading: opsLoading,
});
const AdminAccounts = dynamic(() => import("./ops/AdminAccounts"), {
  ssr: false,
  loading: opsLoading,
});
const DocGen = dynamic(() => import("./docs/DocGen"), {
  ssr: false,
  loading: opsLoading,
});
const BookingsInbox = dynamic(() => import("./BookingsInbox"), {
  ssr: false,
  loading: opsLoading,
});
const GmailInbox = dynamic(() => import("./GmailInbox"), {
  ssr: false,
  loading: opsLoading,
});
const SecurityPanel = dynamic(() => import("./SecurityPanel"), {
  ssr: false,
  loading: opsLoading,
});
const SearchConsolePanel = dynamic(() => import("./SearchConsolePanel"), {
  ssr: false,
  loading: opsLoading,
});
const AdminSessions = dynamic(() => import("./AdminSessions"), {
  ssr: false,
  loading: opsLoading,
});

const C = { pink: "#E6218C", yellow: "#FFD400", cyan: "#21C7E6", ink: "#111" };
const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #d8d2d6",
  borderRadius: 14,
  boxShadow: "none",
  padding: 24,
  minWidth: 0,
};
const btn: React.CSSProperties = {
  background: C.yellow,
  color: "#111",
  fontWeight: 800,
  fontSize: 14,
  padding: "9px 14px",
  border: "1px solid #bdb4ba",
  borderRadius: 10,
  boxShadow: "none",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 44,
  lineHeight: 1.4,
};
const btnDark: React.CSSProperties = {
  ...btn,
  background: "#111",
  color: "#fff",
};
const inp: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid #bdb4ba",
  borderRadius: 10,
  fontSize: 16,
  minHeight: 48,
  fontFamily: "inherit",
  boxSizing: "border-box" as const,
};
const th: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  fontSize: 13,
  textTransform: "none",
  letterSpacing: ".05em",
  borderBottom: "2px solid #111",
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = {
  padding: "8px 10px",
  fontSize: 14,
  borderBottom: "1px solid #eee",
  verticalAlign: "top",
};

const TABS = [
  "Dashboard",
  "Inbox",
  "Bookings",
  "Orders",
  "Content",
  "Urban News",
  "Magazine",
  "Website",
  "Newsroom",
  "Comms",
  "Site & SEO",
  "People",
  "Traffic",
  "Admins",
  "Security",
  "Connected Tools",
  "System",
  "Sessions",
] as const;
const OPS_TABS = [
  "Events",
  "Event Operations",
  "Products",
  "Merch Desk",
  "Gallery",
  "Marketplace",
  "Budgeter",
  "Invoices",
  "Documents",
  "Payments",
  "Contacts",
  "Suppliers",
  "Payouts",
  "Expenses",
  "Pipeline",
  "Promos",
  "Campaigns",
  "Checklists",
  "Reviews",
] as const;
export type Tab = (typeof TABS)[number] | (typeof OPS_TABS)[number];
const RETIRED_TABS: readonly Tab[] = ["Content", "Urban News", "Newsroom", "Inbox"];
export const ALL_TABS: readonly Tab[] = [...TABS, ...OPS_TABS].filter(t => !RETIRED_TABS.includes(t));

export type NavItem = { tab: Tab; icon: string; label: string };
export type NavGroup = { label: string; items: NavItem[]; more: NavItem[] };

// Home sits above the groups. Each group leads with the owner's everyday
// modules (`items`); the rest of that area stays one tap away under "More"
// so nothing that existed before the redesign loses its entry point.
export const NAV_HOME: NavItem = { tab: "Dashboard", icon: "⌂", label: "Home" };
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Sell",
    items: [
      { tab: "Events", icon: "◉", label: "Events" },
      { tab: "Orders", icon: "▣", label: "Tickets" },
      { tab: "Payments", icon: "◈", label: "Payments" },
      { tab: "Promos", icon: "★", label: "Promos" },
    ],
    more: [
      { tab: "Bookings", icon: "◎", label: "Bookings" },
      { tab: "Event Operations", icon: "◍", label: "Event operations" },
      { tab: "Products", icon: "□", label: "Products" },
      { tab: "Merch Desk", icon: "◇", label: "Merch desk" },
      { tab: "Marketplace", icon: "▥", label: "Marketplace" },
      { tab: "Campaigns", icon: "✦", label: "Campaigns" },
    ],
  },
  {
    label: "Publish",
    items: [
      { tab: "Magazine", icon: "▥", label: "Magazine" },
      { tab: "Gallery", icon: "▧", label: "Media" },
      { tab: "Website", icon: "▦", label: "Website" },
    ],
    more: [
      { tab: "Comms", icon: "◒", label: "Comms" },
      { tab: "Site & SEO", icon: "⌕", label: "Site & SEO" },
      { tab: "Reviews", icon: "♥", label: "Reviews" },
    ],
  },
  {
    label: "Run",
    items: [
      { tab: "Documents", icon: "▱", label: "Documents" },
      { tab: "Contacts", icon: "◌", label: "Contacts" },
      { tab: "Suppliers", icon: "⊡", label: "Suppliers" },
      { tab: "Expenses", icon: "−", label: "Expenses" },
    ],
    more: [
      { tab: "Pipeline", icon: "↗", label: "Leads pipeline" },
      { tab: "Checklists", icon: "✓", label: "Checklists" },
      { tab: "Invoices", icon: "▤", label: "Invoices" },
      { tab: "Payouts", icon: "↑", label: "Payouts" },
      { tab: "Budgeter", icon: "≈", label: "Budget" },
    ],
  },
  {
    label: "Admin",
    items: [
      { tab: "Admins", icon: "♟", label: "Admins" },
      { tab: "Security", icon: "⌑", label: "Security" },
      { tab: "Sessions", icon: "◷", label: "Sessions" },
      { tab: "System", icon: "⚙", label: "System" },
    ],
    more: [
      { tab: "People", icon: "♙", label: "Audience" },
      { tab: "Traffic", icon: "▥", label: "Traffic" },
      { tab: "Connected Tools", icon: "↔", label: "Connected tools" },
    ],
  },
];

// Client-side visibility only: which links the drawer shows. A search shows
// every match flat; a group whose leading modules are all hidden for this
// account shows its visible "More" modules directly instead of an empty
// heading with a lone disclosure.
export function visibleNav(canSee: (tab: Tab) => boolean, query = ""): NavGroup[] {
  const needle = query.trim().toLowerCase();
  const matches = (item: NavItem) => !needle || `${item.label} ${item.tab}`.toLowerCase().includes(needle);
  return NAV_GROUPS.map((group) => {
    const items = group.items.filter((item) => canSee(item.tab) && matches(item));
    const more = group.more.filter((item) => canSee(item.tab) && matches(item));
    if (needle || !items.length) return { label: group.label, items: [...items, ...more], more: [] };
    return { label: group.label, items, more };
  }).filter((group) => group.items.length || group.more.length);
}

// Owner-only tabs. Their routes are super_admin-gated server-side
// (gmail, accounts, security, sessions, setup/backup, connected-tools);
// hiding them here only keeps a crew account from seeing dead controls.
const OWNER_TABS: readonly Tab[] = ["Inbox", "Admins", "Security", "Sessions", "System", "Connected Tools"];

// Client-side ONLY - this decides which tab buttons render, nothing more.
// The real security boundary is server-side: every route behind these tabs
// re-checks hasPerm()/isSuperAdmin() itself (see lib/server/session.ts and
// each app/api/admin/* route). A crew_admin who edits the DOM or replays a
// request directly still gets 401/403 from the server. Keep this map in
// sync with lib/server/admin-accounts.ts's MODULE_KEYS and the route-level
// perm mapping - it is not itself a source of truth.
const TAB_PERM: Partial<Record<Tab, string | string[]>> = {
  Inbox: "bookings",
  Bookings: "bookings",
  Orders: "orders",
  Content: "content",
  "Urban News": "content",
  Magazine: "content",
  Website: "site_seo",
  Newsroom: "newsroom",
  Comms: "comms",
  "Site & SEO": "site_seo",
  People: "people",
  Traffic: "traffic",
  Events: "events",
  "Event Operations": "events",
  Products: "products",
  "Merch Desk": "ops_merch",
  Gallery: "gallery",
  Marketplace: "marketplace",
  Budgeter: "ops_budgeter",
  Invoices: "ops_invoices",
  Documents: "documents",
  Payments: "ops_payments",
  Contacts: ["ops_contacts", "ops_school_contacts", "ops_talent_partners"],
  Suppliers: "ops_contacts",
  Payouts: "ops_payouts",
  Expenses: "ops_expenses",
  Pipeline: "ops_pipeline",
  Promos: "ops_promos",
  Campaigns: "ops_promos",
  Checklists: "ops_checklists",
  Reviews: "reviews",
};

export interface AdminSession {
  scope: "super_admin" | "crew_admin";
  perms: string[];
  email?: string;
}

// Client-side visibility only (see TAB_PERM's note above). Without a loaded
// session every scoped or owner tab stays hidden rather than flashing access
// the account may not actually have.
export function tabVisible(t: Tab, session: Pick<AdminSession, "scope" | "perms"> | null): boolean {
  if (RETIRED_TABS.includes(t)) return false;
  if (t === "Dashboard") return true;
  if (OWNER_TABS.includes(t)) return session?.scope === "super_admin";
  const perm = TAB_PERM[t];
  if (!perm) return true;
  if (!session) return false;
  const required = Array.isArray(perm) ? perm : [perm];
  return session.scope === "super_admin" || required.some((p) => session.perms.includes(p));
}

// A scoped teammate should land in the place where they can act immediately,
// rather than in a super-admin financial overview full of irrelevant cards.
export function startingTab(scope: AdminSession["scope"], perms: string[]): Tab {
  if (scope === "super_admin") return "Dashboard";
  const first: [string, Tab][] = [
    ["gallery", "Gallery"],
    ["content", "Magazine"],
    ["bookings", "Bookings"],
    ["events", "Event Operations"],
    ["products", "Products"],
    ["ops_merch", "Merch Desk"],
    ["ops_contacts", "Contacts"],
    ["ops_school_contacts", "Contacts"],
    ["ops_talent_partners", "Contacts"],
    ["documents", "Documents"],
  ];
  const session = {scope, perms};
  return first.find(([perm, tab]) => perms.includes(perm) && tabVisible(tab,session))?.[1] || ALL_TABS.find(tab => tab !== "Dashboard" && tabVisible(tab,session)) || "Dashboard";
}

export function resolveAdminTab(requested: string | null, session: Pick<AdminSession,"scope"|"perms">): Tab {
  const tab = requested as Tab | null;
  return tab && ALL_TABS.includes(tab) && tabVisible(tab,session) && tab !== "Dashboard" ? tab : startingTab(session.scope,session.perms);
}

async function api(path: string, opts?: RequestInit) {
  try {
    const r = await fetchWithTimeout(path, {
      headers: { "Content-Type": "application/json" },
      ...opts,
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  } catch {
    return { status: 0, data: { error: "Connection failed. Please try again." } };
  }
}

export default function AdminApp({
  googleClientId,
}: {
  googleClientId: string;
}) {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [directoryUnavailable, setDirectoryUnavailable] = useState(false);
  const [tab, setTabState] = useState<Tab>("Dashboard");
  const currentTab=useRef<Tab>(tab);
  useEffect(()=>{currentTab.current=tab;},[tab]);
  const [openedTools,setOpenedTools]=useState<Tab[]>([]);
  const setTab = (next: Tab) => {
    if (!session) return;
    if(next==="Inbox"&&session.scope==="super_admin"){window.location.assign("/admin/mail");return;}
    const target=resolveAdminTab(next,session);
    if(target==="Dashboard"&&session.scope==="super_admin"){window.location.assign("/admin");return;}
    setTabState(target);try{const url=new URL(window.location.href);if(url.searchParams.get("tab")!==target){url.searchParams.set("tab",target);history.pushState(null,"",url)}}catch{}
  };
  const [rows, setRows] = useState<any[]>([]);
  const [planningId,setPlanningId]=useState('');
  const [bookingRows,setBookingRows]=useState<any[]>([]);
  const [bookingRead,setBookingRead]=useState<"loading"|"ready"|"unavailable">("loading");
  const [orderRows,setOrderRows]=useState<any[]>([]);
  const orderVersion=useRef(0);
  const [orderRead,setOrderRead]=useState<"loading"|"ready"|"unavailable">("loading");
  const [ticketRead,setTicketRead]=useState<"loading"|"ready"|"unavailable">("loading");
  const [tierRead,setTierRead]=useState<"loading"|"ready"|"unavailable">("loading");
  const [deskRefresh,setDeskRefresh]=useState(0);
  const [bookingCursor,setBookingCursor]=useState<string|null>(null);
  const bookingVersion=useRef(0);
  const extendBookings=async (kind:'before'|'reference',value:string)=>{
    const version=bookingVersion.current;
    const {status,data}=await api('/api/admin/data?view=bookings&'+kind+'='+encodeURIComponent(value));
    if(version!==bookingVersion.current)return false;
    if(status===401)setAuthed(false);
    if(status!==200||!data.ok||!Array.isArray(data.rows))throw Error('unavailable');
    if(kind==='before')setBookingCursor(data.next||null);
    setBookingRows(current=>{
      const merged=new Map(current.map(row=>[row.id,row]));
      for(const row of data.rows)merged.set(row.id,row);
      return Array.from(merged.values());
    });
    return data.rows.length>0;
  };
  const [refundOrder,setRefundOrder]=useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [toast, say] = useAdminNotice();
  const [receiptPending,setReceiptPending]=useState('');
  const [receiptFallback,setReceiptFallback]=useState<{id:string;url:string}|null>(null);
  const [editPost, setEditPostState] = useState<any>(null);
  const setEditPost=useCallback((value:any)=>setEditPostState((current:any)=>{
    const next=typeof value==='function'?value(current):value;
    return next?{...next,date:next.date?String(next.date).slice(0,10):'',_draftId:next._draftId||crypto.randomUUID(),expectedVersion:Object.hasOwn(next,'expectedVersion')?next.expectedVersion:next.version||null}:null;
  }),[]);
  const [storyRefresh,setStoryRefresh]=useState(0);
  const onStoryListChanged=useCallback(()=>setStoryRefresh(current=>current+1),[]);
  const [protectedDraft,setProtectedDraft]=useState({id:'',fingerprint:''});
  const onStoryCopySaved=useCallback((id:string,fingerprint:string)=>setProtectedDraft(current=>current.id===id&&current.fingerprint===fingerprint?current:{id,fingerprint}),[]);
  let storyCopySaved=false;
  try{storyCopySaved=!!editPost&&protectedDraft.id===editPost._draftId&&protectedDraft.fingerprint===JSON.stringify(storyDraftContent(editPost))}catch{}
  const [storySaveError,setStorySaveError]=useState('');
  const savePending=useRef(false);
  const [loadError,setLoadError]=useState('');
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [seoPath, setSeoPath] = useState("/");
  const [setupInfo, setSetupInfo] = useState("");
  const [tix, setTix] = useState<Record<string, any[]>>({});
  const [eventTiers, setEventTiers] = useState<
    { id: string; name: string; tiers: string[] }[]
  >([]);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [probeError, setProbeError] = useState("");

  const canSee = useCallback((t: Tab): boolean => tabVisible(t, session), [session]);

  const load = useCallback(async (view: string) => {
    setBusy(true);
    setLoadError('');
    const version=view==='bookings'?++bookingVersion.current:view==='orders'?++orderVersion.current:0;
    if(view==='bookings')setBookingRead('loading');
    if(view==='orders')setOrderRead('loading');
    const { status, data } = await api(`/api/admin/data?view=${view}`);
    setBusy(false);
    if (status === 401) {
      setAuthed(false);
      return [];
    }
    if (status!==200||((view==='bookings'||view==='orders')&&data.ok!==true)||data.error||!Array.isArray(data.rows)) {
      if(view==='bookings'&&version===bookingVersion.current)setBookingRead('unavailable');
      if(view==='orders'&&version===orderVersion.current)setOrderRead('unavailable');
      setLoadError('This list could not be loaded. Try again; existing records have not been removed.');
      return [];
    }
    if(view==='bookings'&&version===bookingVersion.current){setBookingRows(data.rows);setBookingCursor(data.next||null);setBookingRead('ready')}
    if(view==='orders'&&version===orderVersion.current){setOrderRows(data.rows);setOrderRead('ready')}
    return data.rows || [];
  }, []);

  // initial auth probe - /api/admin/me is a lightweight role/perms check
  // (no ledger data in the response), used here and by the gate scanner
  // instead of pulling the full dashboard stats just to test "am I logged in".
  const probeSession = useCallback(async () => {
    setProbeError("");
    setAuthed(null);
    const { status, data } = await api("/api/admin/me");
    if (status === 401) {
      setSession(null);
      setAuthed(false);
      return;
    }
    if (status !== 200 || !data.ok || !["super_admin", "crew_admin"].includes(data.scope) || !Array.isArray(data.perms)) {
      setProbeError("Could not check your session. Please try again.");
      return;
    }
    const next: AdminSession = { scope: data.scope, perms: data.perms, ...(typeof data.email === "string" && data.email.length <= 320 ? { email: data.email } : {}) };
    setSession(next);
    const requested = new URLSearchParams(window.location.search || '').get("tab") as Tab | null;
    if(requested==="Inbox"&&next.scope==="super_admin"){window.location.replace("/admin/mail");return;}
    const target=resolveAdminTab(requested,next);
    if(target==="Dashboard"&&next.scope==="super_admin"&&requested){window.location.replace("/admin");return;}
    setTabState(target);
    if(requested!==target&&next.scope==="crew_admin"){const url=new URL(window.location.href);url.searchParams.set("tab",target);history.replaceState(null,"",url);}
    setAuthed(true);
  }, []);
  useEffect(() => {
    void probeSession();
  }, [probeSession]);
  useEffect(()=>{
    if(!authed){setOpenedTools([]);if(authed===false){setEditPost(null);setProtectedDraft({id:'',fingerprint:''});setStorySaveError('');setRows([]);bookingVersion.current++;setBookingCursor(null);setBookingRows([]);setPlanningId('');setSettings({});setTix({});setEventTiers([]);orderVersion.current++;setOrderRows([]);setBookingRead('loading');setOrderRead('loading');setTicketRead('loading');setTierRead('loading')}return}
    if(['Events','Products','Gallery','Contacts','Bookings','Pipeline','Website','Site & SEO'].includes(tab))setOpenedTools(current=>current.includes(tab)?current:[...current,tab]);
  },[authed,tab]);
  useEffect(()=>{
    if(!session)return;
    const restore=()=>{const requested=new URLSearchParams(location.search).get('tab');if(requested==='Inbox'&&session.scope==='super_admin'){window.location.replace('/admin/mail');return;}const target=resolveAdminTab(requested,session);if(target==='Dashboard'&&session.scope==='super_admin'){window.location.replace('/admin');return;}setTabState(target);if(requested!==target){const url=new URL(window.location.href);url.searchParams.set('tab',target);history.replaceState(null,'',url);}};
    window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);
  },[session,canSee]);
  useEffect(()=>{
    if(!editPost)return;
    const protect=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};
    window.addEventListener('beforeunload',protect);return()=>window.removeEventListener('beforeunload',protect);
  },[editPost]);


  const viewFor: Record<string, string> = {
    Bookings: "bookings",
    Orders: "orders",
    Content: "posts",
    Newsroom: "submissions",
  };

  useEffect(() => {
    if (!authed) return;
    let active=true;
    if (tab === "Comms")
      load("settings").then((r) => {
        if(!active)return;
        const map: Record<string, any> = {};
        r.forEach((s: any) => (map[s.key] = s.value));
        setSettings(map);
      });
    else if (viewFor[tab]) {setRows([]);load(viewFor[tab]).then(next=>{if(active)setRows(next)});}
    // Orders, tickets and event tiers are independently verified. An unavailable
    // ticket/tier read is not an empty result and cannot enable issuance.
    if (tab === "Orders") {
      setTicketRead('loading');setTierRead('loading');
      api("/api/admin/data?view=tickets").then(({ status,data }) => {
        if(!active)return;
        if(status===401){setAuthed(false);return;}
        if(status!==200||data.ok!==true||!Array.isArray(data.rows)){setTix({});setTicketRead('unavailable');return;}
        const m: Record<string, any[]> = {};
        data.rows.forEach((t: any) => {
          (m[t.order_id] = m[t.order_id] || []).push(t);
        });
        Object.values(m).forEach((list) =>
          list.sort((a, b) => a.position - b.position),
        );
        setTix(m);setTicketRead('ready');
      });
      api("/api/admin/data?view=eventTiers").then(({status,data})=>{
        if(!active)return;
        if(status===401){setAuthed(false);return;}
        if(status!==200||data.ok!==true||!Array.isArray(data.rows)){setEventTiers([]);setTierRead('unavailable');return;}
        setEventTiers(data.rows);setTierRead('ready');
      });
    }
    return()=>{active=false};
  }, [tab, authed, load, deskRefresh, storyRefresh]);

  const login = async () => {
    setErr("");
    const { status, data } = await api("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password: code }),
    });
    if (status === 200) {
      await probeSession();
    } else
      setErr(
        data.error === "wrong_password"
          ? "That password is not correct."
          : data.error === "admin_not_configured"
            ? "Control Room login has not been configured yet."
            : data.error === "sessions_unavailable"
              ? "The Control Room could not start a session. If you own the site, enter your emergency access code."
              : "Sign-in is temporarily unavailable. Try again shortly.",
      );
  };

  // Google Sign-In (GIS) — alternative to the access code. The gsi/client
  // script loads after this login card hydrates; render the button once the
  // login card is showing and the library is ready.
  useEffect(() => {
    if (authed !== false) return;
    const clientId = googleClientId;
    if (!clientId) return;
    if (!(window as any).google?.accounts?.id && !document.querySelector('script[data-ugt-gsi]')) {
      const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.dataset.ugtGsi='true';document.body.appendChild(script);
    }
    let tries = 0;
    const t = setInterval(() => {
      const g = (window as any).google?.accounts?.id;
      const holder = document.getElementById("gsi-admin-btn");
      if (g && holder && !holder.childElementCount) {
        clearInterval(t);
        g.initialize({
          client_id: clientId,
          callback: async (resp: any) => {
            setErr("");
            const { status, data } = await api("/api/admin/google", {
              method: "POST",
              body: JSON.stringify({ credential: resp.credential }),
            });
            if (status === 200) {
              setDirectoryUnavailable(false);
              await probeSession();
              return;
            }
            const directoryDown = data.error === "accounts_unavailable" || data.error === "sessions_unavailable";
            setDirectoryUnavailable(directoryDown);
            if (directoryDown) {
              setErr("The staff directory is temporarily unavailable. The site owner can sign in with the emergency access code below. Staff can retry Google sign-in when the directory is back.");
              document.getElementById("control-room-password")?.focus();
            } else if (data.error === "not_authorised") {
              setErr("This Google account is not authorised for the Control Room. Ask the owner to check your staff access.");
            } else if (status === 429) {
              setErr("Too many sign-in attempts. Wait a minute and try again.");
            } else {
              setErr("Google sign-in could not be completed. Try again shortly.");
            }
          },
        });
        g.renderButton(holder, {
          theme: "outline",
          size: "large",
          width: Math.min(360, holder.clientWidth || 320),
          shape: "rectangular",
          text: "signin_with",
        });
      } else if (++tries > 40) clearInterval(t);
    }, 250);
    return () => clearInterval(t);
  }, [authed, probeSession, googleClientId]);

  const save = async (kind: string, data: any, after?: () => void) => {
    if(savePending.current)return;savePending.current=true;
    if(kind==='post')setStorySaveError('');
    setBusy(true);
    const r = await api("/api/admin/save", {
      method: "POST",
      body: JSON.stringify({ kind, data }),
    });
    setBusy(false);
    savePending.current=false;
    const expectedSlug=String(data.slug||data.headline||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,70).replace(/^-+|-+$/g,'');
    const confirmed=r.status>=200&&r.status<300&&r.data.ok&&(kind!=='post'||(r.data.slug===expectedSlug&&typeof r.data.version==='string'&&Number.isFinite(Date.parse(r.data.version))))&&(kind!=='deletePost'||r.data.recoverable===true);
    if (confirmed) {
      say("✓ Saved");
      after?.();
    } else {
      if(kind==='post')setStorySaveError(r.data.error==='story_conflict'
        ? 'A newer version exists. Your text is still here in its private copy. Open the current story in another tab and compare before publishing; do not overwrite it.'
        : 'The story was not saved. Your changes are still here. Check your connection, sign-in and required fields, then retry.');
      say("⚠ " + (r.data.error || "failed"));
    }
  };

  const runSetup = async () => {
    setBusy(true);
    const { data } = await api("/api/admin/setup", { method: "POST" });
    setBusy(false);
    setSetupInfo(
      data.ok
        ? `✓ Database ready, ${data.tables.length} tables. No sample articles were added.`
        : "⚠ " + (data.error || "failed"),
    );
  };

  if (authed === null)
    return (
      <LoginShell>
        <div style={{ ...card, textAlign: "center" }}>
          {probeError ? <><p role="alert">{probeError}</p><button style={btnDark} onClick={probeSession}>Try again</button></> : "Loading…"}
        </div>
      </LoginShell>
    );

  if (!authed) {
    return (
      <LoginShell>
        <div
          style={{
            ...card,
            maxWidth: 420,
            margin: "28px auto",
            textAlign: "center",
          }}
        >
          <img
            src="/uploads/URBAN%20GANG%20TOUR%20OFFICIAL%20LOGO.png"
            alt=""
            style={{ height: 64, margin: "0 auto 10px" }}
          />
          <h1 style={{ fontFamily: "inherit", fontSize: 30, margin: "0 0 4px" }}>
            Control Room
          </h1>
          <div style={{ color: "#666", fontSize: 15, marginBottom: 20 }}>
            Authorised staff only
          </div>
          <div
            id="gsi-admin-btn"
            style={{
              display: "flex",
              justifyContent: "center",
              minHeight: 44,
              marginBottom: 14,
            }}
          />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              margin: "2px 0 12px",
              color: "#888",
              fontSize: 12,
            }}
          >
            <span style={{ flex: 1, borderTop: "1px solid #ddd" }} />
            {directoryUnavailable ? "Owner recovery" : "or use your password"}
            <span style={{ flex: 1, borderTop: "1px solid #ddd" }} />
          </div>
          <input
            id="control-room-password"
            style={inp}
            type="password"
            autoComplete="current-password"
            aria-label="Control Room password"
            placeholder={directoryUnavailable ? "Owner emergency access code" : "Control Room password"}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && login()}
          />
          {err && (
            <div role="alert" style={{ color: "#9b003d", fontSize: 13, marginTop: 8 }}>
              {err}
            </div>
          )}
          <button
            style={{
              ...btnDark,
              width: "100%",
              marginTop: 12,
              color: "#fff",
            }}
            onClick={login}
            disabled={!code}
          >
            Sign in to Control Room
          </button>
          {!googleClientId && (
            <div
              style={{
                marginTop: 12,
                fontSize: 11,
                color: "#8A4B00",
                background: "#FFF6CC",
                padding: 8,
                borderRadius: 8,
              }}
            >
              Google Sign-In is waiting for server configuration. Password login
              still works.
            </div>
          )}
        </div>
      </LoginShell>
    );
  }

  return (
    <Shell
      tab={tab}
      setTab={setTab}
      canSee={canSee}
      account={session}
      onLogout={async () => {
        const { status, data } = await api("/api/admin/login", { method: "DELETE" });
        if (status !== 200 || !data.ok) {
          say("Could not sign out. Please try again.");
          return;
        }
        setAuthed(false);
        setSession(null);
        setRefundOrder(null);
      }}
    >
      <AdminNotice notice={toast}/>
      {canSee('Orders')&&refundOrder&&<div hidden={tab!=='Orders'||orderRead!=='ready'} inert={tab!=='Orders'||orderRead!=='ready'}><RefundRecorder key={refundOrder.id} order={refundOrder} onClose={()=>setRefundOrder(null)} onSaved={()=>{void load('orders').then(next=>{if(currentTab.current==='Orders')setRows(next)})}}/></div>}

      {tab === "Connected Tools" && canSee("Connected Tools") && <ConnectedTools />}
      {tab==='Magazine'&&canSee('Magazine')&&<MagazineDesk/>}
      {tab === "Dashboard" && (
        <section className="cr-panel"><h1>Control Room</h1>{session?.scope==="super_admin"?<a href="/admin">Open Control Room</a>:session?.perms.includes("gate_scanner")?<a href="/admin/ticketing">Open ticketing desk</a>:<p>No operational modules are assigned to this account. If you need access, contact an administrator.</p>}</section>
      )}
      {canSee('Events')&&(tab==='Events'||openedTools.includes('Events'))&&<div hidden={tab!=='Events'}><Events/></div>}
      {tab === "Event Operations" && (
        <EventOperations openChecklist={() => setTab("Checklists")} />
      )}
      {canSee('Products')&&(tab==='Products'||openedTools.includes('Products'))&&<div hidden={tab!=='Products'}><Products/></div>}
      {tab === "Merch Desk" && <MerchDesk />}
      {canSee('Gallery')&&(tab==='Gallery'||openedTools.includes('Gallery'))&&<div hidden={tab!=='Gallery'}><Gallery/></div>}
      {tab === "Marketplace" && <Marketplace />}
      {tab === "Budgeter" && <Budgeter />}
      {tab === "Invoices" && <Invoices />}
      {tab === "Documents" && <DocGen />}
      {tab === "Payments" && <Payments canExportFinancialReport={session?.scope === "super_admin"} />}
      {canSee('Contacts')&&(tab==='Contacts'||openedTools.includes('Contacts'))&&<div hidden={tab!=='Contacts'}><Contacts/></div>}
      {tab === "Suppliers" && <Suppliers />}
      {tab === "Payouts" && <Payouts />}
      {tab === "Expenses" && <Expenses />}
      {canSee('Pipeline') && canSee('Budgeter') && (tab==='Pipeline'||openedTools.includes('Pipeline')) &&
        <div hidden={tab!=='Pipeline'}><FlagshipPlanner/></div>}
      {tab === "Pipeline" && canSee('Pipeline') && <Pipeline booking={canSee('Bookings')?bookingRows.find(row=>row.id===planningId):undefined} clearBooking={()=>setPlanningId('')}/>}
      {tab === "Promos" && <Promos />}
      {tab === "Campaigns" && <Campaigns />}
      {tab === "Checklists" && <Checklists />}
      {tab === "Reviews" && <Reviews />}
      {canSee('Bookings')&&(tab==='Bookings'||openedTools.includes('Bookings'))&&<div hidden={tab!=='Bookings'}>
        <BookingsInbox
          rows={bookingRows} cursor={bookingCursor} extend={extendBookings} readState={bookingRead} onRetry={()=>setDeskRefresh(n=>n+1)}
          onPlan={canSee('Pipeline')?id=>{setPlanningId(id);setTab('Pipeline');window.scrollTo(0,0)}:undefined}
          googleClientId={googleClientId}
          say={say}
          onChanged={id=>{void extendBookings('reference',id).catch(()=>say('Refresh the inbox to see the updated enquiry.'))}}
        />
      </div>}
      {tab === "Orders" && (
        <>
          <div style={{ ...card, marginBottom: 12, fontSize: 13 }}>
            Orders are the money ledger. <b>paid</b> = confirmed by the payment
            provider. Use the CSV export to reconcile against your provider
            statement. <b>Receipt PDF</b> downloads the branded receipt
            after confirmed payment. Ticket orders list their e-tickets inline —
            scan them at the door with the{" "}
            <a href="/admin/gate" style={{ color: C.pink, fontWeight: 700 }}>
              Gate Scanner
            </a>
            . {session?.scope==='super_admin'&&<a href="/admin/email-delivery" style={{color:C.pink,fontWeight:700}}>Track ticket preparation & receipt email</a>}
          </div>
          {orderRead!=="ready"&&<div className="cr-panel" role="status">{orderRead==="loading"?"Loading order records…":"Order records unavailable. Existing records have not been removed."}{orderRead==="unavailable"&&<button type="button" style={btn} onClick={()=>setDeskRefresh(n=>n+1)}>Retry orders</button>}</div>}
          {<CompTicketForm
            available={orderRead==="ready"&&tierRead==="ready"}
            eventTiers={eventTiers}
            say={say}
            onIssued={() => setDeskRefresh(n=>n+1)}
          />}
          {orderRead==="ready"&&tierRead!=="ready"&&<div className="cr-panel" role="status">{tierRead==="loading"?"Loading event tiers…":"Event tiers unavailable. Complimentary ticket issuance is paused."}{tierRead==="unavailable"&&<button type="button" style={btn} onClick={()=>setDeskRefresh(n=>n+1)}>Retry event tiers</button>}</div>}
          {orderRead==="ready"&&ticketRead!=="ready"&&<div className="cr-panel" role="status">{ticketRead==="loading"?"Loading ticket records…":"Ticket records unavailable. Existing tickets have not been removed."}{ticketRead==="unavailable"&&<button type="button" style={btn} onClick={()=>setDeskRefresh(n=>n+1)}>Retry ticket records</button>}</div>}
          {orderRead==="ready"&&<Table
            rows={orderRows}
            cols={["id", "total", "status", "ticket_fulfillment_status", "name", "phone", "mpesa_receipt"]}
            exportKind="orders"
            actions={(r) => (
              <span style={{ display: "flex", gap: 6 }}>
                <select
                  value={r.status}
                  disabled={r.status !== 'paid'||r.ticket_fulfillment_status==='refund_review'}
                  aria-label="Order fulfillment status"
                  style={{ ...inp, width: 110, padding: 6 }}
                  onChange={(e) => {
                    const next = e.target.value;
                    save(
                      "orderStatus",
                      { id: r.id, status: next, expectedStatus:r.status },
                      () => {void load('orders').then(setRows);},
                    );
                  }}
                >
                  {Array.from(new Set([r.status,...(r.status==='paid'&&r.ticket_fulfillment_status!=='refund_review'?['fulfilled']:[])])).map(
                    (s) => (
                      <option key={s}>{s}</option>
                    ),
                  )}
                </select>
                {r.ticket_fulfillment_status==='refund_review'&&<span role="status">Payment received · tickets not issued · manual refund review</span>}
                {['paid','fulfilled','partially_refunded'].includes(r.status)&&<button type="button" style={btn} onClick={()=>{if(!refundOrder)setRefundOrder(r);else say('Finish or close the current refund form first.')}}>Record money returned</button>}
                <button
                  type="button"
                  style={{ ...btn, padding: "6px 8px" }}
                  disabled={!!receiptPending||!['paid','fulfilled'].includes(r.status)}
                  title={!['paid','fulfilled'].includes(r.status)?'A receipt requires confirmed payment.':undefined}
                  onClick={async () => {
                    if(receiptPending)return;
                    setReceiptPending(String(r.id));
                    try{
                      const result=await downloadOrderReceipt(r);
                      say(result.message,result.ok?'info':'error');
                      if(result.receiptUrl)setReceiptFallback({id:String(r.id),url:result.receiptUrl});
                    }finally{setReceiptPending('')}
                  }}
                >
                  {receiptPending===String(r.id)?'Preparing PDF…':'Receipt PDF'}
                </button>
                {receiptFallback?.id===String(r.id)&&<a href={receiptFallback.url} target="_blank" rel="noopener noreferrer" style={btn}>Open receipt page</a>}
                <MerchProductionDetails items={r.items} />
                {ticketRead==="ready"&&tix[r.id]?.length ? (
                  <details style={{ fontSize: 12 }}>
                    <summary
                      style={{
                        cursor: "pointer",
                        fontWeight: 700,
                        color: "#C7238E",
                        whiteSpace: "nowrap",
                        padding: "6px 0",
                      }}
                    >
                      🎟 {tix[r.id].length} ticket
                      {tix[r.id].length > 1 ? "s" : ""} (
                      {tix[r.id].filter((t: any) => t.used_at).length} used)
                    </summary>
                    <div style={{ display: "grid", gap: 3, paddingTop: 4 }}>
                      {tix[r.id].map((t: any) => (
                        <div key={t.code} style={{ whiteSpace: "nowrap" }}>
                          <a
                            href={`/t/${t.code}`}
                            target="_blank"
                            rel="noopener"
                            style={{
                              color: C.pink,
                              fontWeight: 700,
                              fontFamily: "monospace",
                            }}
                          >
                            {t.code}
                          </a>{" "}
                          {t.tier_name} ·{" "}
                          {t.used_at
                            ? `✅ used ${new Date(t.used_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`
                            : "unused"}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </span>
            )}
          />}
        </>
      )}
      {canSee('Content')&&(tab==='Content'||editPost)&&<div hidden={tab!=='Content'}><StoryRecovery editor={editPost} onOpen={setEditPost} onSaved={onStoryCopySaved} onRestored={onStoryListChanged} refreshKey={storyRefresh}/></div>}
      {tab === "Content" && (
        <ContentTab
          loading={busy&&!editPost}
          loadError={loadError}
          onReload={onStoryListChanged}
          rows={rows}
          editPost={editPost}
          setEditPost={setEditPost}
          canPublish={session?.scope === "super_admin"}
          saving={busy}
          saveError={storySaveError}
          draftReady={storyCopySaved}
          onSave={(p: any) =>
            save("post", storyDraftContent(p), () => {
              setEditPost(null);
              setStoryRefresh(current=>current+1);
            })
          }
          onDelete={(slug: string,expectedVersion:string) => {
            if (confirm('Move story "' + slug + '" to Removed stories? It will leave the public site. You can restore it as a draft.'))
              save("deletePost", { slug,expectedVersion }, onStoryListChanged);
          }}
        />
      )}
      {openedTools.includes('Website')&&canSee('Website')&&<div hidden={tab!=='Website'}><WebsiteStudio/></div>}
      {tab === "Newsroom" && (
        <>
          <div style={{ ...card, marginBottom: 12, fontSize: 13 }}>
            Student blog pitches land here. Approve the good ones, then turn
            them into posts in the <b>Content</b> tab.
          </div>
          <Table
            rows={rows}
            cols={["id", "name", "school", "title", "pitch", "email", "status"]}
            actions={(r) => (
              <select
                defaultValue={r.status}
                style={{ ...inp, width: 110, padding: 6 }}
                onChange={(e) =>
                  save(
                    "submissionStatus",
                    { id: r.id, status: e.target.value },
                    () => {},
                  )
                }
              >
                {["new", "approved", "rejected"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
          />
        </>
      )}
      {canSee("Site & SEO")&&(tab === "Site & SEO" || openedTools.includes("Site & SEO")) && (
        <div hidden={tab !== "Site & SEO"}>
          {session?.scope === "super_admin" ? <><SearchConsolePanel /><PerformancePanel /><p className="cr-next-tools"><a href="/admin/affiliates">Affiliate applications</a> · <a href="/admin/accessibility">Video captions</a> · <a href="/admin/email-delivery">Email delivery</a> · <a href="/admin/privacy">Privacy requests</a></p></> : null}
          <SiteTab
            seoPath={seoPath}
            setSeoPath={setSeoPath}
            onExpired={()=>setAuthed(false)}
          />
        </div>
      )}
      {tab === "Comms" && (
        <CommsTab
          say={say}
          settings={settings}
          canManageDeliverySettings={session?.scope === "super_admin"}
          onSaveSetting={(key: string, value: any) =>
            save("setting", { key, value })
          }
        />
      )}
      {tab === "People" && <PeopleTab onExpired={()=>setAuthed(false)} />}
      {tab === "Traffic" && <TrafficTab onExpired={()=>setAuthed(false)} />}
      {tab === "Admins" && <AdminAccounts />}
      {tab === "Security" && canSee("Security") && (
        <SecurityPanel googleClientId={googleClientId} say={say} onOpen={(next) => setTab(next as Tab)} />
      )}
      {tab === "Sessions" && canSee("Sessions") && <AdminSessions />}
      {tab === "System" && canSee("System") && (
        <SystemPanel
          onOpen={(next) => setTab(next as Tab)}
          onRepair={runSetup}
          repairMessage={setupInfo}
        />
      )}
    </Shell>
  );
}

export const PAGE_LABELS: Partial<Record<Tab, [string, string]>> = {
  Inbox: ["Inbox", "Read and reply to Urban Gang conversations from Gmail."],
  Bookings: ["Bookings", "Turn new requests into clear next steps."],
  Orders: ["Tickets & orders", "Track paid orders, receipts and gate-ready tickets."],
  Payments: ["Payments", "Record and reconcile money in and out."],
  System: ["System", "Health, backups and maintenance live here."],
  Sessions: ["Sessions", "See who is signed in to the Control Room and end sessions."],
  Security: ["Security", "Password, Google sign-in and Gmail access."],
  Admins: ["Admins", "Staff accounts and the modules each person can use."],
  Events: ["Events", "Create, publish and run your events."],
  Content: ["Stories", "Write, add photos and publish when ready."],
  "Urban News": ["Urban News", "Source, draft and review entertainment reporting."],
  Magazine: ["Magazine", "The monthly AI-built issue: preview, price, publish and carousel."],
  Gallery: ["Media", "Upload, caption and publish approved photos and video."],
  Website: ["Website", "Draft, preview and publish your page content."],
  Documents: ["Documents", "Invoices, receipts, passes, letters and proposals."],
  Promos: ["Promos", "Manage codes, dates and eligible products."],
  Campaigns: ["Campaigns", "Schedule banners and pop-ups."],
  Newsroom: ["Story pitches", "Student blog pitches waiting for a decision."],
  People: ["Audience", "Accounts and newsletter subscribers."],
};

const PHONE_ADMIN_LINKS:ReadonlyArray<{tab:Tab;label:string;Icon:Icon}>=[
  {tab:'Dashboard',label:'Home',Icon:House},
  {tab:'Events',label:'Events',Icon:CalendarBlank},
  {tab:'Orders',label:'Tickets',Icon:Ticket},
  {tab:'Magazine',label:'Magazine',Icon:BookOpen},
];

function Shell({
  children,
  tab,
  setTab,
  canSee,
  account,
  onLogout,
}: {
  children: React.ReactNode;
  tab: Tab;
  setTab: (tab: Tab) => void;
  canSee: (tab: Tab) => boolean;
  account?: AdminSession | null;
  onLogout: () => void;
}) {
  const [navOpen,setNavOpen]=useState(false);
  const [moduleQuery,setModuleQuery]=useState("");
  const toggleRef=useRef<HTMLButtonElement>(null);
  const closeRef=useRef<HTMLButtonElement>(null);
  const sidebarRef=useRef<HTMLElement>(null);
  const workspaceRef=useRef<HTMLDivElement>(null);
  const openerRef=useRef<HTMLButtonElement>(null);
  const focusWorkspace=useRef(false);

  function openModules(event:React.MouseEvent<HTMLButtonElement>){
    openerRef.current=event.currentTarget;
    setNavOpen(true);
  }

  useEffect(()=>{
    const sidebar=sidebarRef.current;
    if(!navOpen||!sidebar)return;
    const root=document.documentElement,previous=root.style.overflow;
    root.style.overflow='hidden';
    closeRef.current?.focus({preventScroll:true});
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();setNavOpen(false);return}
      if(event.key!=='Tab')return;
      const tabbable=[...sidebar.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),summary')]
        .filter(node=>node.getClientRects().length);
      const first=tabbable[0],last=tabbable.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
      if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
    };
    const closeOnDesktop=()=>{if(!toggleRef.current?.getClientRects().length)setNavOpen(false)};
    document.addEventListener('keydown',onKey);
    addEventListener('resize',closeOnDesktop);
    return()=>{
      root.style.overflow=previous;
      document.removeEventListener('keydown',onKey);
      removeEventListener('resize',closeOnDesktop);
      const opener=openerRef.current;
      requestAnimationFrame(()=>{
        const target=!focusWorkspace.current&&opener?.getClientRects().length?opener:workspaceRef.current;
        target?.focus({preventScroll:true});
        focusWorkspace.current=false;
      });
    };
  },[navOpen]);
  const groups=visibleNav(canSee,moduleQuery);
  const [title, subtitle] = PAGE_LABELS[tab] || [
    tab,
    "Manage this part of the Urban Gang operation.",
  ];
  const go=(next:Tab)=>{
    if(navOpen)focusWorkspace.current=true;
    else requestAnimationFrame(()=>workspaceRef.current?.focus({preventScroll:true}));
    setTab(next);
    setNavOpen(false);
    window.scrollTo({top:0,behavior:'instant'});
  };
  const navigate=(event:React.MouseEvent<HTMLAnchorElement>,next:Tab)=>{
    if(next==="Dashboard"&&account?.scope==="super_admin")return;
    if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    go(next);
  };
  const link=(item:NavItem)=>(
    <a
      key={item.tab}
      href={item.tab==='Dashboard'&&account?.scope==='super_admin'?'/admin':'/admin?tab='+encodeURIComponent(item.tab)}
      className="cr-nav-button"
      aria-current={tab === item.tab ? "page" : undefined}
      onClick={event=>navigate(event,item.tab)}
    >
      <i className="cr-nav-icon" aria-hidden="true">{item.icon}</i>
      <span>{item.label}</span>
    </a>
  );
  const who=account?.scope==='super_admin'?'Owner':account?'Crew':'';
  const initial=(account?.email||who||'?').trim().charAt(0).toUpperCase();
  return (
    <div className={`cr-shell ${navOpen?"cr-nav-open":""}`}>
      <a className="cr-skip" href="#control-room-main">Skip to workspace</a>
      <style>{`@media (min-width: 860px){.admin-split{display:grid;grid-template-columns:minmax(300px,.85fr) minmax(0,1.65fr);gap:14px;align-items:start}}@media (max-width:859px){.admin-split{display:grid;gap:14px}.admin-split>section:first-child{max-height:420px!important}}`}</style>
      <header className="cr-topbar" inert={navOpen}>
        <div className="cr-brand">
          <img
            src="/uploads/URBAN%20GANG%20TOUR%20OFFICIAL%20LOGO.png"
            alt="Urban Gang Tour"
          />
          <strong className="display-face">Control Room</strong>
        </div>
        <div className="cr-topbar-spacer" />
        <button ref={toggleRef} type="button" className="cr-menu-toggle" aria-controls="control-room-nav" aria-expanded={navOpen} onClick={openModules}>
          <span className="cr-burger" aria-hidden="true"><i/><i/><i/></span>Menu
        </button>
        {who&&<span className="cr-account" title={account?.email||undefined}><b aria-hidden="true">{initial}</b><span>{who}</span></span>}
        <button type="button" className="cr-logout" onClick={onLogout}>
          Log out
        </button>
      </header>
      <div className="cr-layout">
        <button type="button" className="cr-scrim" aria-hidden="true" tabIndex={-1} onClick={()=>setNavOpen(false)} />
        <aside ref={sidebarRef} id="control-room-nav" className="cr-sidebar" role={navOpen?"dialog":undefined} aria-modal={navOpen||undefined} aria-label="Control Room navigation">
          <div className="cr-drawer-head">
            <strong className="display-face">Menu</strong>
            <button ref={closeRef} type="button" className="cr-drawer-close" onClick={()=>setNavOpen(false)}>Close<span aria-hidden="true"> ×</span></button>
          </div>
          <nav aria-label="Control Room modules">
            <div className="cr-nav-group cr-nav-home">{link(NAV_HOME)}</div>
            <div className="cr-nav-group">
              {(account?.perms.includes('gate_scanner')||(['Events','Orders','Payments','Payouts','People'] as const).some(canSee))&&<a className="cr-nav-item" href="/admin/ticketing">Ticketing desk</a>}
              {account?.scope==='super_admin'&&<a className="cr-nav-item" href="/admin/trivia">TV trivia & replies</a>}
              {account?.scope==='super_admin'&&<a className="cr-nav-item" href="/admin/mail"><span aria-hidden="true">✉</span> Mail Studio</a>}
              {account?.scope==='super_admin'&&<a className="cr-nav-item" href="/admin/social"><span aria-hidden="true">◎</span> Social Operator</a>}
              {account?.scope==='super_admin'&&<a className="cr-nav-item" href="/admin/whatsapp"><span aria-hidden="true">◉</span> WhatsApp Business</a>}
            </div>
            <label className="cr-module-search">Find a module<input type="search" value={moduleQuery} onChange={e=>setModuleQuery(e.target.value)} placeholder="Tickets, payments, media…"/></label>
            {groups.map((group) => (
              <div className="cr-nav-group" key={group.label}>
                <span className="cr-nav-label">{group.label}</span>
                {group.items.map(link)}
                {group.more.length>0&&(
                  <details className="cr-nav-more" open={group.more.some(item=>item.tab===tab)||undefined}>
                    <summary>More in {group.label}<span className="cr-nav-count">{group.more.length}</span></summary>
                    {group.more.map(link)}
                  </details>
                )}
              </div>
            ))}
            {moduleQuery&&!groups.length&&<div className="cr-empty-search" role="status"><p>No modules match “{moduleQuery}”.</p><button type="button" onClick={()=>setModuleQuery('')}>Clear search</button></div>}
          </nav>
        </aside>
        <div ref={workspaceRef} id="control-room-main" className="cr-main" role="region" aria-label="Current admin module" tabIndex={-1} inert={navOpen}>
          {tab!=='Dashboard'&&(account?.scope==='super_admin'?<a className="cr-back" href="/admin"><span aria-hidden="true">← </span>Home</a>:<button type="button" className="cr-back" onClick={()=>setTab('Dashboard')}><span aria-hidden="true">← </span>Home</button>)}
          {tab!=='Dashboard'&&(
            <div className="cr-page-head">
              <div>
                <h1>{title}</h1>
                <p>{subtitle}</p>
              </div>
            </div>
          )}
          {children}
        </div>
      </div>
      <nav className="cr-phone-dock" aria-label="Control Room shortcuts" inert={navOpen}>
        {PHONE_ADMIN_LINKS.filter(item=>canSee(item.tab)).map(({tab:target,label,Icon})=>(
          <a key={target} href={target==='Dashboard'&&account?.scope==='super_admin'?'/admin':'/admin?tab='+encodeURIComponent(target)} onClick={event=>navigate(event,target)} aria-current={tab===target?'page':undefined}>
            <Icon size={21} weight={tab===target?'fill':'regular'} aria-hidden="true"/><span>{label}</span>
          </a>
        ))}
        <button type="button" aria-haspopup="dialog" aria-controls="control-room-nav" aria-expanded={navOpen} onClick={openModules}>
          <SquaresFour size={21} aria-hidden="true"/><span>Modules</span>
        </button>
      </nav>
    </div>
  );
}

function LoginShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="cr-login">
      <header className="cr-login-brand">
        <img
          src="/uploads/URBAN%20GANG%20TOUR%20OFFICIAL%20LOGO.png"
          alt="Urban Gang Tour"
        />
        <strong>CONTROL ROOM</strong>
      </header>
      <div className="cr-login-main">{children}</div>
    </div>
  );
}

function Dashboard({ stats }: { stats: any }) {
  if (!stats)
    return (
      <div style={card}>
        No data yet — click <b>⚙ Setup / Repair DB</b> once to create the
        database, then refresh.
      </div>
    );
  const items = [
    ["New bookings", stats.new_bookings],
    ["Orders", stats.orders],
    ["Revenue (paid)", "KES " + Number(stats.revenue || 0).toLocaleString()],
    ["Published posts", stats.posts],
    ["User accounts", stats.users],
    ["Subscribers", stats.subscribers],
    ["Page views (7d)", stats.hits_7d],
  ];
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill,minmax(min(100%, 180px), 1fr))",
        gap: 14,
      }}
    >
      {items.map(([label, v]) => (
        <div key={String(label)} style={{ ...card, textAlign: "center" }}>
          <div style={{ fontFamily: "inherit", fontSize: 30 }}>
            {String(v ?? 0)}
          </div>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              color: "#666",
              fontWeight: 700,
            }}
          >
            {label}
          </div>
        </div>
      ))}
    </div>
  );
}

// Admin-only free tickets. Mints real, gate-valid tickets on a synthetic
// paid/comp order - identical at the door to a paid ticket. Server
// (/api/admin/tickets/comp) is the source of truth for event/tier validation;
// eventTiers here only drives the dropdown options.
function CompTicketForm({
  available,
  eventTiers,
  say,
  onIssued,
}: {
  available: boolean;
  eventTiers: { id: string; name: string; tiers: string[] }[];
  say: (m: string) => void;
  onIssued: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [eventId, setEventId] = useState("");
  const [tier, setTier] = useState(0);
  const [qty, setQty] = useState(1);
  const [holderName, setHolderName] = useState("");
  const [holderEmail, setHolderEmail] = useState("");
  const [holderPhone, setHolderPhone] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);

  const ev = eventTiers.find((e) => e.id === eventId);

  const submit = async () => {
    if (!available||busy)return;
    if (!eventId) {
      say("⚠ Pick an event");
      return;
    }
    if (holderName.trim().length < 2) {
      say("⚠ Holder name is required");
      return;
    }
    if (reason.trim().length < 4) {
      say("⚠ Reason must be at least 4 characters");
      return;
    }
    setBusy(true);
    setResult(null);
    const { data } = await api("/api/admin/tickets/comp", {
      method: "POST",
      body: JSON.stringify({
        eventId,
        tier,
        qty,
        holderName,
        holderEmail,
        holderPhone,
        reason,
      }),
    });
    setBusy(false);
    if (data.ok) {
      say("✓ Free ticket issued");
      setResult(data);
      setHolderName("");
      setHolderEmail("");
      setHolderPhone("");
      setReason("");
      onIssued();
    } else {
      say("⚠ " + (data.error || "failed"));
    }
  };

  if(!available)return null;
  return (
    <div style={{ ...card, marginBottom: 12 }}>
      <button
        style={{ ...btn, background: "#fff" }}
        onClick={() => setOpen((o) => !o)}
      >
        🎁 Issue Free Ticket {open ? "▲" : "▼"}
      </button>
      {open && (
        <div style={{ marginTop: 12, display: "grid", gap: 8, maxWidth: 520 }}>
          <div style={{ fontSize: 12, color: "#666" }}>
            Mints a real, gate-valid ticket at KES 0 - identical to a paid
            ticket everywhere except the receipt, which reads COMPLIMENTARY.
            Every issuance is audit-logged with your reason.
          </div>
          <select
            style={inp}
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              setTier(0);
            }}
          >
            <option value="">Select event...</option>
            {eventTiers.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          {ev && (
            <select
              style={inp}
              value={tier}
              onChange={(e) => setTier(Number(e.target.value))}
            >
              {ev.tiers.map((t, i) => (
                <option key={i} value={i}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <input
            style={inp}
            type="number"
            min={1}
            max={20}
            placeholder="Quantity"
            value={qty}
            onChange={(e) => setQty(Number(e.target.value) || 1)}
          />
          <input
            style={inp}
            placeholder="Holder name"
            value={holderName}
            onChange={(e) => setHolderName(e.target.value)}
          />
          <input
            style={inp}
            placeholder="Holder email (optional - sends receipt + tickets)"
            value={holderEmail}
            onChange={(e) => setHolderEmail(e.target.value)}
          />
          <input
            style={inp}
            placeholder="Holder phone (optional)"
            value={holderPhone}
            onChange={(e) => setHolderPhone(e.target.value)}
          />
          <input
            style={inp}
            placeholder="Reason (required, min 4 chars)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button style={btnDark} disabled={busy} onClick={submit}>
            {busy ? "Issuing..." : "Issue free ticket"}
          </button>
          {result && (
            <div
              style={{
                fontSize: 12.5,
                background: "#f4f1ea",
                border: "1px solid #bdb4ba",
                borderRadius: 10,
                padding: 10,
              }}
            >
              Order <b>{result.id}</b> created.{" "}
              <a
                href={result.receiptUrl}
                target="_blank"
                rel="noopener"
                style={{ color: C.pink, fontWeight: 700 }}
              >
                Receipt
              </a>
              {" · "}
              <a
                href={result.ticketsUrl}
                target="_blank"
                rel="noopener"
                style={{ color: C.pink, fontWeight: 700 }}
              >
                Tickets
              </a>
              {result.tickets?.length ? (
                <div style={{ marginTop: 6, display: "grid", gap: 2 }}>
                  {result.tickets.map((t: any) => (
                    <a
                      key={t.code}
                      href={t.url}
                      target="_blank"
                      rel="noopener"
                      style={{
                        color: "#1F8A5B",
                        fontFamily: "monospace",
                        fontSize: 11.5,
                      }}
                    >
                      {t.code}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Contact details are admin-only; render them as one-click actions:
// email -> mail compose, phone -> WhatsApp chat with that person.
function renderCell(col: string, v: any): React.ReactNode {
  const s = String(v ?? "").slice(0, 140);
  if (!s) return "";
  if (col === "email" && s.includes("@"))
    return <ContactEmail value={s}/>;
  if (col === "phone") {
    return <ContactPhone value={s}/>;
  }
  return s;
}

const IG_WALL_RE =
  /^https:\/\/www\.instagram\.com\/(p|reel)\/[A-Za-z0-9_-]+\/?$/;

function CommsTab({
  say,
  settings,
  canManageDeliverySettings,
  onSaveSetting,
}: {
  say: (m: string) => void;
  settings: Record<string, any>;
  canManageDeliverySettings: boolean;
  onSaveSetting: (key: string, value: any) => void;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [social, setSocial] = useState("");
  const [socialImg, setSocialImg] = useState("");
  const [waNum, setWaNum] = useState("");
  const [status, setStatus] = useState<any>(null);
  const [wall, setWall] = useState<string[]>([]);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifyOnOrder, setNotifyOnOrder] = useState(false);
  const [notifyOnBooking, setNotifyOnBooking] = useState(false);
  const [notifyOnSignup, setNotifyOnSignup] = useState(false);
  const [notifyOnAdminLogin, setNotifyOnAdminLogin] = useState(false);
  const [notifyOnFailedAdminLogin, setNotifyOnFailedAdminLogin] =
    useState(false);
  const [notifyOnPostPublished, setNotifyOnPostPublished] = useState(false);
  const [notifyOnSubmission, setNotifyOnSubmission] = useState(false);
  const [notifyOnPaymentSuccess, setNotifyOnPaymentSuccess] = useState(false);
  const [notifyOnPaymentFailure, setNotifyOnPaymentFailure] = useState(false);
  const [notifyOnTicketScan, setNotifyOnTicketScan] = useState(false);
  const [notifyOnWhatsapp, setNotifyOnWhatsapp] = useState(false);
  const [notifyOnSubscriber, setNotifyOnSubscriber] = useState(false);
  const [notifyOnReview, setNotifyOnReview] = useState(false);
  const [notifyOnOrganizer, setNotifyOnOrganizer] = useState(false);
  const [notifyLoaded, setNotifyLoaded] = useState(false);
  // settings loads async (Comms tab fetch) - seed the notification fields
  // once from whatever's saved, without stomping the admin's in-progress edits.
  useEffect(() => {
    if (notifyLoaded && Object.keys(settings).length === 0) return;
    if (notifyLoaded) return;
    if (typeof settings.notify_email === "string")
      setNotifyEmail(settings.notify_email);
    setNotifyOnOrder(settings.notify_on_new_order === true);
    setNotifyOnBooking(settings.notify_on_new_booking === true);
    setNotifyOnSignup(settings.notify_on_new_signup === true);
    setNotifyOnAdminLogin(settings.notify_on_admin_login === true);
    setNotifyOnFailedAdminLogin(settings.notify_on_failed_admin_login === true);
    setNotifyOnPostPublished(settings.notify_on_post_published === true);
    setNotifyOnSubmission(settings.notify_on_new_submission === true);
    setNotifyOnPaymentSuccess(settings.notify_on_payment_success === true);
    setNotifyOnPaymentFailure(settings.notify_on_payment_failure === true);
    setNotifyOnTicketScan(settings.notify_on_ticket_scan === true);
    setNotifyOnWhatsapp(settings.notify_on_whatsapp_message === true);
    setNotifyOnSubscriber(settings.notify_on_new_subscriber === true);
    setNotifyOnReview(settings.notify_on_new_review === true);
    setNotifyOnOrganizer(settings.notify_on_new_organizer === true);
    if (Object.keys(settings).length) setNotifyLoaded(true);
  }, [settings, notifyLoaded]);
  const [wallInput, setWallInput] = useState("");
  useEffect(() => {
    api("/api/admin/social").then(({ data }) => {
      setStatus(data);
      if (data.whatsapp_number) setWaNum(data.whatsapp_number);
      if (Array.isArray(data.ig_wall)) setWall(data.ig_wall);
    });
  }, []);
  const wallAdd = () => {
    const u = wallInput.trim();
    if (!IG_WALL_RE.test(u)) {
      say("⚠ Paste a full Instagram post URL (instagram.com/p/… or /reel/…)");
      return;
    }
    const norm = u.endsWith("/") ? u : u + "/";
    if (wall.includes(norm)) {
      say("⚠ Already on the wall");
      return;
    }
    if (wall.length >= 12) {
      say("⚠ Wall is full (12 max) — remove one first");
      return;
    }
    setWall([...wall, norm]);
    setWallInput("");
  };
  const wallMove = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= wall.length) return;
    const next = [...wall];
    [next[i], next[j]] = [next[j], next[i]];
    setWall(next);
  };
  const wallSave = async () => {
    const { status: st, data } = await api("/api/admin/social", {
      method: "POST",
      body: JSON.stringify({ kind: "wall.save", urls: wall }),
    });
    say(
      st === 200
        ? "✓ Wall saved — live on /news within 5 min"
        : "⚠ " + (data.error || "failed"),
    );
  };
  const chip = (ok: boolean, label: string) => (
    <span
      style={{
        background: ok ? "#1F8A5B" : "#eee",
        color: ok ? "#fff" : "#666",
        borderRadius: 100,
        padding: "3px 10px",
        fontSize: 11,
        fontWeight: 700,
      }}
    >
      {label}: {ok ? "ready" : "needs env keys"}
    </span>
  );
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ ...card }}>
        <h3 style={{ fontFamily: "inherit", margin: "0 0 4px" }}>
          NEWSLETTER BROADCAST
        </h3>
        <div style={{ fontSize: 12, color: "#666", marginBottom: 10 }}>
          Sends to every subscriber. New posts you publish in Content can be
          announced here.
        </div>
        <input
          style={{ ...inp, marginBottom: 8 }}
          placeholder="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
        <textarea
          style={{ ...inp, minHeight: 110 }}
          placeholder="Write the update…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div
          style={{
            display: "flex",
            gap: 10,
            marginTop: 10,
            alignItems: "center",
          }}
        >
          <button
            style={btn}
            disabled={!canManageDeliverySettings}
            onClick={async () => {
              if (!canManageDeliverySettings) return;
              if (!confirm("Send this newsletter to every current subscriber? This cannot be recalled.")) return;
              const { status: st, data } = await api("/api/admin/broadcast", {
                method: "POST",
                body: JSON.stringify({ subject, body, confirmation: "send_newsletter" }),
              });
              say(
                st === 200
                  ? `✓ Sent to ${data.sent} subscribers`
                  : "⚠ " + (data.error || data.hint || "failed"),
              );
            }}
          >
            {canManageDeliverySettings ? "Send to subscribers" : "Owner approval required"}
          </button>
          <a
            style={{ ...btnDark, textDecoration: "none" }}
            href="/api/admin/export?kind=subscribers"
          >
            ⬇ Subscriber list CSV
          </a>
          {status && chip(!!status.email_ready, "Email")}
        </div>
      </div>
      <div style={{ ...card }}>
        <h3 style={{ fontFamily: "inherit", margin: "0 0 4px" }}>
          POST TO SOCIALS
        </h3>
        <div style={{ fontSize: 12, color: "#666", marginBottom: 10 }}>
          With Meta keys set this posts straight to the Facebook Page (and
          Instagram when you add an image URL). Without them, the buttons open
          each app with your text ready to send. Automatic article announcements
          stay off until the owner enables them in server configuration.
        </div>
        <textarea
          style={{ ...inp, minHeight: 90 }}
          placeholder="What's happening on the tour…"
          value={social}
          onChange={(e) => setSocial(e.target.value)}
        />
        <input
          style={{ ...inp, marginTop: 8 }}
          placeholder="Image URL for Instagram (optional, https://…)"
          value={socialImg}
          onChange={(e) => setSocialImg(e.target.value)}
        />
        <div
          style={{
            display: "flex",
            gap: 8,
            marginTop: 10,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <button
            style={btn}
            disabled={!canManageDeliverySettings}
            onClick={async () => {
              if (!canManageDeliverySettings) return;
              if (!confirm("Publish this message to the connected social channels now? This cannot be recalled.")) return;
              const payload: any = { text: social };
              if (socialImg.trim()) payload.imageUrl = socialImg.trim();
              payload.confirmation = "post_social";
              const { status: st, data } = await api("/api/admin/social", {
                method: "POST",
                body: JSON.stringify(payload),
              });
              say(
                st === 200
                  ? "✓ " + (data.result || "posted")
                  : "⚠ " + (data.error || data.hint || "set META_* env vars"),
              );
            }}
          >
            {canManageDeliverySettings ? "Post via API" : "Owner approval required"}
          </button>
          <a
            style={{ ...btnDark, textDecoration: "none" }}
            target="_blank"
            rel="noopener"
            href={`https://wa.me/?text=${encodeURIComponent(social)}`}
          >
            WhatsApp
          </a>
          <a
            style={{ ...btnDark, textDecoration: "none" }}
            target="_blank"
            rel="noopener"
            href={`https://www.facebook.com/sharer/sharer.php?u=https://urbangangtour.co.ke&quote=${encodeURIComponent(social)}`}
          >
            Facebook
          </a>
          <a
            style={{ ...btnDark, textDecoration: "none" }}
            target="_blank"
            rel="noopener"
            href={`https://x.com/intent/tweet?text=${encodeURIComponent(social)}`}
          >
            X
          </a>
          <a
            style={{ ...btnDark, textDecoration: "none" }}
            target="_blank"
            rel="noopener"
            href="https://www.instagram.com/urban_newsgang"
          >
            Instagram ↗
          </a>
          {status && chip(!!status.facebook_ready, "Facebook API")}
          {status && chip(!!status.whatsapp_ready, "WhatsApp API")}
          {status && chip(!!status.instagram_ready, "Instagram API")}
        </div>
        <div style={{ fontSize: 12, color: "#666", marginTop: 8 }}>
          {status?.automation_ready
            ? "✓ Article automation is enabled. It only uses the owner-selected channels for articles published while this setting is on."
            : status?.automation_enabled
            ? "Automation is enabled but not ready. Add an explicit target and connected channel before publishing a story you want announced."
            : "Automatic article announcements are off. Connecting a channel alone never posts the archive or a newly published story."}
        </div>
      </div>
      <div style={{ ...card }}>
        <h3 style={{ fontFamily: "inherit", margin: "0 0 4px" }}>
          FROM THE GRAM (blog wall)
        </h3>
        <div style={{ fontSize: 12, color: "#666", marginBottom: 10 }}>
          Curate up to 12 Instagram posts to show at the bottom of the public
          /news page. Paste a post or reel URL, order them, then Save.
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <input
            style={inp}
            placeholder="https://www.instagram.com/p/…  or  /reel/…"
            value={wallInput}
            onChange={(e) => setWallInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && wallAdd()}
          />
          <button style={btn} onClick={wallAdd}>
            Add
          </button>
        </div>
        {wall.length > 0 && (
          <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
            {wall.map((u, i) => (
              <div
                key={u}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  border: "1px solid #bdb4ba",
                  borderRadius: 10,
                  padding: "6px 10px",
                  fontSize: 14,
                }}
              >
                <span style={{ fontWeight: 700, color: "#888" }}>{i + 1}</span>
                <a
                  href={u}
                  target="_blank"
                  rel="noopener"
                  style={{
                    flex: 1,
                    color: C.pink,
                    fontWeight: 700,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {u.replace("https://www.instagram.com/", "")}
                </a>
                <button
                  style={{ ...btn, padding: "4px 9px" }}
                  aria-label="Move up"
                  onClick={() => wallMove(i, -1)}
                >
                  ↑
                </button>
                <button
                  style={{ ...btn, padding: "4px 9px" }}
                  aria-label="Move down"
                  onClick={() => wallMove(i, 1)}
                >
                  ↓
                </button>
                <button
                  style={{ ...btnDark, padding: "4px 9px" }}
                  aria-label="Remove"
                  onClick={() => setWall(wall.filter((x) => x !== u))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        <div
          style={{
            display: "flex",
            gap: 10,
            marginTop: 10,
            alignItems: "center",
          }}
        >
          <button style={btn} onClick={wallSave}>
            Save wall
          </button>
          <span style={{ fontSize: 12, color: "#666" }}>
            {wall.length}/12 posts
            {wall.length === 0
              ? " — empty wall hides the section on /news"
              : ""}
          </span>
        </div>
      </div>
      {canManageDeliverySettings && <div style={{ ...card }}>
        <h3 style={{ fontFamily: "inherit", margin: "0 0 4px" }}>
          WHATSAPP CHAT BUTTON (public site)
        </h3>
        <div style={{ fontSize: 12, color: "#666", marginBottom: 10 }}>
          Visitors get a floating WhatsApp button that opens a chat straight to
          this number. Leave empty to hide it.
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <input
            style={{ ...inp, maxWidth: 260 }}
            placeholder="e.g. 254712345678"
            value={waNum}
            onChange={(e) => setWaNum(e.target.value)}
          />
          <button
            style={btn}
            onClick={() => {
              onSaveSetting("whatsapp_number", waNum.replace(/\D/g, ""));
              say("✓ Saved — live within 5 min");
            }}
          >
            Save
          </button>
        </div>
      </div>}
      {canManageDeliverySettings && <div style={{ ...card }}>
        <h3 style={{ fontFamily: "inherit", margin: "0 0 4px" }}>
          OWNER NOTIFICATIONS
        </h3>
        <div style={{ fontSize: 12, color: "#666", marginBottom: 10 }}>
          Optional email pings for site activity — separate from critical system
          alerts, which always go out regardless of these toggles. Everything
          below is OFF by default; turn on only what you want to be pinged
          about.
        </div>
        <div style={{ display: "grid", gap: 8, maxWidth: 420 }}>
          <input
            style={inp}
            placeholder="Notify email (defaults to the owner address if left blank)"
            value={notifyEmail}
            onChange={(e) => setNotifyEmail(e.target.value)}
          />
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnOrder}
              onChange={(e) => setNotifyOnOrder(e.target.checked)}
            />{" "}
            New order (fires at checkout, before payment confirms)
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnBooking}
              onChange={(e) => setNotifyOnBooking(e.target.checked)}
            />{" "}
            New booking / contact request
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnSignup}
              onChange={(e) => setNotifyOnSignup(e.target.checked)}
            />{" "}
            New customer account signup
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnAdminLogin}
              onChange={(e) => setNotifyOnAdminLogin(e.target.checked)}
            />{" "}
            Someone signs into the Control Room (Google or access code)
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnFailedAdminLogin}
              onChange={(e) => setNotifyOnFailedAdminLogin(e.target.checked)}
            />{" "}
            Failed Control Room sign-in attempt
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnPostPublished}
              onChange={(e) => setNotifyOnPostPublished(e.target.checked)}
            />{" "}
            Blog post goes live (including scheduled posts, on their day)
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnSubmission}
              onChange={(e) => setNotifyOnSubmission(e.target.checked)}
            />{" "}
            New Newsroom story pitch submitted
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnPaymentSuccess}
              onChange={(e) => setNotifyOnPaymentSuccess(e.target.checked)}
            />{" "}
            Payment succeeds (M-Pesa, Paystack or Stripe)
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnPaymentFailure}
              onChange={(e) => setNotifyOnPaymentFailure(e.target.checked)}
            />{" "}
            Payment fails (M-Pesa, Paystack or Stripe)
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnTicketScan}
              onChange={(e) => setNotifyOnTicketScan(e.target.checked)}
            />{" "}
            Ticket scanned at the gate
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnWhatsapp}
              onChange={(e) => setNotifyOnWhatsapp(e.target.checked)}
            />{" "}
            New WhatsApp message comes in
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnSubscriber}
              onChange={(e) => setNotifyOnSubscriber(e.target.checked)}
            />{" "}
            New newsletter subscriber joins
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnReview}
              onChange={(e) => setNotifyOnReview(e.target.checked)}
            />{" "}
            New product review submitted (awaiting your approval)
          </label>
          <label
            style={{
              fontSize: 14,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <input
              type="checkbox"
              checked={notifyOnOrganizer}
              onChange={(e) => setNotifyOnOrganizer(e.target.checked)}
            />{" "}
            New marketplace organizer applies to sell
          </label>
          <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>
            Comments and "likes" aren't features this site has today, so there's
            nothing to notify on for those yet.
          </div>
          <button
            style={{ ...btn, width: 160 }}
            onClick={() => {
              onSaveSetting("notify_email", notifyEmail.trim());
              onSaveSetting("notify_on_new_order", notifyOnOrder);
              onSaveSetting("notify_on_new_booking", notifyOnBooking);
              onSaveSetting("notify_on_new_signup", notifyOnSignup);
              onSaveSetting("notify_on_admin_login", notifyOnAdminLogin);
              onSaveSetting(
                "notify_on_failed_admin_login",
                notifyOnFailedAdminLogin,
              );
              onSaveSetting("notify_on_post_published", notifyOnPostPublished);
              onSaveSetting("notify_on_new_submission", notifyOnSubmission);
              onSaveSetting(
                "notify_on_payment_success",
                notifyOnPaymentSuccess,
              );
              onSaveSetting(
                "notify_on_payment_failure",
                notifyOnPaymentFailure,
              );
              onSaveSetting("notify_on_ticket_scan", notifyOnTicketScan);
              onSaveSetting("notify_on_whatsapp_message", notifyOnWhatsapp);
              onSaveSetting("notify_on_new_subscriber", notifyOnSubscriber);
              onSaveSetting("notify_on_new_review", notifyOnReview);
              onSaveSetting("notify_on_new_organizer", notifyOnOrganizer);
              say("✓ Saved");
            }}
          >
            💾 Save notifications
          </button>
        </div>
      </div>}
    </div>
  );
}

function MerchProductionDetails({ items }: { items: unknown }) {
  let parsed = items;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch { return null; }
  }
  if (!Array.isArray(parsed)) return null;
  const lines = parsed.filter((line) => typeof line?.id === 'string' && !line.id.startsWith('ticket:'));
  if (!lines.length) return null;
  return <details style={{ fontSize: 12, minWidth: 180 }}>
    <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Merch production details</summary>
    <ul style={{ paddingLeft: 18, margin: '8px 0' }}>{lines.map((line, index) => <li key={index} style={{ marginBottom: 6 }}>
      {String(line.name || line.id)} · Qty {Number(line.qty) || 0}
      {line.variant && <div>Variant: {String(line.variant)}</div>}
      <div>Name on back: {typeof line.printableName === 'string' && line.printableName ? line.printableName : 'None'}</div>
    </li>)}</ul>
  </details>;
}

function Table({
  rows,
  cols,
  actions,
  exportKind,
}: {
  rows: any[];
  cols: string[];
  actions?: (r: any) => React.ReactNode;
  exportKind?: string;
}) {
  const [qy, setQy] = useState("");
  const shown = rows.filter(
    (r) => !qy || JSON.stringify(r).toLowerCase().includes(qy.toLowerCase()),
  );
  return (
    <div style={card}>
      <div className="cr-table-toolbar">
        <input
          style={{ ...inp, maxWidth: 280 }}
          aria-label="Search records"
          placeholder="Search…"
          value={qy}
          onChange={(e) => setQy(e.target.value)}
        />
        {exportKind && (
          <a
            style={{ ...btn, textDecoration: "none", marginLeft: "auto" }}
            href={`/api/admin/export?kind=${exportKind}`}
          >
            ⬇ Export CSV
          </a>
        )}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c} style={th}>
                  {c}
                </th>
              ))}
              {actions && <th style={th}>actions</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                {cols.map((c) => (
                  <td key={c} style={td}>
                    {renderCell(c, r[c])}
                  </td>
                ))}
                {actions && <td style={td}>{actions(r)}</td>}
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td style={td} colSpan={cols.length + 1}>
                  Nothing here yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SEO_PATHS = [
  "/",
  "/about",
  "/the-gang",
  "/experience",
  "/events",
  "/shop",
  "/gallery",
  "/news",
  "/partners",
  "/book",
  "/contact-us",
  "/work-with-us",
];

function useVerifiedView<T>(view:string,parse:(status:number,data:unknown)=>T|null,onExpired:()=>void) {
  const [read,setRead]=useState<ReadResult<T>>(()=>waiting());
  const request=useRef(0),expired=useRef(onExpired);
  useEffect(()=>{expired.current=onExpired},[onExpired]);
  const refresh=useCallback(async()=>{
    const seq=++request.current;
    setRead(current=>waiting(current.value));
    const {status,data}=await api('/api/admin/data?view='+view);
    if(seq!==request.current)return null;
    if(status===401){setRead({state:'unavailable',value:null});expired.current();return null;}
    const value=parse(status,data);
    setRead(current=>applyRead(current,value));
    return value;
  },[view,parse]);
  useEffect(()=>{void refresh();return()=>{request.current++}},[refresh]);
  return {read,refresh,setRead};
}
function ReadStatus({read,refresh,label}: {read:ReadResult<unknown>;refresh:()=>unknown;label:string}){
  return <div role="status" style={{...card,marginBottom:12}}>
    {read.state==='loading'?('Checking '+label+'…'+(read.value!==null?' Showing last verified records until refresh completes.':'')):read.state==='unavailable'?(label+' could not be verified. '+(read.value!==null?'Showing last verified records, not live data.':'No figures or records have been verified.')):label+' verified.'}
    <button type="button" style={{...btnDark,marginLeft:8}} disabled={read.state==='loading'} onClick={()=>void refresh()}>Refresh {label}</button>
  </div>
}
function SiteTab({seoPath,setSeoPath,onExpired}:{seoPath:string;setSeoPath:(key:string)=>void;onExpired:()=>void}) {
  const {read,refresh,setRead}=useVerifiedView('settings',verifiedSettingsResponse,onExpired);
  const [drafts,setDrafts]=useState<Record<string,SettingDraft>>({}),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
  const locked=useRef(false),saved=read.value||{},seoKey='seo:'+seoPath;
  const site=(drafts.site?.value||saved.site||{}) as Record<string,string>;
  const seo=(drafts[seoKey]?.value||saved[seoKey]||{}) as Record<string,string>;
  const setSite=(k:string,v:string)=>setDrafts(old=>editSetting(old,saved,'site',k,v));
  const setSeo=(k:string,v:string)=>setDrafts(old=>editSetting(old,saved,seoKey,k,v));
  const discard=(key:string)=>{if(saving)return;setDrafts(old=>{const next={...old};delete next[key];return next});setMessage('Showing the last verified saved values. No server changes made.');};
  async function saveVerified(key:string){
    const draft=drafts[key];
    if(locked.current||!canSaveSetting(read,key,draft))return;
    locked.current=true;setSaving(true);setMessage('Checking for newer saved settings…');
    try{
      const {status,data}=await api('/api/admin/data?view=settings');
      if(status===401){setRead({state:'unavailable',value:null});onExpired();return;}
      const fresh=verifiedSettingsResponse(status,data);
      if(!fresh){setRead(current=>applyRead(current,null));setMessage('Saving paused. Existing settings could not be checked. Your entries are retained.');return;}
      setRead({state:'ready',value:fresh});
      if(!sameSetting(fresh[key],draft.base)){setMessage('This setting changed since you started editing. Your entries are retained. Compare with the saved version before applying new changes.');return;}
      const written=await api("/api/admin/save",{method:"POST",body:JSON.stringify({kind:"setting",data:{key,value:draft.value}})});
      if(written.status===401){setRead({state:"unavailable",value:null});onExpired();return;}
      if(written.status<200||written.status>=300||written.data?.ok!==true){setMessage('Save not confirmed. Your entries are retained. Refresh and verify before retrying.');setRead(current=>applyRead(current,null));return;}
      const verified=await api('/api/admin/data?view=settings');
      if(verified.status===401){setRead({state:'unavailable',value:null});onExpired();return;}
      const actual=verifiedSettingsResponse(verified.status,verified.data);
      if(!actual||!sameSetting(actual[key],draft.value)){setRead(current=>applyRead(current,actual));setMessage('The server acknowledged the save, but the saved value could not be verified. Your entries are retained. Refresh before retrying.');return;}
      setRead({state:'ready',value:actual});setDrafts(old=>{const next={...old};delete next[key];return next});setMessage('Saved and verified from the server.');
    }finally{locked.current=false;setSaving(false);}
  }
  const conflict=(key:string)=>read.state==='ready'&&drafts[key]&&!sameSetting(drafts[key].base,saved[key]);
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ReadStatus read={read} refresh={saving?()=>{}:refresh} label="site and SEO settings"/>
      {message&&<p role="status">{message}</p>}
      {read.value===null?<p>Existing settings are unavailable. Saving is disabled until a verified read succeeds.</p>:<>
      <div style={card}>
        <h3 style={{ fontFamily: "inherit", marginTop: 0 }}>
          HERO & ANNOUNCEMENTS
        </h3>
        <div style={{ display: "grid", gap: 10 }}>
          <input
            style={inp}
            placeholder="Announcement bar (empty = hidden)"
            disabled={saving}
            value={site.announcement || ""}
            onChange={(e) => setSite("announcement", e.target.value)}
          />
          <input
            style={inp}
            placeholder="Next stop override e.g. LARI BOYS HIGH SCHOOL · KIMENDE · SUN 19 JULY"
            disabled={saving}
            value={site.nextStop || ""}
            onChange={(e) => setSite("nextStop", e.target.value)}
          />
          <button
            style={{ ...btn, width: 180 }}
            disabled={saving||!canSaveSetting(read,"site",drafts.site)}
            onClick={() => void saveVerified("site")}
          >
            💾 Save site settings
          </button>
          {conflict("site")&&<p role="alert">{sameSetting(saved.site,drafts.site?.value)?"The saved value now matches your draft. No retry is needed.":"Saved setting changed: "+JSON.stringify(saved.site??{})+". Your draft is above."}</p>}
          {drafts.site&&<button disabled={saving||read.state!=='ready'} type="button" onClick={()=>discard("site")}>Discard site draft and use saved values</button>}
          <div style={{ fontSize: 12, color: "#666" }}>
            These are stored centrally; the site reads them within 5 minutes.
            More hero fields can be wired on request.
          </div>
        </div>
      </div>
      <div style={card}>
        <h3 style={{ fontFamily: "inherit", marginTop: 0 }}>SEO — PER PAGE</h3>
        <div style={{ display: "grid", gap: 10 }}>
          <select
            style={inp}
            value={seoPath}
            onChange={(e) => setSeoPath(e.target.value)}
          >
            {SEO_PATHS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <input
            style={inp}
            placeholder="Custom title (empty = default)"
            disabled={saving}
            value={seo.title || ""}
            onChange={(e) => setSeo("title", e.target.value)}
          />
          <textarea
            style={{ ...inp, minHeight: 70 }}
            placeholder="Custom meta description (empty = default)"
            disabled={saving}
            value={seo.description || ""}
            onChange={(e) => setSeo("description", e.target.value)}
          />
          <button
            style={{ ...btn, width: 180 }}
            disabled={saving||!canSaveSetting(read,seoKey,drafts[seoKey])}
            onClick={() => void saveVerified(seoKey)}
          >
            💾 Save SEO for {seoPath}
          </button>
          {conflict(seoKey)&&<p role="alert">{sameSetting(saved[seoKey],drafts[seoKey]?.value)?"The saved value now matches your draft. No retry is needed.":"Saved setting changed: "+JSON.stringify(saved[seoKey]??{})+". Your draft is above."}</p>}
          {drafts[seoKey]&&<button disabled={saving||read.state!=='ready'} type="button" onClick={()=>discard(seoKey)}>Discard SEO draft and use saved values</button>}
          <div style={{ fontSize: 12, color: "#666" }}>
            Overrides what Google sees for that page. Live within 5 minutes.
            Leave blank to keep the professionally-written defaults.
          </div>
        </div>
      </div>
      </>}
    </div>
  );
}

function PeopleTab({onExpired}:{onExpired:()=>void}) {
  const users=useVerifiedView('users',verifiedRows,onExpired),subs=useVerifiedView('subscribers',verifiedRows,onExpired);
  return <div style={{display:'grid',gap:16}}>
    <div style={card}><h3>USER ACCOUNTS {users.read.state==='ready'?'('+users.read.value?.length+' returned; latest 500 maximum)':''}</h3>
      <ReadStatus read={users.read} refresh={users.refresh} label="user accounts"/>
      {users.read.value!==null&&<Table rows={users.read.value} cols={["id","email","phone","name","role","created_at"]}/>}
    </div>
    <div style={card}><h3>NEWSLETTER SUBSCRIBERS {subs.read.state==='ready'?'('+subs.read.value?.length+' returned; latest 1,000 maximum)':''}</h3>
      <ReadStatus read={subs.read} refresh={subs.refresh} label="newsletter subscribers"/>
      {subs.read.value!==null&&<Table rows={subs.read.value} cols={["email","created_at"]} exportKind={subs.read.state==='ready'?'subscribers':undefined}/>}
    </div>
  </div>;
}
function TrafficTab({onExpired}:{onExpired:()=>void}) {
  const {read,refresh}=useVerifiedView("traffic",verifiedTrafficRows,onExpired);
  const {days,paths,recent,previous,change}=trafficSummary(read.value||[]);
  const max = Math.max(1, ...days.map(([, v]) => v));
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ReadStatus read={read} refresh={refresh} label="traffic measurements"/>
      {read.value!==null&&<>
      <div style={card}>
        <h3 style={{ fontFamily: "inherit", marginTop: 0 }}>
          Page views · Last 30 complete days
        </h3>
        <p><strong>{recent.toLocaleString('en-KE')}</strong> views · {previous.toLocaleString('en-KE')} in the previous 30 days
          {change!==null&&<> ({change>0?'+':''}{change}%)</>}</p>
        <p>Counts include visits with reporting consent. Days follow Nairobi time. Repeat views count separately.</p>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            gap: 4,
            height: 140,
          }}
        >
          {days.map(([d, v]) => (
            <div
              key={d}
              title={`${d}: ${v}`}
              style={{
                flex: 1,
                background: C.cyan,
                border: "1px solid #bdb4ba",
                height: `${(v / max) * 100}%`,
                minHeight: 4,
              }}
            />
          ))}
          {!days.length && (
            <div style={{ fontSize: 13 }}>
              No consented page views recorded for this measurement period. This does not mean zero visitors.
            </div>
          )}
        </div>
      </div>
      <div style={card}>
        <h3 style={{ fontFamily: "inherit", marginTop: 0 }}>TOP PAGES</h3>
        {paths.map(([p, v]) => (
          <div
            key={p}
            style={{
              display: "flex",
              gap: 10,
              fontSize: 14,
              padding: "4px 0",
              borderBottom: "1px solid #eee",
            }}
          >
            <div style={{ flex: 1, fontWeight: 700 }}>{p}</div>
            <div>{v}</div>
          </div>
        ))}
      </div>
      </>}
    </div>
  );
}
