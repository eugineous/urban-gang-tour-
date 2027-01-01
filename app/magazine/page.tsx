import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import {JsonLd} from '@/app/_components/JsonLd';
import {publishedIssueList} from '@/lib/server/magazine/public';
import {MAGAZINE_NAME,formatKes,type MagazinePublicIssue} from '@/lib/shared/magazine';
import styles from './magazine.module.css';
import {publicDynamicRelease,privateIssueProjection,type MagazineIndexIssue} from '@/lib/server/public-dynamic-renderer-projection';

export const dynamic='force-dynamic';
const TITLE='Urban News Magazine | Monthly issues from Urban Gang Tour';
const DESCRIPTION='The monthly Urban News Magazine: the most-read Kenyan, East African and global entertainment stories, the charts and the events, in one premium PDF issue released on the 1st.';
export async function generateMetadata():Promise<Metadata>{
 const url=SITE.domain+'/magazine';
 return {title:TITLE,description:DESCRIPTION,alternates:{canonical:url},
  openGraph:{type:'website',siteName:SITE.name,locale:'en_KE',title:TITLE,description:DESCRIPTION,url,images:[{url:SITE.defaultOg,alt:'Urban Gang Tour'}]},
  twitter:{card:'summary_large_image',title:TITLE,description:DESCRIPTION,images:[SITE.defaultOg]}};
}
function coverSrc(issue:MagazineIndexIssue):string|null{return issue.cover.slide??issue.cover.image??null}

export default async function MagazinePage(){
 const issues:MagazineIndexIssue[]=publicDynamicRelease?privateIssueProjection().issues:(await publishedIssueList().catch(()=>[] as MagazinePublicIssue[])).map(i=>({id:i.id,title:i.title,monthLabel:i.monthLabel,priceKes:i.priceKes,pageCount:i.pageCount,cover:{headline:i.cover.headline,image:i.cover.image?.src??null,slide:i.cover.slide}}));
 const list={'@context':'https://schema.org','@type':'CollectionPage',name:MAGAZINE_NAME,url:SITE.domain+'/magazine',description:DESCRIPTION,
  mainEntity:{'@type':'ItemList',itemListElement:issues.map((issue,i)=>({'@type':'ListItem',position:i+1,url:SITE.domain+'/magazine/'+issue.id,name:issue.title}))}};
 const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:SITE.domain+'/'},{'@type':'ListItem',position:2,name:'Magazine',item:SITE.domain+'/magazine'}]};
 return <>
  <JsonLd data={[list,crumbs]}/>
  <div className={'public-page '+styles.page} data-public-dynamic-release={publicDynamicRelease||undefined} data-public-dynamic-path={publicDynamicRelease?'/magazine':undefined}>
   <header className={styles.hero}>
    <p className={styles.eyebrow}>Urban News Magazine</p>
    <h1 className={styles.title}>The month, in one issue</h1>
    <p className={styles.lede}>Out on the 1st of every month: the stories you read most, the charts, the events and what is coming next, as a premium PDF to keep. Edited by Eugine Micah and Lucy Ogunde.</p>
   </header>
   {issues.length?<ul className={styles.grid} role="list" style={{listStyle:'none',margin:0,padding:0}}>
    {issues.map((issue,i)=>{const src=coverSrc(issue);return <li key={issue.id} className={styles.card}>
     <a className={styles.cover} href={'/magazine/'+issue.id} tabIndex={-1} aria-hidden="true">
      {i===0&&<span className={styles.badge}>Latest issue</span>}
      {src?<img src={src} alt="" loading={i<2?'eager':'lazy'} decoding="async" width={1080} height={1350}/>:<span className={styles.coverFallback}><b>Urban<br/>News</b><span>{issue.monthLabel}</span></span>}
     </a>
     <div className={styles.info}>
      <p className={styles.month}>{issue.monthLabel} · {issue.pageCount} pages</p>
      <h2><a href={'/magazine/'+issue.id}>{issue.cover.headline||issue.title}</a></h2>
      <p className={styles.price}>{formatKes(issue.priceKes)}</p>
     </div>
    </li>})}
   </ul>:<div className={styles.empty}><p>No issue is available here right now. Check back soon, or explore our <a href="/gallery?type=videos">tour films</a>.</p></div>}
   <p className={styles.credit} style={{marginTop:24}}>Already bought an issue? <a href="/magazine/library">Open your magazine library</a>.</p>
  </div>
 </>;
}
