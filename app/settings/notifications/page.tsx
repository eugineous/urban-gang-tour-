import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import {PushNotificationPreferences} from '@/ui/components/NotificationPreferences';
import styles from './page.module.css';

// Device settings for Urban News Breaking News alerts. Personal to the browser,
// so it is never indexed (noindex, follow) but still has its own title and canonical.
const PATH = '/settings/notifications';
const title = 'Notification settings — Urban News';
const description = 'Turn Urban News Breaking News alerts on or off on this device and choose the topics you want to be alerted about.';
const url = SITE.domain + PATH;

export const metadata:Metadata = {
  title,
  description,
  alternates:{canonical:url},
  robots:{index:false, follow:true},
  openGraph:{type:'website', siteName:SITE.name, title, description, url, images:[{url:SITE.defaultOg, alt:title}], locale:'en_KE'},
  twitter:{card:'summary_large_image', title, description, images:[SITE.defaultOg]},
};

export default function NotificationSettingsPage() {
  return <article className={styles.page} lang="en-KE">
    <header className={styles.hero}>
      <p className={styles.kicker}>Urban News</p>
      <h1 className={styles.title}>Notification settings</h1>
      <p className={styles.lead}>Breaking News alerts belong to this browser, not to an account. Turn them on or off here and choose what you hear about.</p>
    </header>
    <PushNotificationPreferences />
    <section className={styles.card} aria-labelledby="alerts-how">
      <h2 id="alerts-how">How alerts work</h2>
      <ul>
        <li>An Urban News host approves every alert before it is sent. Nothing is sent automatically.</li>
        <li>At most three Breaking News alerts a day for each topic you choose.</li>
        <li>Turning alerts off here removes this browser’s subscription. You can also block notifications in your browser’s site settings.</li>
      </ul>
    </section>
    <section className={styles.card} aria-labelledby="alerts-email">
      <h2 id="alerts-email">Email updates</h2>
      <p>Event and merchandise emails are managed separately in your <a href="/account/preferences">account preferences</a>.</p>
    </section>
  </article>;
}
