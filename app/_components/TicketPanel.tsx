'use client';
// Event-page ticket panel (Release 4, MOOKH-style). Prices and stock come from
// the server-resolved event truth the page already loaded; nothing here is
// trusted for payment. The order total shown is a display estimate only: the
// quote and order routes recompute every amount server-side.
//
// Handoff contract: Continue (only Continue: stepper clicks never write, so hold
// traffic stays at one write per buyer until the hold POST is load-tested)
// 1. POST /api/checkout/session with an empty body to get the guest cookie,
// 2. POST {eventId, lines:[{tier,qty}]} to place the server-side hold, reading
//    hold.expiresAt corrected by serverTime,
// 3. navigates to /checkout?event=<id>&tier=<index>&qty=<n>[&ref=<code>].
// A 409 that means "this selection cannot be bought" keeps the buyer here with
// an inline notice; any other failure (hold limits, busy, offline) still opens
// checkout, without a pill, and checkout re-checks stock on payment.
// One ticket type per order, because the order contract is
// {ticket:{eventId,tier,qty}}.
import {useCallback,useEffect,useId,useRef,useState,type MouseEvent,type ReactNode} from 'react';
import {defineCatalogue} from '@/lib/i18n/messages';
import {formatKes} from '@/lib/i18n/format';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {readHoldExpiry as readServerHoldExpiry} from '@/lib/client/paystack-checkout-attempt';
import {checkoutPayMessages,ticketIssueCodes} from './GuidedCheckout';
import {beginCheckout,ticketTierSelect,waitlistInterest} from '@/lib/analytics';
import {SITE} from '@/lib/site';
import {useInterfaceLanguage,useMessages} from '@/ui/i18n/LanguageProvider';
import {discoveryMessages} from '@/ui/i18n/catalogues/discovery';
import styles from './TicketPanel.module.css';

/** Owner has not confirmed these yet (build spec, Release 4 owner inputs). */
export const HOLD_MINUTES = 10;
export const MAX_TICKETS_PER_ORDER = 10;
/** Under this many seats a tier shows a remaining-stock note. */
export const LOW_STOCK_THRESHOLD = 20;
/** Under this the Held pill switches to the danger style. */
export const HOLD_DANGER_MS = 120_000;
/** A hold longer than this from the server is treated as malformed. */
const MAX_HOLD_MS = 30 * 60_000;
export const HOLD_STORAGE_KEY = 'ugt-ticket-hold:v1';

export type PanelTier = {
  /** Index into the server tier list; checkout and holds use the same index. */
  index:number;
  name:string;
  price:number;
  /** null when the tier has no tracked capacity. */
  remaining:number|null;
  sellable:boolean;
  min:number;
  max:number;
};
export type Selection = {tier:number;qty:number}|null;
export type StoredHold = {eventId:string;tier:number;qty:number;expiresAt:number};

/** Largest quantity one order may take from this tier. 0 = cannot be bought. */
export function tierLimit(tier:PanelTier):number {
  if (!tier.sellable) return 0;
  const cap = Math.min(MAX_TICKETS_PER_ORDER, Math.max(1, Math.floor(tier.max || MAX_TICKETS_PER_ORDER)), tier.remaining ?? Infinity);
  return cap >= Math.max(1, tier.min) ? Math.floor(cap) : 0;
}

/** Stepper arithmetic: + from 0 jumps to the tier minimum, - below it clears. */
export function stepQty(current:number,tier:PanelTier,direction:1|-1):number {
  const limit = tierLimit(tier), min = Math.max(1, tier.min);
  if (!limit) return 0;
  if (direction === 1) return current <= 0 ? min : Math.min(limit, current + 1);
  return current - 1 < min ? 0 : current - 1;
}

export function selectionSummary(tiers:readonly PanelTier[],selection:Selection):{count:number;total:number} {
  const tier = selection ? tiers.find(item => item.index === selection.tier) : undefined;
  return tier && selection ? {count:selection.qty,total:tier.price * selection.qty} : {count:0,total:0};
}

export function isSoldOut(tier:PanelTier):boolean {
  return tier.remaining !== null && tier.remaining < Math.max(1, tier.min);
}

export function lowStock(tier:PanelTier):number|null {
  return tier.sellable && tier.remaining !== null && tier.remaining > 0 && tier.remaining < LOW_STOCK_THRESHOLD ? tier.remaining : null;
}

export function startingPrice(tiers:readonly PanelTier[]):number|null {
  const prices = tiers.filter(tier => tierLimit(tier) > 0).map(tier => tier.price);
  return prices.length ? Math.min(...prices) : null;
}

/** A ?ref= on the event URL: a 24-hex account code or a promoter code (e.g. ABC).
 * Only passed through to checkout; the server validates it and never reprices. */
export function referralFromSearch(search:string):string {
  const ref = new URLSearchParams(search).get('ref')?.trim() || '';
  return /^[a-f0-9]{24}$/.test(ref) ? ref : /^[A-Za-z0-9][A-Za-z0-9_-]{2,23}$/.test(ref) ? ref.toUpperCase() : '';
}

export function checkoutHref(eventId:string,selection:NonNullable<Selection>,ref=''):string {
  const params = new URLSearchParams({event:eventId,tier:String(selection.tier),qty:String(selection.qty)});
  if (ref) params.set('ref',ref);
  return '/checkout?' + params.toString();
}

/** Hold refusals that mean this selection cannot be bought now: the buyer stays
 * on the panel. Every other outcome continues to checkout without a hold. */
export const BLOCKING_HOLD_CODES = ['insufficient_stock','max_10_per_order','below_min','above_max','tier_not_sellable','event_not_sellable'] as const;
export function blockingHoldCode(status:number,payload:unknown):(typeof BLOCKING_HOLD_CODES)[number]|null {
  const code = status === 409 && payload && typeof payload === 'object' ? (payload as {error?:unknown}).error : null;
  return typeof code === 'string' && (BLOCKING_HOLD_CODES as readonly string[]).includes(code) ? code as (typeof BLOCKING_HOLD_CODES)[number] : null;
}

/** Reads an optional hold expiry from the checkout-session reply. */
export function readHoldExpiry(payload:unknown,now:number):number|null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string,unknown>;
  const hold = record.hold && typeof record.hold === 'object' ? record.hold as Record<string,unknown> : {};
  const raw = record.expiresAt ?? record.expiryTimestamp ?? hold.expiresAt ?? hold.expiryTimestamp;
  let ms = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Date.parse(raw) : NaN;
  if (typeof raw === 'number' && raw < 1e12) ms = raw * 1000; // epoch seconds
  return Number.isFinite(ms) && ms > now && ms <= now + MAX_HOLD_MS ? ms : null;
}

export function parseStoredHold(raw:string|null,eventId:string,now:number):StoredHold|null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredHold>;
    if (value?.eventId !== eventId || !Number.isSafeInteger(value.tier) || !Number.isSafeInteger(value.qty)) return null;
    if (typeof value.expiresAt !== 'number' || value.expiresAt <= now || value.expiresAt > now + MAX_HOLD_MS) return null;
    if ((value.tier as number) < 0 || (value.qty as number) < 1 || (value.qty as number) > MAX_TICKETS_PER_ORDER) return null;
    return value as StoredHold;
  } catch {
    return null;
  }
}

/** "M:SS", never negative. */
export function formatHold(ms:number):string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`;
}

export function holdUrgency(ms:number):'warning'|'danger' {
  return ms < HOLD_DANGER_MS ? 'danger' : 'warning';
}

export function waitlistHref(eventName:string,tierName:string):string {
  const subject = `Waitlist: ${eventName} - ${tierName}`;
  const body = `Please add me to the waitlist for ${tierName} at ${eventName}.`;
  return `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const DOTS = ['var(--primary)','var(--accent-violet)','var(--accent-cyan)','var(--highlight)','var(--ok)'];

export const ticketPanelMessages = defineCatalogue({
  en:{
    title:'Tickets',perTicket:'per ticket',free:'Free',wanted:'Tickets wanted: {tier}',fewer:'One fewer ticket',more:'One more ticket',
    left:'Only {count} left',unavailable:'Not available online',waitlist:'Join waitlist',summaryTickets:'Tickets',summaryTotal:'Total',
    select:'Select Tickets',continue:'Continue to Checkout',opening:'Opening checkout…',
    note:'Nothing is charged yet.',held:'Held {time}',heldSr:'Tickets held: {minutes} min left',
    expired:'Your hold has ended. Choose your tickets again.',startingFrom:'Starting from {amount}',selection:'{count} × {tier}',
    close:'Close tickets',oneType:'One ticket type per order. Switched to {tier}.',maxReached:'Maximum {count} per order',selected:'{count} selected',
  },
  sw:{
    title:'Tiketi',perTicket:'kwa tiketi',free:'Bila malipo',wanted:'Tiketi unazotaka: {tier}',fewer:'Punguza tiketi moja',more:'Ongeza tiketi moja',
    left:'Zimebaki {count} tu',unavailable:'Haipatikani mtandaoni',waitlist:'Jiunge na orodha ya kusubiri',summaryTickets:'Tiketi',summaryTotal:'Jumla',
    select:'Chagua tiketi',continue:'Endelea kulipa',opening:'Inafungua malipo…',
    note:'Hakuna malipo bado.',held:'Imeshikiliwa {time}',heldSr:'Tiketi zimeshikiliwa: zimebaki dakika {minutes}',
    expired:'Muda wa kushikilia umeisha. Chagua tiketi zako tena.',startingFrom:'Kuanzia {amount}',selection:'{count} × {tier}',
    close:'Funga tiketi',oneType:'Aina moja ya tiketi kwa kila oda. Imebadilishwa kuwa {tier}.',maxReached:'Upeo ni {count} kwa kila oda',selected:'{count} zimechaguliwa',
  },
  fr:{
    title:'Billets',perTicket:'par billet',free:'Gratuit',wanted:'Billets souhaités : {tier}',fewer:'Un billet de moins',more:'Un billet de plus',
    left:{one:'Plus que {count} billet',other:'Plus que {count} billets'},unavailable:'Indisponible en ligne',waitlist:'Rejoindre la liste d’attente',summaryTickets:'Billets',summaryTotal:'Total',
    select:'Choisir des billets',continue:'Continuer vers le paiement',opening:'Ouverture du paiement…',
    note:'Aucun débit pour l’instant.',held:'Réservé {time}',heldSr:'Billets réservés : {minutes} min restantes',
    expired:'Votre réservation a expiré. Choisissez à nouveau vos billets.',startingFrom:'À partir de {amount}',selection:'{count} × {tier}',
    close:'Fermer les billets',oneType:'Un seul type de billet par commande. Remplacé par {tier}.',maxReached:'Maximum {count} par commande',selected:'{count} sélectionné(s)',
  },
  'zh-Hans':{
    title:'门票',perTicket:'每张',free:'免费',wanted:'所需门票：{tier}',fewer:'减少一张',more:'增加一张',
    left:'仅剩 {count} 张',unavailable:'不支持在线购买',waitlist:'加入候补名单',summaryTickets:'门票',summaryTotal:'合计',
    select:'选择门票',continue:'继续结账',opening:'正在打开结账…',
    note:'目前不会扣款。',held:'已保留 {time}',heldSr:'门票已保留：剩余 {minutes} 分钟',
    expired:'保留已结束，请重新选择门票。',startingFrom:'{amount} 起',selection:'{count} × {tier}',
    close:'关闭门票',oneType:'每笔订单仅限一种门票，已切换为 {tier}。',maxReached:'每笔订单最多 {count} 张',selected:'已选 {count} 张',
  },
  ru:{
    title:'Билеты',perTicket:'за билет',free:'Бесплатно',wanted:'Нужно билетов: {tier}',fewer:'На один билет меньше',more:'На один билет больше',
    left:'Осталось: {count}',unavailable:'Недоступно онлайн',waitlist:'Встать в лист ожидания',summaryTickets:'Билеты',summaryTotal:'Итого',
    select:'Выбрать билеты',continue:'Перейти к оплате',opening:'Открываем оплату…',
    note:'Пока ничего не списано.',held:'Бронь {time}',heldSr:'Билеты забронированы: осталось {minutes} мин.',
    expired:'Бронь истекла. Выберите билеты снова.',startingFrom:'От {amount}',selection:'{count} × {tier}',
    close:'Закрыть билеты',oneType:'Один тип билета на заказ. Выбран {tier}.',maxReached:'Не более {count} на заказ',selected:'Выбрано: {count}',
  },
  es:{
    title:'Entradas',perTicket:'por entrada',free:'Gratis',wanted:'Entradas deseadas: {tier}',fewer:'Una entrada menos',more:'Una entrada más',
    left:{one:'Solo queda {count}',other:'Solo quedan {count}'},unavailable:'No disponible en línea',waitlist:'Unirse a la lista de espera',summaryTickets:'Entradas',summaryTotal:'Total',
    select:'Seleccionar entradas',continue:'Continuar al pago',opening:'Abriendo el pago…',
    note:'Aún no se cobra nada.',held:'Reservado {time}',heldSr:'Entradas reservadas: quedan {minutes} min',
    expired:'Tu reserva ha terminado. Elige tus entradas de nuevo.',startingFrom:'Desde {amount}',selection:'{count} × {tier}',
    close:'Cerrar entradas',oneType:'Un tipo de entrada por pedido. Cambiado a {tier}.',maxReached:'Máximo {count} por pedido',selected:'{count} seleccionadas',
  },
});

function readStorage(key:string):string|null {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
}
function writeStorage(key:string,value:string|null){
  try { if (value === null) window.sessionStorage.removeItem(key); else window.sessionStorage.setItem(key,value); } catch { /* private mode: the hold still shows until reload */ }
}

export function TicketPanel({eventId,eventSlug,eventName,dateLine,tiers,footer}:{
  eventId:string;eventSlug:string;eventName:string;dateLine?:ReactNode;tiers:PanelTier[];footer?:ReactNode;
}) {
  const t = useMessages(ticketPanelMessages), d = useMessages(discoveryMessages), pay = useMessages(checkoutPayMessages);
  const {locale} = useInterfaceLanguage();
  const money = (value:number) => value === 0 ? t('free') : formatKes(value,locale) ?? '';
  const titleId = useId(), noteId = useId();
  const [selection,setSelection] = useState<Selection>(null);
  const [notice,setNotice] = useState(''),[expired,setExpired] = useState(false);
  const [hold,setHold] = useState<number|null>(null);
  const [now,setNow] = useState(0);
  const [busy,setBusy] = useState(false);
  const [sheetOpen,setSheetOpen] = useState(false);
  const panelRef = useRef<HTMLElement|null>(null), closeRef = useRef<HTMLButtonElement|null>(null), opener = useRef<HTMLElement|null>(null);

  // A hold persisted before navigating to checkout survives Back (and bfcache).
  const restore = useCallback(() => {
    const stored = parseStoredHold(readStorage(HOLD_STORAGE_KEY),eventId,Date.now());
    setBusy(false);
    if (!stored) return;
    const tier = tiers.find(item => item.index === stored.tier);
    if (tier && stored.qty <= tierLimit(tier)) setSelection({tier:stored.tier,qty:stored.qty});
    setNow(Date.now());setHold(stored.expiresAt);
  },[eventId,tiers]);
  useEffect(() => {
    restore();
    const onShow = (event:PageTransitionEvent) => { if (event.persisted) restore(); };
    window.addEventListener('pageshow',onShow);
    return () => window.removeEventListener('pageshow',onShow);
  },[restore]);

  useEffect(() => {
    if (hold === null) return;
    const tick = () => {
      const current = Date.now();setNow(current);
      if (current >= hold) {setHold(null);writeStorage(HOLD_STORAGE_KEY,null);setExpired(true);}
    };
    const timer = window.setInterval(tick,1000);
    return () => window.clearInterval(timer);
  },[hold]);

  // Bottom sheet: focus, Escape, scroll lock, and closing on a desktop resize.
  useEffect(() => {
    if (!sheetOpen) return;
    const returnTo = opener.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const desktop = window.matchMedia('(min-width: 768px)');
    const close = () => setSheetOpen(false);
    const onKey = (event:KeyboardEvent) => {
      if (event.key === 'Escape') {event.preventDefault();close();return;}
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])'));
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {event.preventDefault();last.focus();}
      else if (!event.shiftKey && document.activeElement === last) {event.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',onKey);
    desktop.addEventListener('change',close);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown',onKey);
      desktop.removeEventListener('change',close);
      returnTo?.focus();
    };
  },[sheetOpen]);

  function change(tier:PanelTier,direction:1|-1){
    const current = selection?.tier === tier.index ? selection.qty : 0;
    const qty = stepQty(current,tier,direction);
    setExpired(false);
    // A hold covers the quantity sent to checkout; a new choice is not held yet.
    // Clearing the selection gives the seats back now instead of at expiry.
    if (hold !== null && qty !== current) {
      setHold(null);writeStorage(HOLD_STORAGE_KEY,null);
      if (qty === 0) void fetchWithTimeout('/api/checkout/session',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({eventId,lines:[]})},5000).catch(() => null);
    }
    if (direction === 1 && selection && selection.tier !== tier.index && qty > 0) setNotice(t('oneType',{tier:tier.name}));
    else setNotice(qty >= tierLimit(tier) && qty > 0 && direction === 1 ? t('maxReached',{count:tierLimit(tier)}) : '');
    if (direction === 1 && qty > current) ticketTierSelect(eventSlug,tier.name);
    if (qty > 0) setSelection({tier:tier.index,qty});
    else if (selection?.tier === tier.index) setSelection(null);
  }

  async function proceed(event:MouseEvent<HTMLAnchorElement>){
    if (!selection) return;
    event.preventDefault();
    if (busy) return;
    const tier = tiers.find(item => item.index === selection.tier);
    if (!tier) return;
    setBusy(true);setNotice('');
    const href = checkoutHref(eventId,selection,referralFromSearch(window.location.search));
    let blocked:ReturnType<typeof blockingHoldCode> = null;
    try {
      // 1. Guest scope (empty body). Holds are refused without it.
      const session = await fetchWithTimeout('/api/checkout/session',{method:'POST',credentials:'same-origin'},5000);
      if (session.ok) {
        // 2. Server-side hold for exactly this selection; the server prices it.
        const response = await fetchWithTimeout('/api/checkout/session',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({eventId,lines:[{tier:selection.tier,qty:selection.qty}]})},5000);
        const payload = await response.json().catch(() => null);
        const expiresAt = response.ok ? readServerHoldExpiry(payload,eventId) : null;
        if (expiresAt) {
          writeStorage(HOLD_STORAGE_KEY,JSON.stringify({eventId,tier:selection.tier,qty:selection.qty,expiresAt} satisfies StoredHold));
          setNow(Date.now());setHold(expiresAt);
        }
        blocked = blockingHoldCode(response.status,payload);
      }
    } catch {
      // Offline or slow: checkout creates the session itself and re-checks stock.
    }
    if (blocked) {
      const issue = ticketIssueCodes[blocked];
      setBusy(false);setNotice(issue ? pay(issue.key,issue.values) : t('unavailable'));
      return;
    }
    beginCheckout(eventSlug,Array.from({length:selection.qty},() => ({name:tier.name,price:tier.price})));
    window.location.assign(href);
  }

  const summary = selectionSummary(tiers,selection);
  const from = startingPrice(tiers);
  const holdLeft = hold === null ? 0 : Math.max(0,hold - now);
  const urgency = holdUrgency(holdLeft);
  const selectedTier = selection ? tiers.find(item => item.index === selection.tier) : undefined;

  return <>
    {sheetOpen&&<button type="button" className={styles.backdrop} aria-label={t('close')} tabIndex={-1} onClick={() => setSheetOpen(false)}/>}
    <section ref={panelRef} id="tickets" className={`${styles.panel} ${sheetOpen?styles.sheetOpen:''}`} aria-labelledby={titleId}
      role={sheetOpen?'dialog':undefined} aria-modal={sheetOpen||undefined} data-ticket-panel="">
      <header className={styles.head}>
        <div>
          <h2 id={titleId} className={styles.title}>{t('title')}</h2>
          {dateLine&&<p className={styles.date}>{dateLine}</p>}
        </div>
        <div className={styles.headEnd}>
          {hold!==null&&holdLeft>0&&<p className={`${styles.hold} ${urgency==='danger'?styles.holdDanger:''}`} data-urgency={urgency} aria-live="polite" aria-atomic="true">
            <span aria-hidden="true">{t('held',{time:formatHold(holdLeft)})}</span>
            <span className={styles.srOnly}>{t('heldSr',{minutes:Math.ceil(holdLeft/60_000)})}</span>
          </p>}
          {sheetOpen&&<button ref={closeRef} type="button" className={styles.close} aria-label={t('close')} onClick={() => setSheetOpen(false)}><span aria-hidden="true">×</span></button>}
        </div>
      </header>
      <ul className={styles.tiers} role="list">
        {tiers.map((tier,position) => {
          const qty = selection?.tier === tier.index ? selection.qty : 0, limit = tierLimit(tier), soldOut = isSoldOut(tier), left = lowStock(tier);
          const labelId = `${titleId}-tier-${tier.index}`;
          return <li key={tier.index} className={`${styles.tier} ${qty?styles.selected:''}`} data-selected={qty>0||undefined}>
            <div className={styles.tierHead}>
              <span className={styles.dot} style={{background:DOTS[position % DOTS.length]}} aria-hidden="true"/>
              <h3 id={labelId} className={styles.tierName} lang="en-KE">{tier.name}</h3>
              {qty>0&&<span className={styles.count}><span aria-hidden="true">×{qty}</span><span className={styles.srOnly}>{t('selected',{count:qty})}</span></span>}
            </div>
            {left!==null&&<p className={styles.stock}>{t('left',{count:left})}</p>}
            <div className={styles.tierBody}>
              <p className={styles.price}><strong>{money(tier.price)}</strong><span>{t('perTicket')}</span></p>
              {limit>0?<div className={styles.stepper} role="group" aria-label={t('wanted',{tier:tier.name})}>
                <button type="button" className={styles.step} aria-label={t('fewer')} disabled={qty===0} onClick={() => change(tier,-1)}><span aria-hidden="true">−</span></button>
                <output className={styles.qty} aria-live="polite">{qty}</output>
                <button type="button" className={styles.step} aria-label={t('more')} disabled={qty>=limit} onClick={() => change(tier,1)}><span aria-hidden="true">+</span></button>
              </div>:<div className={styles.closed}>
                <strong>{soldOut?d('status.sold_out'):t('unavailable')}</strong>
                {soldOut&&<a href={waitlistHref(eventName,tier.name)} onClick={() => waitlistInterest(eventSlug)}>{t('waitlist')}</a>}
              </div>}
            </div>
          </li>;
        })}
      </ul>
      <p className={styles.notice} role="status">{expired?t('expired'):notice}</p>
      <dl className={styles.summary}>
        <div><dt>{t('summaryTickets')}</dt><dd>{summary.count}</dd></div>
        <div><dt>{t('summaryTotal')}</dt><dd>{money(summary.total)}</dd></div>
      </dl>
      {selection&&selectedTier
        ?<a className={styles.cta} href={checkoutHref(eventId,selection)} onClick={proceed} aria-busy={busy||undefined} aria-describedby={noteId}>{busy?t('opening'):t('continue')}</a>
        :<button type="button" className={styles.cta} disabled aria-describedby={noteId}>{t('select')}</button>}
      <p id={noteId} className={styles.note}>{t('note')}</p>
      <div className={styles.footer}>
        <a href="/ticket-terms">{d('details.ticketTerms')}</a>
        <a href="/refund-policy">{d('details.refunds')}</a>
      </div>
      {footer&&<div className={styles.footer}>{footer}</div>}
    </section>
    <div className={styles.bar} data-ticket-bar="" aria-hidden={sheetOpen||undefined}>
      <p className={styles.barPrice}>{selection&&selectedTier
        ?<><span>{t('selection',{count:selection.qty,tier:selectedTier.name})}</span><strong>{money(summary.total)}</strong></>
        :from!==null&&<strong>{t('startingFrom',{amount:money(from)})}</strong>}</p>
      <a className={styles.barButton} href="#tickets" aria-haspopup="dialog" aria-expanded={sheetOpen} tabIndex={sheetOpen?-1:undefined}
        onClick={event => {event.preventDefault();opener.current=event.currentTarget;setSheetOpen(true);}}>{d('event.getTickets')}</a>
    </div>
  </>;
}
