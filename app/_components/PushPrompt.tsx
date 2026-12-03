'use client';

import {useEffect, useState, useSyncExternalStore} from 'react';
import {usePathname} from 'next/navigation';
import {automaticPopupWasShown, markAutomaticPopupShown} from '@/lib/client/automatic-popup';
import {NotificationCard} from '@/app/_components/Notify/NotificationCard';
import {dismissNotification, notify} from '@/app/_components/Notify/store';
import {enablePush, floatingPromptMode, inlinePromptMode, isNewsIndex, isStoryPath, OFFERED_TOPICS, pageEditionTopic, pageViews, pushEnvironment, pushPublicKey, pushSnoozed, recordPageView, recordStoryRead, snoozePush, TOPIC_LABELS, type EnableResult, type OfferedTopic} from '@/app/_components/Notify/push-client';
import styles from '@/app/_components/Notify/Notify.module.css';
import own from './PushPrompt.module.css';

export const PUSH_PROMPT_ID = 'push:optin';
const TITLE = 'Get Breaking News alerts from Urban News';
const BODY = 'Only the biggest stories, never more than three alerts a day per edition. Pick your editions.';
const IOS_TITLE = 'Get Breaking News alerts on iPhone';
const IOS_BODY = 'Add Urban News to your Home Screen, then open it from there to turn alerts on.';
const CHOOSE_ONE = 'Choose at least one edition to turn alerts on.';
const STORY_READ_MS = 30_000;
const FRONT_DELAY_MS = 8_000;

function announce(result:EnableResult) {
  if (result === 'subscribed') notify({id:'push:result', tone:'success', title:'Breaking News alerts are on', body:'Turn them off any time in your browser’s site settings.'});
  else if (result === 'denied') notify({id:'push:result', tone:'info', title:'Alerts are blocked', body:'Your browser blocks notifications for this site. You can allow them in site settings.', duration:9000});
  else if (result === 'failed') notify({id:'push:result', tone:'error', title:'Couldn’t turn on alerts', body:'Please check your connection and try again later.', duration:9000});
  else snoozePush();
}

type ChoiceState = {topics:OfferedTopic[]; missing:boolean};
/**
 * One prompt's edition choice. The click handler reads it synchronously (the
 * permission request must stay inside the click) and the chips render from it.
 */
export function topicChoice(initial:readonly OfferedTopic[]) {
  let state:ChoiceState = {topics:OFFERED_TOPICS.filter(topic => initial.includes(topic)), missing:false};
  const listeners = new Set<() => void>();
  const set = (change:Partial<ChoiceState>) => {
    const topics = change.topics ? OFFERED_TOPICS.filter(topic => change.topics!.includes(topic)) : state.topics;
    state = {...state, ...change, topics};
    listeners.forEach(listener => listener());
  };
  return {
    get:() => state,
    set,
    toggle:(topic:OfferedTopic, on:boolean) => set({topics:on ? [...state.topics, topic] : state.topics.filter(value => value !== topic), missing:false}),
    /** The chosen editions, or null after flagging that one must be picked. */
    require:():OfferedTopic[]|null => {
      if (state.topics.length) return state.topics;
      set({missing:true});
      return null;
    },
    subscribe:(listener:() => void) => {listeners.add(listener); return () => {listeners.delete(listener);};},
  };
}
type TopicChoice = ReturnType<typeof topicChoice>;

/** Edition chips: only editions that actually send alerts are offered. */
function TopicChoices({choice}:{choice:TopicChoice}) {
  const {topics, missing} = useSyncExternalStore(choice.subscribe, choice.get, choice.get);
  return <fieldset className={styles.topics}>
    <legend>Alert editions</legend>
    {OFFERED_TOPICS.map(topic => <label key={topic} className={styles.topic}>
      <input type="checkbox" checked={topics.includes(topic)} onChange={event => choice.toggle(topic, event.target.checked)} />
      <span>{TOPIC_LABELS[topic]}</span>
    </label>)}
    {missing ? <p className={styles.hint} role="alert">{CHOOSE_ONE}</p> : null}
  </fieldset>;
}

function IosSteps() {
  return <ol className={styles.steps}><li>Tap Share in Safari.</li><li>Choose Add to Home Screen, then open Urban News from it.</li></ol>;
}

/**
 * Gentle, floating opt-in, never on the first page of a visit. On a story it
 * waits for the value moment: the story has been read (60% scrolled or 30
 * seconds on screen) and it is at least the second story this reader has read.
 * On an edition front it waits for a second page and a quiet moment. It shares
 * the visit's single automatic pop-up budget and stays hidden unless the owner
 * configured VAPID keys. The permission request happens only in "Turn on".
 * The reader's edition is preselected only when the page states it.
 */
export function PushPrompt() {
  const path = usePathname() || '/';
  useEffect(() => {
    const views = recordPageView();
    const story = isStoryPath(path), front = isNewsIndex(path);
    if (!story && !front) return;
    let cancelled = false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const show = async (storyRead:boolean, storiesRead:number) => {
      const env = pushEnvironment();
      const mode = floatingPromptMode({path, views:Math.max(views, pageViews()), storyRead, storiesRead, env, snoozed:pushSnoozed(), popupShown:automaticPopupWasShown()});
      if (mode === 'hidden') return;
      const key = await pushPublicKey();
      if (!key || cancelled || automaticPopupWasShown()) return;
      markAutomaticPopupShown();
      presentPrompt(mode, key, path);
    };
    if (front) timer = setTimeout(() => void show(false, 0), FRONT_DELAY_MS);
    else {
      const slug = path.replace(/^\/news\/|\/$/g, '');
      let done = false;
      const read = () => {
        if (done) return;
        done = true;
        const storiesRead = recordStoryRead(slug);
        cleanup();
        void show(true, storiesRead);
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
    }
    return () => {cancelled = true; clearTimeout(timer);};
  }, [path]);
  // The onboarding's "Turn on alerts" button asks for the prompt explicitly, so
  // the visit budget, page count and snooze do not apply; browser support does.
  // Permission is still requested only from the card's own "Turn on" click.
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
      void pushPublicKey().then(key => {
        if (!live) return;
        if (!key) {notify({id:'push:result', tone:'info', title:'Alerts aren’t available yet', body:'Breaking News alerts are not switched on for Urban News yet. Please check back soon.', duration:9000}); return;}
        presentPrompt(mode, key, location.pathname);
      });
    };
    addEventListener('ugt:push-prompt', open);
    return () => {live = false; removeEventListener('ugt:push-prompt', open);};
  }, []);
  return null;
}

/** Shows the floating opt-in card (or the iOS install hint). */
function presentPrompt(mode:'push'|'install-hint', key:string, path:string) {
  if (mode === 'install-hint') {
    notify({id:PUSH_PROMPT_ID, tone:'info', title:IOS_TITLE, body:IOS_BODY, extra:<IosSteps />, action:{label:'Got it', onAction:() => snoozePush()}, onDismiss:() => snoozePush(), duration:null});
    return;
  }
  const edition = pageEditionTopic(path);
  const choice = topicChoice(edition ? [edition] : []);
  notify({
    id:PUSH_PROMPT_ID, tone:'info', title:TITLE, body:BODY, duration:null,
    extra:<TopicChoices choice={choice} />,
    action:{label:'Turn on', keepOpen:true, onAction:() => {
      const topics = choice.require();
      if (!topics) return;
      // enablePush asks for permission before its first await: still inside the click.
      const result = enablePush(key, topics);
      dismissNotification(PUSH_PROMPT_ID);
      void result.then(announce);
    }},
    secondaryAction:{label:'Not now'},
    onDismiss:() => snoozePush(),
  });
}

/**
 * In-flow end-of-story card (not a modal and not part of the pop-up budget).
 * Renders nothing until the browser can actually receive alerts. Pass the
 * story's edition; without it the page's data-edition is used, and when that
 * is unknown nothing is preselected and the reader must choose.
 */
export function PushOptInCard({edition}:{edition?:OfferedTopic}) {
  const [mode, setMode] = useState<'hidden'|'push'|'install-hint'>('hidden');
  const [key, setKey] = useState<string|null>(null);
  const [state, setState] = useState<'idle'|'working'|EnableResult>('idle');
  const [choice] = useState(() => topicChoice(edition ? [edition] : []));
  useEffect(() => {
    let live = true;
    const next = inlinePromptMode(pushEnvironment(), pushSnoozed());
    if (next === 'hidden') return;
    if (!edition) {const fromPage = pageEditionTopic(location.pathname); if (fromPage && !choice.get().topics.length) choice.set({topics:[fromPage]});}
    void pushPublicKey().then(value => {if (live && value) {setKey(value); setMode(next);}});
    return () => {live = false;};
  }, [choice, edition]);
  if (mode === 'hidden' || !key) return null;
  if (state === 'subscribed') return <NotificationCard inline tone="success" title="Breaking News alerts are on" body="Turn them off any time in your browser’s site settings." />;
  if (mode === 'install-hint') return <NotificationCard inline tone="info" title={IOS_TITLE} body={IOS_BODY} live="none"><IosSteps /></NotificationCard>;
  const message = state === 'denied' ? 'Your browser blocks notifications for this site. You can allow them in site settings.' : state === 'failed' ? 'Couldn’t turn on alerts. Please try again later.' : '';
  return <section className={own.inline} aria-label="Breaking News alerts">
    <NotificationCard inline tone={state === 'failed' ? 'error' : 'info'} title={TITLE} body={message || BODY} live={message ? 'status' : 'none'}
      action={{label:state === 'working' ? 'Turning on…' : 'Turn on', onAction:() => {
        if (state === 'working') return;
        const topics = choice.require();
        if (!topics) return;
        setState('working');
        void enablePush(key, topics).then(result => {
          if (result === 'dismissed') {snoozePush(); setMode('hidden');}
          setState(result);
        });
      }}}
      secondaryAction={{label:'Not now', onAction:() => {snoozePush(); setMode('hidden');}}}>
      <TopicChoices choice={choice} />
    </NotificationCard>
  </section>;
}

export default PushPrompt;
