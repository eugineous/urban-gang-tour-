'use client';

import {useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {usePathname} from 'next/navigation';
import {Bell, BellRinging, Export, PlusSquare, X} from '@phosphor-icons/react';
import {automaticPopupWasShown, markAutomaticPopupShown} from '@/lib/client/automatic-popup';
import {NotificationCard} from '@/app/_components/Notify/NotificationCard';
import {notify} from '@/app/_components/Notify/store';
import {inlinePromptMode, isStoryPath, OFFERED_TOPICS, pageEditionTopic, pageViews, pushEnvironment, pushSnoozed, recordPageView, recordStoryRead, snoozePush, TOPIC_LABELS, type EnableResult, type OfferedTopic, type PushTopic} from '@/app/_components/Notify/push-client';
import {bellPanelMode, closePushPanel, openPushPanel, orderTopics, parseValueMoment, pushPromptAllowedOn, pushUiServerSnapshot, pushUiSnapshot, savedTopics, setAlertsOn, softPromptMode, subscribePushUi, VALUE_MOMENT_EVENT, type ExternalMoment, type PanelMode, type PanelState} from '@/lib/client/push-prompt';
import {currentSubscription, pushConfig, turnOffAlerts, turnOnAlerts, updateAlertTopics, type PushConfig} from '@/lib/client/push-subscription';
import styles from '@/app/_components/Notify/Notify.module.css';
import own from './PushPrompt.module.css';

export const PUSH_PROMPT_ID = 'push:optin';
export const PUSH_PANEL_ID = 'push-panel';
export const SETTINGS_PATH = '/settings/notifications';
export const TITLE = 'Get Breaking News alerts from Urban News';
const BODY = 'Only the biggest stories, never more than three alerts a day per edition. Choose your topics.';
export const IOS_TITLE = 'Get Breaking News alerts on iPhone';
const IOS_BODY = 'Alerts work in the Urban News Home Screen app. Add it once, then turn alerts on from there.';
const ON_TITLE = 'Breaking News alerts are on';
const BLOCKED_TITLE = 'Alerts are blocked';
const BLOCKED_BODY = 'Your browser blocks notifications for this site. Allow them in your browser’s site settings, then come back here.';
const CHOOSE_ONE = 'Choose at least one topic to turn alerts on.';
const STORY_READ_MS = 30_000;
const PURCHASE_DELAY_MS = 1500;
const PURCHASE_PAGE = /^\/pay\/success\/?$/;

function announce(result:EnableResult) {
  if (result === 'subscribed') notify({id:'push:result', tone:'success', title:ON_TITLE, body:'Change topics or turn them off any time in Notification settings.', action:{label:'Settings', href:SETTINGS_PATH}});
  else if (result === 'denied') notify({id:'push:result', tone:'info', title:BLOCKED_TITLE, body:'Your browser blocks notifications for this site. You can allow them in site settings.', duration:9000});
  else if (result === 'failed') notify({id:'push:result', tone:'error', title:'Couldn’t turn on alerts', body:'Please check your connection and try again later.', duration:9000});
  else snoozePush();
}

type ChoiceState = {topics:PushTopic[]; missing:boolean};
/**
 * One prompt's topic choice. The click handler reads it synchronously (the
 * permission request must stay inside the click) and the toggles render from
 * it. Only offered topics can be chosen, always in display order.
 */
export function topicChoice(initial:readonly PushTopic[], offered:readonly PushTopic[] = OFFERED_TOPICS) {
  const keep = (topics:readonly PushTopic[]) => orderTopics(topics, offered);
  let state:ChoiceState = {topics:keep(initial), missing:false};
  const listeners = new Set<() => void>();
  const set = (change:Partial<ChoiceState>) => {
    const topics = change.topics ? keep(change.topics) : state.topics;
    state = {...state, ...change, topics};
    listeners.forEach(listener => listener());
  };
  return {
    get:() => state,
    set,
    toggle:(topic:PushTopic, on:boolean) => set({topics:on ? [...state.topics, topic] : state.topics.filter(value => value !== topic), missing:false}),
    /** The chosen topics, or null after flagging that one must be picked. */
    require:():PushTopic[]|null => {
      if (state.topics.length) return state.topics;
      set({missing:true});
      return null;
    },
    subscribe:(listener:() => void) => {listeners.add(listener); return () => {listeners.delete(listener);};},
  };
}
type TopicChoice = ReturnType<typeof topicChoice>;

/** Edition chips for the in-flow end-of-story card. */
function TopicChips({choice, offered}:{choice:TopicChoice; offered:readonly PushTopic[]}) {
  const {topics, missing} = useSyncExternalStore(choice.subscribe, choice.get, choice.get);
  return <fieldset className={styles.topics}>
    <legend>Alert topics</legend>
    {offered.map(topic => <label key={topic} className={styles.topic}>
      <input type="checkbox" checked={topics.includes(topic)} onChange={event => choice.toggle(topic, event.target.checked)} />
      <span>{TOPIC_LABELS[topic]}</span>
    </label>)}
    {missing ? <p className={styles.hint} role="alert">{CHOOSE_ONE}</p> : null}
  </fieldset>;
}

/** Switch-style topic toggles for the panel and the settings page. */
export function TopicToggles({choice, offered, disabled = false}:{choice:TopicChoice; offered:readonly PushTopic[]; disabled?:boolean}) {
  const {topics, missing} = useSyncExternalStore(choice.subscribe, choice.get, choice.get);
  const hintId = useId();
  return <fieldset className={own.toggles} disabled={disabled} aria-describedby={missing ? hintId : undefined}>
    <legend className={own.legend}>Alert topics</legend>
    {offered.map(topic => <label key={topic} className={own.toggle}>
      <span>{TOPIC_LABELS[topic]}</span>
      <input className={own.switch} type="checkbox" role="switch" checked={topics.includes(topic)} onChange={event => choice.toggle(topic, event.target.checked)} />
      <span className={own.track} aria-hidden="true" />
    </label>)}
    {missing ? <p id={hintId} className={own.hint} role="alert">{CHOOSE_ONE}</p> : null}
  </fieldset>;
}

/** Add to Home Screen coach-mark: Share, then Add to Home Screen. No permission call. */
export function IosCoachMark() {
  return <ol className={own.steps} aria-label="How to add Urban News to your Home Screen">
    <li><span className={own.stepIcon} aria-hidden="true"><Export size={20} weight="bold" /></span><span>Tap <strong>Share</strong> in Safari’s toolbar.</span></li>
    <li><span className={own.stepIcon} aria-hidden="true"><PlusSquare size={20} weight="bold" /></span><span>Choose <strong>Add to Home Screen</strong>, then tap Add.</span></li>
    <li><span className={own.stepIcon} aria-hidden="true"><Bell size={20} weight="bold" /></span><span>Open Urban News from your Home Screen and turn alerts on.</span></li>
  </ol>;
}

function IosSteps() {
  return <ol className={styles.steps}><li>Tap Share in Safari.</li><li>Choose Add to Home Screen, then open Urban News from it.</li></ol>;
}

/** Opens the soft prompt for a purchase or an event follow, when allowed. */
async function openForMoment(kind:ExternalMoment, path:string) {
  const config = await pushConfig();
  if (!config || pushUiSnapshot().panel.open) return;
  const mode = softPromptMode({kind}, {path, env:pushEnvironment(), snoozed:pushSnoozed(), popupShown:automaticPopupWasShown(), configured:true});
  if (mode === 'hidden') return;
  markAutomaticPopupShown();
  openPushPanel({mode, origin:'auto', publicKey:config.publicKey, topics:config.topics, preselect:config.topics.includes('events') ? ['events'] : []});
}

/**
 * The soft ask. Never on load and never on the first page of a visit: it opens
 * after a value moment (the second story read, a paid ticket confirmation on
 * /pay/success, or following an event) and only when /api/push/config says
 * push is configured. Bottom sheet on phones, a 360px card under the header
 * bell on desktop. Notification.requestPermission runs only inside "Turn on".
 */
export function PushPrompt() {
  const path = usePathname() || '/';
  // A route change closes a panel left open on the previous page (no snooze).
  useEffect(() => () => closePushPanel(), [path]);
  useEffect(() => {
    const views = recordPageView();
    if (!isStoryPath(path)) return;
    let cancelled = false;
    const show = async (storiesRead:number) => {
      const config = await pushConfig();
      if (cancelled || !config || pushUiSnapshot().panel.open) return;
      const mode = softPromptMode({kind:'story-read', storiesRead, views:Math.max(views, pageViews())}, {path, env:pushEnvironment(), snoozed:pushSnoozed(), popupShown:automaticPopupWasShown(), configured:true});
      if (mode === 'hidden') return;
      markAutomaticPopupShown();
      const edition = pageEditionTopic(path);
      openPushPanel({mode, origin:'auto', publicKey:config.publicKey, topics:config.topics, preselect:edition ? [edition] : []});
    };
    // A story counts as read at 60% scrolled or 30 seconds on screen.
    const slug = path.replace(/^\/news\/|\/$/g, '');
    let done = false;
    const read = () => {
      if (done) return;
      done = true;
      const storiesRead = recordStoryRead(slug);
      cleanup();
      void show(storiesRead);
    };
    const onScroll = () => {
      const doc = document.documentElement;
      if (doc.scrollHeight > 0 && (scrollY + innerHeight) / doc.scrollHeight >= 0.6 && scrollY > 0) read();
    };
    let visibleSince = document.hidden ? 0 : Date.now(), dwell = 0;
    const tick = () => {
      if (!document.hidden && visibleSince) dwell += Date.now() - visibleSince;
      visibleSince = document.hidden ? 0 : Date.now();
      if (dwell >= STORY_READ_MS) read();
    };
    const interval = setInterval(tick, 2000);
    const cleanup = () => {clearInterval(interval); removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', tick);};
    addEventListener('scroll', onScroll, {passive:true});
    document.addEventListener('visibilitychange', tick);
    return () => {cancelled = true; cleanup();};
  }, [path]);
  // A completed purchase: the paid confirmation marks itself with
  // data-payment-state="success" once the server reports the order paid.
  useEffect(() => {
    if (!PURCHASE_PAGE.test(path) || typeof MutationObserver === 'undefined') return;
    let done = false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const check = () => {
      if (done || !document.querySelector('[data-payment-state="success"]')) return;
      done = true;
      observer.disconnect();
      timer = setTimeout(() => void openForMoment('purchase', location.pathname), PURCHASE_DELAY_MS);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['data-payment-state']});
    check();
    return () => {done = true; observer.disconnect(); clearTimeout(timer);};
  }, [path]);
  // Other surfaces report value moments (following an event, a purchase).
  useEffect(() => {
    const listener = (event:Event) => {
      const kind = parseValueMoment((event as CustomEvent).detail);
      if (kind) void openForMoment(kind, location.pathname);
    };
    addEventListener(VALUE_MOMENT_EVENT, listener);
    return () => removeEventListener(VALUE_MOMENT_EVENT, listener);
  }, []);
  // The onboarding's "Turn on alerts" button asks for the prompt explicitly, so
  // the visit budget, page count and snooze do not apply; browser support does.
  // Permission is still requested only from the panel's own "Turn on" click.
  useEffect(() => {
    let live = true;
    const open = () => {
      const env = pushEnvironment();
      if (env.permission === 'denied') {announce('denied'); return;}
      const mode = inlinePromptMode(env, false);
      if (mode === 'hidden') {
        notify({id:'push:result', tone:'info', title:'Alerts aren’t available here', body:env.permission === 'granted' ? 'This browser already allows notifications from Urban News.' : 'This browser can’t receive Breaking News alerts.', duration:9000});
        return;
      }
      void pushConfig().then(config => {
        if (!live) return;
        if (!config) {notify({id:'push:result', tone:'info', title:'Alerts aren’t available yet', body:'Breaking News alerts are not switched on for Urban News yet. Please check back soon.', duration:9000}); return;}
        const edition = pageEditionTopic(location.pathname);
        openPushPanel({mode, origin:'onboarding', publicKey:config.publicKey, topics:config.topics, preselect:edition ? [edition] : []});
      });
    };
    addEventListener('ugt:push-prompt', open);
    return () => {live = false; removeEventListener('ugt:push-prompt', open);};
  }, []);
  return <PushPanel />;
}

function PushPanel() {
  const {panel} = useSyncExternalStore(subscribePushUi, pushUiSnapshot, pushUiServerSnapshot);
  if (!panel.open) return null;
  // Keyed by each opening so its state, focus and position start fresh.
  return <PanelSurface key={panel.opened} panel={panel} />;
}

type OpenPanel = Extract<PanelState, {open:true}>;
type Status = 'idle'|'working'|'subscribed'|'denied'|'failed'|'saved'|'save-failed'|'off-failed'|'not-subscribed';
const MESSAGES:Partial<Record<Status, string>> = {
  failed:'Couldn’t turn on alerts. Check your connection and try again.',
  saved:'Topics saved.',
  'save-failed':'Couldn’t save your topics. Please try again.',
  'off-failed':'Couldn’t turn alerts off. Please try again.',
  'not-subscribed':'This browser is no longer subscribed. Turn alerts on again.',
};

/** One opening of the panel. Exported for render tests; the app mounts it through PushPrompt. */
export function PanelSurface({panel}:{panel:OpenPanel}) {
  const ref = useRef<HTMLElement>(null);
  const focusInside = useRef(false), skipRestore = useRef(false);
  const titleId = useId(), bodyId = useId();
  const [mode, setMode] = useState<PanelMode>(panel.mode);
  const [status, setStatus] = useState<Status>('idle');
  const [anchor, setAnchor] = useState<{top:number; right:number}|null>(null);
  const [choice] = useState(() => topicChoice(panel.mode === 'manage' ? (savedTopics() ?? []) : panel.preselect, panel.topics));
  // Read inside the Escape/outside listeners without re-subscribing them.
  const latest = useRef({mode, status});
  useEffect(() => {latest.current = {mode, status};}, [mode, status]);

  // Desktop: sit 10px under the header bell, right-aligned to it.
  useLayoutEffect(() => {
    const place = () => {
      const bell = document.querySelector<HTMLElement>('[data-push-bell]');
      const rect = bell && bell.getClientRects().length ? bell.getBoundingClientRect() : null;
      setAnchor(rect ? {top:Math.round(rect.bottom + 10), right:Math.max(16, Math.round(innerWidth - rect.right))} : null);
    };
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, []);

  // Focus: a reader who opened it (bell) lands on the first control; an
  // automatic prompt focuses the dialog itself so it is announced. Closing
  // returns focus to where the reader was, but never steals it from elsewhere.
  useEffect(() => {
    const node = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = panel.origin === 'bell' ? node?.querySelector<HTMLElement>('input:not(:disabled), button:not([data-panel-close])') : null;
    (first || node)?.focus({preventScroll:true});
    focusInside.current = true;
    return () => {
      const active = document.activeElement;
      if (skipRestore.current || (!focusInside.current && active && active !== document.body)) return;
      const bell = document.querySelector<HTMLElement>('[data-push-bell]');
      const target = panel.origin === 'bell' && bell?.getClientRects().length ? bell : previous;
      if (target?.isConnected && target.getClientRects().length) target.focus({preventScroll:true});
    };
  }, [panel.origin]);

  useEffect(() => {
    const onKey = (event:KeyboardEvent) => {if (event.key === 'Escape' && !event.defaultPrevented) dismiss();};
    // The bell's card closes on an outside click; an automatic prompt does
    // not, so a stray tap never counts as "Not now".
    const onPointer = (event:PointerEvent) => {
      if (panel.origin !== 'bell') return;
      const target = event.target;
      if (target instanceof Node && ref.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-push-bell]')) return;
      // The reader is moving to something else: leave focus with them.
      skipRestore.current = true;
      closePushPanel();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer, true);};
    // dismiss reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel.origin]);

  /** Close button and Escape. An unanswered automatic ask counts as "Not now". */
  function dismiss() {
    const {mode:current, status:now} = latest.current;
    if (panel.origin !== 'bell' && (current === 'push' || current === 'install-hint') && now !== 'subscribed') snoozePush();
    closePushPanel();
  }
  function notNow() {snoozePush(); closePushPanel();}

  function turnOn() {
    if (status === 'working') return;
    const topics = choice.require();
    if (!topics) return;
    setStatus('working');
    // Synchronous call: the permission request happens inside this click.
    void turnOnAlerts(panel.publicKey, topics).then(result => {
      if (result === 'dismissed') {snoozePush(); closePushPanel(); return;}
      setStatus(result);
    });
  }

  function saveTopics() {
    if (status === 'working') return;
    const topics = choice.require();
    if (!topics) return;
    setStatus('working');
    void updateAlertTopics(topics).then(result => {
      if (result === 'not-subscribed') {setAlertsOn(false); setMode('push');}
      setStatus(result === 'saved' ? 'saved' : result === 'not-subscribed' ? 'not-subscribed' : 'save-failed');
    });
  }

  function turnOff() {
    if (status === 'working') return;
    setStatus('working');
    void turnOffAlerts().then(ok => {
      if (!ok) {setStatus('off-failed'); return;}
      closePushPanel();
      notify({id:'push:result', tone:'info', title:'Breaking News alerts are off', body:'You can turn them on again from the bell or Notification settings.'});
    });
  }

  const working = status === 'working';
  const subscribed = status === 'subscribed';
  const denied = status === 'denied' || mode === 'blocked';
  const title = mode === 'install-hint' ? IOS_TITLE : denied ? BLOCKED_TITLE : subscribed || mode === 'manage' ? ON_TITLE : TITLE;
  const body = mode === 'install-hint' ? IOS_BODY
    : denied ? BLOCKED_BODY
    : subscribed ? 'You’ll get only the biggest stories, never more than three a day per edition.'
    : mode === 'manage' ? 'Choose what Urban News alerts you about on this device.'
    : BODY;
  const message = MESSAGES[status] ?? '';
  const style = anchor ? {'--push-top':`${anchor.top}px`, '--push-right':`${anchor.right}px`} as React.CSSProperties : undefined;

  return <div className={own.layer} style={style} data-anchored={anchor ? 'true' : undefined}>
    <section ref={ref} id={PUSH_PANEL_ID} className={own.panel} role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={bodyId}
      tabIndex={-1} data-mode={mode} data-origin={panel.origin}
      onFocus={() => {focusInside.current = true;}}
      onBlur={event => {if (!ref.current?.contains(event.relatedTarget as Node|null)) focusInside.current = false;}}>
      <span className={own.grabber} aria-hidden="true" />
      <div className={own.head}>
        <span className={own.badge} aria-hidden="true">{mode === 'install-hint' ? <PlusSquare size={22} weight="bold" /> : <BellRinging size={22} weight="bold" />}</span>
        <h2 id={titleId} className={own.title}>{title}</h2>
        <button type="button" className={own.close} data-panel-close aria-label="Close alerts panel" onClick={dismiss}><X size={18} weight="bold" aria-hidden="true" /></button>
      </div>
      <p id={bodyId} className={own.body}>{body}</p>

      {mode === 'install-hint' ? <IosCoachMark />
        : !denied && !subscribed ? <TopicToggles choice={choice} offered={panel.topics} disabled={working} /> : null}

      <p className={own.status} role="status" aria-live="polite">{message}</p>

      <div className={own.actions}>
        {mode === 'install-hint' ? <button type="button" className={own.primary} onClick={() => {if (panel.origin !== 'bell') snoozePush(); closePushPanel();}}>Got it</button>
          : denied || subscribed ? <button type="button" className={own.primary} onClick={closePushPanel}>{subscribed ? 'Done' : 'Close'}</button>
          : mode === 'manage' ? <>
            <button type="button" className={own.primary} aria-disabled={working || undefined} onClick={saveTopics}>{working ? 'Saving…' : 'Save topics'}</button>
            <button type="button" className={own.ghost} aria-disabled={working || undefined} onClick={turnOff}>Turn off alerts</button>
          </>
          : <>
            <button type="button" className={own.primary} aria-disabled={working || undefined} onClick={turnOn}>{working ? 'Turning on…' : 'Turn on'}</button>
            <button type="button" className={own.ghost} onClick={notNow}>Not now</button>
          </>}
      </div>
      {mode !== 'install-hint' ? <a className={own.manage} href={SETTINGS_PATH} onClick={() => closePushPanel()}>Notification settings</a> : null}
    </section>
  </div>;
}

/**
 * One config read and one subscription check per page, shared by the header
 * bell and the phone menu entry (both mount on every public page). A "not
 * configured" or failed read is not kept, so the next page asks again.
 */
let entryCheck:Promise<PushConfig|null>|undefined;
function loadAlertEntry():Promise<PushConfig|null> {
  entryCheck ??= pushConfig().then(async value => {
    if (!value) {entryCheck = undefined; return null;}
    const env = pushEnvironment();
    if (env.supported && env.permission === 'granted') setAlertsOn(Boolean(await currentSubscription()));
    return value;
  });
  return entryCheck;
}
/** Test helper. */
export function resetAlertEntry() {entryCheck = undefined;}

/**
 * What a reader-opened entry point (bell or phone menu) shows: null until
 * /api/push/config says push is configured, on transaction routes, and on
 * browsers that cannot receive alerts (an iPhone outside the Home Screen app
 * still gets the Add to Home Screen coach-mark).
 */
function useAlertEntry(path:string) {
  const {panel, alertsOn} = useSyncExternalStore(subscribePushUi, pushUiSnapshot, pushUiServerSnapshot);
  const [config, setConfig] = useState<PushConfig|null>(null);
  const allowed = pushPromptAllowedOn(path);
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    void loadAlertEntry().then(value => {if (live && value) setConfig(value);});
    return () => {live = false;};
  }, [allowed]);
  const mode = allowed && config ? bellPanelMode(pushEnvironment(), alertsOn === true, true) : null;
  return {panel, config, mode};
}

/** Opens the panel for a reader who asked for it. Never requests permission. */
function openForReader(config:PushConfig):boolean {
  const mode = bellPanelMode(pushEnvironment(), pushUiSnapshot().alertsOn === true, true);
  if (!mode) return false;
  const edition = pageEditionTopic(location.pathname);
  openPushPanel({mode, origin:'bell', publicKey:config.publicKey, topics:config.topics, preselect:edition ? [edition] : []});
  return true;
}

/**
 * Header bell (desktop and tablet). Hidden until /api/push/config says push is
 * configured, on transaction routes, and on browsers that cannot receive
 * alerts. It toggles the same panel as the soft prompt.
 */
export function PushBell({path}:{path:string}) {
  const {panel, config, mode} = useAlertEntry(path);
  if (!config || !mode) return null;
  const on = mode === 'manage';
  return <button type="button" className={own.bell} data-push-bell="" data-state={on ? 'on' : 'off'}
    aria-label={on ? 'Breaking News alerts are on. Manage alerts' : 'Breaking News alerts'}
    aria-haspopup="dialog" aria-expanded={panel.open} aria-controls={panel.open ? PUSH_PANEL_ID : undefined}
    onClick={() => {
      if (pushUiSnapshot().panel.open) {closePushPanel(); return;}
      openForReader(config);
    }}>
    {on ? <BellRinging size={20} weight="bold" aria-hidden="true" /> : <Bell size={20} aria-hidden="true" />}
  </button>;
}

export const MENU_ENTRY_LABEL = 'Breaking News alerts';
const MENU_ENTRY_NOTE:Record<PanelMode, string> = {
  push:'Only the biggest stories, by topic',
  'install-hint':'Add Urban News to your Home Screen',
  manage:'On. Change topics or turn off',
  blocked:'Blocked in this browser’s settings',
};

/**
 * Phones: the header bell does not fit the four-control phone header (menu,
 * logo, cart, search), so the menu drawer leads with this entry instead. CSS
 * shows it exactly where the bell is hidden. It renders nothing until push is
 * configured, like the bell. A plain click closes the drawer (onOpen) and opens
 * the same panel as the bell; a modified click, or a browser where the panel
 * cannot open, follows the real link to /settings/notifications.
 */
export function PushMenuEntry({path, onOpen}:{path:string; onOpen?:() => void}) {
  const {config, mode} = useAlertEntry(path);
  if (!config || !mode) return null;
  const on = mode === 'manage';
  return <a className={own.menuEntry} href={SETTINGS_PATH} data-push-menu-entry="" data-state={on ? 'on' : 'off'} aria-haspopup="dialog"
    onClick={event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!bellPanelMode(pushEnvironment(), pushUiSnapshot().alertsOn === true, true)) return;
      event.preventDefault();
      // Close the drawer first: its cleanup hands focus back to the menu
      // button, which the panel then remembers and restores on close.
      onOpen?.();
      openForReader(config);
    }}>
    <span className={own.menuIcon} aria-hidden="true">{on ? <BellRinging size={20} weight="bold" /> : <Bell size={20} weight="bold" />}</span>
    <span className={own.menuCopy}><strong>{MENU_ENTRY_LABEL}</strong><small>{MENU_ENTRY_NOTE[mode]}</small></span>
    <span className={own.menuArrow} aria-hidden="true">→</span>
  </a>;
}

/**
 * In-flow end-of-story card (not a modal and not part of the pop-up budget).
 * Renders nothing until the browser can actually receive alerts and push is
 * configured. Pass the story's edition; without it the page's data-edition is
 * used, and when that is unknown nothing is preselected and the reader must choose.
 */
export function PushOptInCard({edition}:{edition?:OfferedTopic}) {
  const [mode, setMode] = useState<'hidden'|'push'|'install-hint'>('hidden');
  const [config, setConfig] = useState<PushConfig|null>(null);
  const [state, setState] = useState<'idle'|'working'|EnableResult>('idle');
  const [choice, setChoice] = useState(() => topicChoice(edition ? [edition] : []));
  useEffect(() => {
    let live = true;
    const next = inlinePromptMode(pushEnvironment(), pushSnoozed());
    if (next === 'hidden') return;
    void pushConfig().then(value => {
      if (!live || !value) return;
      const fromPage = edition ?? pageEditionTopic(location.pathname);
      setChoice(topicChoice(fromPage ? [fromPage] : [], value.topics));
      setConfig(value);
      setMode(next);
    });
    return () => {live = false;};
  }, [edition]);
  if (mode === 'hidden' || !config) return null;
  if (state === 'subscribed') return <NotificationCard inline tone="success" title={ON_TITLE} body="Change topics or turn them off any time in Notification settings." action={{label:'Notification settings', href:SETTINGS_PATH}} />;
  if (mode === 'install-hint') return <NotificationCard inline tone="info" title={IOS_TITLE} body={IOS_BODY} live="none"><IosSteps /></NotificationCard>;
  const message = state === 'denied' ? 'Your browser blocks notifications for this site. You can allow them in site settings.' : state === 'failed' ? 'Couldn’t turn on alerts. Please try again later.' : '';
  return <section className={own.inline} aria-label="Breaking News alerts">
    <NotificationCard inline tone={state === 'failed' ? 'error' : 'info'} title={TITLE} body={message || BODY} live={message ? 'status' : 'none'}
      action={{label:state === 'working' ? 'Turning on…' : 'Turn on', onAction:() => {
        if (state === 'working') return;
        const topics = choice.require();
        if (!topics) return;
        setState('working');
        // Synchronous call: the permission request happens inside this click.
        void turnOnAlerts(config.publicKey, topics).then(result => {
          if (result === 'dismissed') {snoozePush(); setMode('hidden');}
          setState(result);
        });
      }}}
      secondaryAction={{label:'Not now', onAction:() => {snoozePush(); setMode('hidden');}}}>
      <TopicChips choice={choice} offered={config.topics} />
    </NotificationCard>
  </section>;
}

export default PushPrompt;
