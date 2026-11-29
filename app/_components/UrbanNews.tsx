'use client';
import type {ReactNode} from 'react';
import {PublicationDate} from '@/ui/components/PublicationDate';
import {NewsCards,NewsEmpty,type NewsCard} from './NewsCards';
export {NewsCards,NewsEmpty,type NewsCard} from './NewsCards';
import type {NewsVerification,PublicNewsSource} from '@/lib/shared/urban-news';
import {NEWS_CATEGORIES} from '@/lib/shared/urban-news';
import {newsArchiveHref,type NewsArchiveQuery} from '@/lib/shared/news-archive';
import DocumentLink from '@/ui/components/DocumentLink';
import {HostIdentity,UrbanMediaFeature} from '@/ui/components/UrbanMedia';
import NewsEdition from './NewsEdition';
import NewsHeadlines from './NewsHeadlines';
import {HomeEvents,HomeMerch} from '@/ui/components/HomeDiscovery';
import type {PublicProduct} from '@/lib/server/public-products';
import type {PublicEvent} from '@/lib/server/public-events';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {discoveryMessages} from '@/ui/i18n/catalogues/urban-discovery';
import {newsMessages} from '@/ui/i18n/catalogues/news';
import styles from './UrbanNews.module.css';
import reading from './StoryReading.module.css';
export function NewsControls({query={q:'',category:'all',country:'',page:1},countries=[]}:{query?:NewsArchiveQuery;countries?:string[]}){const t=useMessages(newsMessages);
 return <div className={styles.controls}><form action="/blog" method="get" role="search"><label>{t('search')}<input type="search" name="q" defaultValue={query.q} maxLength={200} placeholder={t('searchPlaceholder')}/></label><label>{t('topic')}<select name="category" defaultValue={query.category}><option value="all">{t('all')}</option>{NEWS_CATEGORIES.map(category=><option key={category} value={category}>{t(category)}</option>)}</select></label><label>{t('coverage')}<select name="country" defaultValue={query.country||''}><option value="">{t('everywhere')}</option>{countries.map(country=><option key={country} value={country}>{country}</option>)}</select></label><button type="submit">{t('search')}</button></form><nav aria-label={t('topic')} className={styles.topics}><DocumentLink href={newsArchiveHref({...query,category:'all'},1)} aria-current={query.category==='all'?'page':undefined}>{t('all')}</DocumentLink>{NEWS_CATEGORIES.map(category=><DocumentLink key={category} href={newsArchiveHref({...query,category},1)} aria-current={query.category===category?'page':undefined}>{t(category)}</DocumentLink>)}</nav></div>;
}
export function UrbanNewsIndex({posts,query,pageCount,current,countries,chart,now}:{now?:number;chart?:ReactNode;posts:NewsCard[];query:NewsArchiveQuery;pageCount:number;current:boolean;countries:string[]}){const t=useMessages(newsMessages);return <section className={`wrap ${styles.page}`}><header className={styles.heading}><div><p className={styles.eyebrow}>Urban Gang Tour</p><h1>Urban News<span>.</span></h1><p>{t('intro')}</p></div><DocumentLink href="/editorial-policy">{t('policy')} ↗</DocumentLink></header><NewsHeadlines posts={current?posts:[]} now={now}/>{chart}<NewsControls query={query} countries={countries}/>{posts.length?<NewsCards posts={posts}/>:<NewsEmpty current={current} filtered={!!query.q||query.category!=='all'||!!query.country}/>}<nav className={styles.pagination} aria-label={t('pages')}>{current&&query.page>1&&<DocumentLink href={newsArchiveHref(query,query.page-1)} rel="prev">← {t('previous')}</DocumentLink>}{current&&posts.length>0&&<span>{query.page} / {pageCount}</span>}{current&&query.page<pageCount&&<DocumentLink href={newsArchiveHref(query,query.page+1)} rel="next">{t('next')} →</DocumentLink>}</nav></section>}
export function UrbanNewsHome({posts,newsCurrent,events,eventsCurrent,products,productsCurrent,now,chart}:{chart?:ReactNode;posts:NewsCard[];newsCurrent:boolean;events:PublicEvent[];eventsCurrent:boolean;products:PublicProduct[];productsCurrent:boolean;now:number}){const t=useMessages(newsMessages),discovery=useMessages(discoveryMessages);return <div className={styles.home}><section className={`wrap ${styles.page}`}><header className={styles.heading}><div><p className={styles.eyebrow}>Urban Gang Tour + Urban News</p><h1>Urban News<span>.</span></h1><p>{t('intro')}</p></div><DocumentLink href="/blog">{t('all')} ↗</DocumentLink></header><NewsHeadlines posts={newsCurrent?posts:[]} now={now}/><HostIdentity/>{chart}<DocumentLink href="/search">{discovery('searchPlaceholder')} ↗</DocumentLink><NewsControls countries={[...new Set(posts.map(post=>post.newsCountry).filter((country):country is string=>!!country))].sort()}/><NewsEdition posts={posts} current={newsCurrent} now={now} lead limit={5} showEditionLink/></section><UrbanMediaFeature/><HomeEvents events={events} now={now} current={eventsCurrent}/>{productsCurrent&&products.length?<HomeMerch products={products}/>:<section className={`wrap ${styles.shopEmpty}`}><h2>{t('shop')}</h2><p role="status">{t(productsCurrent?'shopEmpty':'shopUnavailable')}</p><DocumentLink href="/shop">{t('visitShop')} →</DocumentLink></section>}<section className={`wrap ${styles.people}`}><div><p className={styles.eyebrow}>Urban Gang Tour</p><h2>{t('hosts')}</h2><p><DocumentLink href="/author/eugine-micah">Eugine Micah ↗</DocumentLink><DocumentLink href="/author/lucy-ogunde">Lucy Ogunde ↗</DocumentLink></p></div><DocumentLink href="/book" className={styles.book}>{t('book')} ↗</DocumentLink></section></div>}
export function NewsSourcePanel({sources,verification,correction,disclosure,published,modified}:{sources:PublicNewsSource[];verification?:NewsVerification;correction?:string;disclosure?:string;published:string;modified:string}){
 const t=useMessages(newsMessages);
 return <aside aria-label={t('sources')}>
   {verification&&<p className={styles.status}>{t(verification)}</p>}
   {disclosure&&<p lang="en-KE">{disclosure}</p>}
   {correction&&<section className={styles.correction}><h3>{t('correction')}</h3><p lang="en-KE">{correction}</p></section>}
   <details className={reading.notes}><summary>{t('sources')}</summary>
     <p>{t(verification==='confirmed'?'confirmedDetail':verification==='attributed'?'attributedDetail':'developingDetail')}</p>
     <p>{t('published')} <time dateTime={published}>{formatInstant(published)}</time>
       {modified!==published&&<> · {t('updated')} <time dateTime={modified}>{formatInstant(modified)}</time></>}</p>
     <ol>{sources.map(source=><li key={source.id}><a href={source.url} rel="noopener noreferrer">{source.publisher} — {source.title}</a>
       {source.publishedAt&&<> · <PublicationDate value={source.publishedAt}/></>}</li>)}</ol>
     <DocumentLink href="/editorial-policy">{t('policy')} ↗</DocumentLink>
   </details>
 </aside>;
}
function formatInstant(value:string){const date=new Date(value);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(date)+' EAT':value;}
