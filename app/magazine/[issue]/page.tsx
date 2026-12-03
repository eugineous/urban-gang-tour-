import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {SITE} from '@/lib/site';
import {JsonLd} from '@/app/_components/JsonLd';
import {publishedIssue} from '@/lib/server/magazine/public';
import {MAGAZINE_BYLINE,formatKes,isIssueId,publicIssue} from '@/lib/shared/magazine';
import BuyIssue from './BuyIssue';
import styles from '../magazine.module.css';

export const dynamic='force-dynamic';
type Props={params:Promise<{issue:string}>};
async function load(id:string){return isIssueId(id)?publishedIssue(id).catch(()=>null):null}
const abs=(src:string)=>src.startsWith('http')?src:SITE.domain+src;

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {issue:id}=await params;
 const issue=await load(id);
 if(!issue)notFound();
 const view=publicIssue(issue),url=SITE.domain+'/magazine/'+issue.id;
 const title=`${issue.title} | ${formatKes(issue.priceKes)} PDF`;
 const description=`${view.cover.headline}. The ${issue.monthLabel} issue of Urban News Magazine: ${view.contents.map(c=>c.title.toLowerCase()).join(', ')}. ${view.pageCount} pages, instant PDF download.`.slice(0,300);
 const image=view.cover.slide?abs(view.cover.slide):view.cover.image?abs(view.cover.image.src):SITE.defaultOg;
 return {title,description,alternates:{canonical:url},
  openGraph:{type:'website',siteName:SITE.name,locale:'en_KE',title,description,url,images:[{url:image,alt:issue.title+' cover'}]},
  twitter:{card:'summary_large_image',title,description,images:[image]}};
}

export default async function IssuePage({params}:Props){
 const {issue:id}=await params;
 const issue=await load(id);
 if(!issue)notFound();
 const view=publicIssue(issue),url=SITE.domain+'/magazine/'+issue.id;
 const cover=view.cover.slide??view.cover.image?.src??null;
 const product={'@context':'https://schema.org','@type':'Product',name:issue.title,description:`${view.cover.headline}. ${view.cover.standfirst}`.slice(0,500),
  image:cover?[abs(cover)]:[SITE.defaultOg],sku:'urban-news-magazine-'+issue.id,category:'Digital magazine (PDF)',
  brand:{'@type':'Brand',name:'Urban News'},
  offers:{'@type':'Offer',url,price:String(issue.priceKes),priceCurrency:'KES',availability:'https://schema.org/InStock',itemCondition:'https://schema.org/NewCondition',seller:{'@type':'Organization',name:SITE.name,url:SITE.domain}}};
 const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:SITE.domain+'/'},{'@type':'ListItem',position:2,name:'Magazine',item:SITE.domain+'/magazine'},{'@type':'ListItem',position:3,name:issue.monthLabel,item:url}]};
 return <>
  <JsonLd data={[product,crumbs]}/>
  <div className={'public-page '+styles.page}>
   <p className={styles.breadcrumb}><a href="/magazine">Magazine</a> / {issue.monthLabel}</p>
   <div className={styles.issue}>
    <figure style={{margin:0}}>
     <div className={styles.issueCover}>
      {cover?<img src={cover} alt={`${issue.title} cover`} width={1080} height={1350} decoding="async"/>:<span className={styles.coverFallback}><b>Urban<br/>News</b><span>{issue.monthLabel}</span></span>}
     </div>
     {!view.cover.slide&&view.cover.image&&<figcaption className={styles.credit}>{view.cover.image.alt}. {issue.cover.image?.credit}</figcaption>}
    </figure>
    <div>
     <p className={styles.eyebrow}>Urban News Magazine · {issue.monthLabel}</p>
     <h1 className={styles.title}>{view.cover.headline||issue.title}</h1>
     {view.cover.standfirst&&<p className={styles.standfirst}>{view.cover.standfirst}</p>}
     {view.cover.coverLines.length>0&&<ul className={styles.coverLines}>{view.cover.coverLines.map(line=><li key={line}>{line}</li>)}</ul>}
     <section className={styles.buyBox} aria-labelledby="buy-heading">
      <h2 id="buy-heading" className={styles.sectionTitle} style={{margin:0}}>Get the full issue</h2>
      <p className={styles.buyPrice}>{formatKes(issue.priceKes)}</p>
      <p className={styles.buyNote}>{view.pageCount}-page PDF. Pay by card or M-PESA through Paystack; your download opens straight after payment and the link is emailed to you.</p>
      <BuyIssue issueId={issue.id}/>
     </section>
     <h2 className={styles.sectionTitle}>Inside this issue</h2>
     <ul className={styles.contents}>
      {view.contents.map(section=><li key={section.title}><h3>{section.title}</h3><p>{section.items.join(' · ')}</p></li>)}
     </ul>
     <p className={styles.credit}>Edited by {MAGAZINE_BYLINE}. Every story is our own Urban News reporting; photographs are our own or licensed and credited in the issue.</p>
    </div>
   </div>
  </div>
 </>;
}
