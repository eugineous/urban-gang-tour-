'use client';

import type {ReactNode} from 'react';
import type {NotificationAction, NotificationTone} from './store';
import styles from './Notify.module.css';

const ICONS:Record<NotificationTone, ReactNode> = {
  info:<path d="M12 8h.01M11 12h1v5h1" />,
  success:<path d="m7 12.5 3.2 3.2L17 9" />,
  error:<path d="M12 7v6m0 4h.01" />,
  update:<><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" /><path d="M20 20v-4h-4" /></>,
  offline:<><path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5.1A15 15 0 0 1 22 8.8M5 12.6a10 10 0 0 1 3.7-2.2M15.5 10.6A10 10 0 0 1 19 12.6M8.5 16.3a5 5 0 0 1 7 0M12 20h.01" /><path d="m3 3 18 18" /></>,
};

export type NotificationCardProps = {
  tone:NotificationTone;
  title:string;
  body?:string;
  action?:NotificationAction;
  secondaryAction?:NotificationAction;
  /** Shown when the reader may close the card. */
  onDismiss?:() => void;
  dismissLabel?:string;
  /** role=alert interrupts; reserve it for failures. Everything else is polite. */
  live?:'status'|'alert'|'none';
  /** In-flow card (forms, end-of-story) rather than a floating toast. */
  inline?:boolean;
  children?:ReactNode;
  className?:string;
};

/** The one visual language for toasts, status notices and opt-in cards. */
export function NotificationCard({tone, title, body, action, secondaryAction, onDismiss, dismissLabel = 'Dismiss', live = tone === 'error' ? 'alert' : 'status', inline = false, children, className}:NotificationCardProps) {
  const role = live === 'none' ? undefined : live;
  return <div className={[styles.card, inline ? styles.inline : '', className || ''].filter(Boolean).join(' ')} data-tone={tone} data-notification>
    <span className={styles.icon} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[tone]}</svg>
    </span>
    <div className={styles.copy} role={role} aria-live={role ? (role === 'alert' ? 'assertive' : 'polite') : undefined} aria-atomic="true">
      <p className={styles.title}>{title}</p>
      {body ? <p className={styles.body}>{body}</p> : null}
    </div>
    {children ? <div className={styles.extra}>{children}</div> : null}
    {action || secondaryAction ? <div className={styles.actions}>
      {action ? <ActionControl action={action} className={styles.action} /> : null}
      {secondaryAction ? <ActionControl action={secondaryAction} className={styles.ghost} /> : null}
    </div> : null}
    {onDismiss ? <button className={styles.close} type="button" aria-label={dismissLabel} onClick={onDismiss}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button> : null}
  </div>;
}

function ActionControl({action, className}:{action:NotificationAction; className:string}) {
  return action.href
    ? <a className={className} href={action.href} onClick={action.onAction}>{action.label}</a>
    : <button className={className} type="button" onClick={action.onAction}>{action.label}</button>;
}
