import {eventMerch, type FanMerch} from '@/data/fan-merch';
import {getOfficialMerchImage} from '@/data/official-merch';
import {MessageText} from '@/ui/i18n/MessageText';
import {commerceMessages} from '@/ui/i18n/catalogues/commerce';
import OfficialMerchGallery from './OfficialMerchGallery';
import styles from './ColorBlastShop.module.css';

export function FanMerchShelf({activeIds = [], featured = false}: {activeIds?: readonly string[]; featured?: boolean}) {
  const previews = eventMerch.filter(item => !activeIds.includes(item.id));
  const displayed = featured
    ? previews.filter(item => /(?:-hoodie|-handheld-flag)$/.test(item.id)
      || item.id === 'i-love-lucy-ogunde-banner')
    : previews;
  if (!displayed.length) return null;
  return <section className={`wrap ${styles.related}`} aria-labelledby="fan-merch-title" id="fan-merch">
    <div className={styles.sectionHeading}>
      <div>
        <h2 id="fan-merch-title"><MessageText catalogue={commerceMessages} message="fan.title"/></h2>
        <p><MessageText catalogue={commerceMessages} message="fan.intro"/></p>
      </div>
      <a href={featured ? "/shop/lookbook#fan-merch" : "/events"}><MessageText catalogue={commerceMessages} message={featured ? "fan.all" : "fan.events"}/></a>
    </div>
    <div className={styles.grid}>
      {displayed.map(item => {
        const image = getOfficialMerchImage(item.id, item.colours[2]);
        return <article className={styles.card} key={item.id}>
          <a href={'/shop/'+item.id} className={styles.cardImage} aria-label={item.name}>
            {image && <img src={image.src} alt={`${item.name} · ${image.colour}`} width={512} height={512} loading="lazy" decoding="async"/>}
          </a>
          <h3><a href={'/shop/'+item.id} lang="en-KE">{item.name}</a></h3>
        </article>;
      })}
    </div>
  </section>;
}

export function FanMerchPreview({product}: {product: FanMerch}) {
  return <div className={styles.page}>
    <nav className={styles.topline}><a href="/shop#fan-merch"><MessageText catalogue={commerceMessages} message="design.back"/></a></nav>
    <div className={styles.detail}>
      <OfficialMerchGallery id={product.id} name={product.name} colour={product.colours[2]} colours={product.colours}/>
      <section className={styles.info}>
        <h1 lang="en-KE">{product.name}</h1>
        <p className={styles.description} lang="en-KE">{product.description}</p>
        <p><MessageText catalogue={commerceMessages} message="fan.pending"/></p>
        <a className={styles.primary} href="/events"><MessageText catalogue={commerceMessages} message="fan.events"/></a>
      </section>
    </div>
  </div>;
}
