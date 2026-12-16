'use client';
import {MessageText} from '@/ui/i18n/MessageText';
import {useMessages,useInterfaceLanguage} from '@/ui/i18n/LanguageProvider';
import {commerceMessages,type CommerceIssue} from '@/ui/i18n/catalogues/commerce';
import {formatKes} from '@/lib/i18n/format';
import {useEffect,useState} from 'react';
import {colors,type MerchProduct} from '@/data/color-blast';
import {addCartItem,readLiveCart,LIVE_CART_KEY} from '@/lib/client/merch-preview-cart';
import {LaunchRequest} from './LaunchRequest';
import styles from './OfficialMerchShop.module.css';
import GeneratedProductImage from './GeneratedProductImage';
import {InlineArrow} from '@/ui/components/InlineArrow';
import {OFFICIAL_MERCH_LOGO,getOfficialMerchDesign,officialMerchProducts} from '@/data/official-merch';
import OfficialMerchGallery from './OfficialMerchGallery';
import {ShareActions} from '@/ui/components/ShareActions';
const base='/assets/color-blast/';
const displayIndex=(p:MerchProduct)=>['ugt-baby-tee','ugt-bucket-hat','ugt-tote'].includes(p.id)?1:0;
function previewDescription(product:MerchProduct){
 return getOfficialMerchDesign(product.id)?.description||product.description;
}
function useCartCount(){const[count,setCount]=useState(0);useEffect(()=>{const update=()=>setCount(readLiveCart().reduce((n,i)=>n+i.qty,0));update();addEventListener('ugt-design-bag-changed',update);addEventListener('storage',update);return()=>{removeEventListener('ugt-design-bag-changed',update);removeEventListener('storage',update)}},[]);return count}
function ShopLinks(){
 const t=useMessages(commerceMessages);const count=useCartCount();return <nav className={styles.shopLinks} aria-label={t('shop.links')}><a href="/shop">{t('shop.now')}</a><a href="/shop/lookbook">{t('design.lookbookTitle')}</a><a href="/shop/design-bag">{t('bag.saved')} <span>{count}</span></a></nav>}
function ProductCard({product:p}:{product:MerchProduct}){
 const t=useMessages(commerceMessages);
 const href='/shop/'+p.id;
 return <article className={styles.card}>
   <a href={href} className={styles.cardImage}><GeneratedProductImage id={p.id} colour={p.colorNames[displayIndex(p)]} fit="cover"/></a>
   <div className={styles.cardMeta}><span lang="en-KE">{p.category}</span><span>{t('image.mockup')}</span></div>
   <h2><a href={href} lang="en-KE">{p.name}</a></h2>
   <p lang="en-KE">{previewDescription(p)}</p>
 </article>;
}
export default function OfficialMerchShop({product}:{product?:MerchProduct}){
 const t=useMessages(commerceMessages);
 const[search,setSearch]=useState(''),[category,setCategory]=useState('All');
 const query=search.trim().toLocaleLowerCase('en-KE');
 const matches=officialMerchProducts.filter(p=>(category==='All'||p.category===category)&&`${p.name} ${p.category} ${previewDescription(p)}`.toLocaleLowerCase('en-KE').includes(query));
 if(product)return <ProductDetail product={product}/>;
 return <div className={styles.page} id="merch-store"><div className={styles.topline}><p>{t('design.topline')}</p><ShopLinks/></div><header className={styles.hero}><div className={styles.heroCopy}><p className={styles.eyebrow}>{t('design.heading')}</p><h1>Official<br/><em>UGT.</em></h1><p className={styles.lead}>{t('design.lead')}</p><a href="#collection" className={styles.primary}>{t('design.viewAll')} <InlineArrow/></a><div className={styles.heroStats}><span><strong>{officialMerchProducts.length}</strong> {t('design.designs')}</span></div></div><figure className={styles.heroArt}><GeneratedProductImage/><figcaption>{t('design.caption')}</figcaption></figure></header><div className={styles.previewNote}><p>{t('design.artworkGuide')}</p><a href="/shop">{t('shop.now')}</a></div><section className={styles.collection} id="collection"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Official UGT</p><h2>{t('design.all')}</h2></div></div><div className={styles.tools}><label>{t('design.search')}<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder={t('design.searchHint')}/></label></div><div className={styles.categoryBar}><div role="group" aria-label={t('product.categories')}>{['All',...new Set(officialMerchProducts.map(p=>p.category))].map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c==='All'?t('all'):<span lang="en-KE">{c}</span>}</button>)}</div><p role="status">{t('design.count',{count:matches.length})}</p></div><div className={styles.grid}>{matches.map(p=><ProductCard key={p.id} product={p}/>)}</div>{!matches.length&&<div className={styles.empty}><h3>{t('design.noMatches')}</h3><p>{t('design.trySearch')}</p><button onClick={()=>{setSearch('');setCategory('All')}}>{t('design.reset')}</button></div>}</section><section className={styles.models}><figure><img src={base+'models/eugine-lucy-studio.webp'} alt={t('image.teamSmiling')} loading="lazy"/><figcaption>Eugine & Lucy</figcaption></figure><div><p className={styles.eyebrow}>{t('design.people')}</p><h2>Eugine<br/>& Lucy.</h2><div className={styles.portraits}><figure><img src={base+'models/eugine-smiling.webp'} alt={t('image.eugineSmiling')} loading="lazy"/><figcaption>Eugine Micah</figcaption></figure><figure><img src={base+'models/lucy-smiling.webp'} alt={t('image.lucySmiling')} loading="lazy"/><figcaption>Lucy Ogunde</figcaption></figure></div><a href="/about">{t('design.meet')} <InlineArrow/></a></div></section><section className={styles.original}><div><p className={styles.eyebrow}>Official UGT</p><h2><MessageText catalogue={commerceMessages} message="design.sourceHeading" values={{break:<br/>}}/></h2><p>{t('design.sourceNote')}</p><a href={OFFICIAL_MERCH_LOGO} target="_blank" rel="noreferrer">{t('design.artwork')} <InlineArrow/></a></div><img src={OFFICIAL_MERCH_LOGO} alt={t('image.artwork')} loading="lazy"/></section></div>;
}
function ProductDetail({product:p}:{product:MerchProduct}){
 const t=useMessages(commerceMessages);const {locale}=useInterfaceLanguage();const money=(amount:number)=>formatKes(amount,locale)??'';
 const[color,setColor]=useState(displayIndex(p)),[size,setSize]=useState(p.sizes.includes('M')?'M':p.sizes[0]) ,[qty,setQty]=useState(1),[notice,setNotice]=useState<CommerceIssue|null>(null);
 function add(){try{const variant=p.colorNames[color]+' / '+size;const old=readLiveCart();const existing=old.find(item=>item.id===p.id&&item.variant===variant)?.qty||0;if(existing+qty>20){setNotice({key:'design.limit'});return}localStorage.setItem(LIVE_CART_KEY,JSON.stringify(addCartItem(old,{id:p.id,variant,qty})));dispatchEvent(new Event('ugt-design-bag-changed'));setNotice({key:'design.added',values:{qty,name:p.name}})}catch{setNotice({key:'design.storage'})}}
 return <div className={styles.page} id="merch-store"><div className={styles.topline}><a href="/shop">{t('design.back')}</a><ShopLinks/></div><div className={styles.detail}><OfficialMerchGallery id={p.id} name={p.name} colour={p.colorNames[color]} colours={getOfficialMerchDesign(p.id)?.colours||p.colorNames}/><section className={styles.info}><p className={styles.eyebrow} lang="en-KE">{p.category} / Official UGT</p><h1 lang="en-KE">{p.name}</h1><div className={styles.purchaseNote}>{t('design.noPayment')}</div>
 <LaunchRequest product={p} className={styles.primary}/>
 <p>{t('design.send')}</p>
 <ShareActions title={p.name} path={'/shop/'+p.id} label={t('share.design')}/><div className={styles.pricing}><strong>{t('design.proposed',{amount:money(p.price)})}</strong><span>{t('design.online')}</span><p>{t('design.eventPriceLabel')} <b>{money(p.eventPrice)}</b></p></div><p className={styles.description} lang="en-KE">{previewDescription(p)}</p><div className={styles.options}><fieldset><legend>{t('design.colour',{colour:p.colorNames[color]})}</legend><div className={styles.swatches}>{p.colorNames.map((c,i)=><button type="button" key={c} aria-label={t('design.chooseColour',{colour:c})} aria-pressed={color===i} onClick={()=>{setColor(i)}} style={{'--swatch':colors.find(item=>item.name===c)?.hex||'#e02191'} as React.CSSProperties}><span/>{c}</button>)}</div></fieldset><fieldset><legend>{p.category==='Apparel'||p.category==='Headwear'?t('design.size'):t('design.format')}</legend><div className={styles.sizes}>{p.sizes.map(s=><button type="button" key={s} aria-pressed={size===s} onClick={()=>setSize(s)} lang="en-KE">{s}</button>)}</div></fieldset><label className={styles.quantity}>{t('quantity')}<input type="number" min={1} max={20} value={qty} onChange={e=>setQty(Math.max(1,Math.min(20,Number(e.target.value)||1)))}/></label></div><button type="button" className={styles.primary} onClick={add}>{t('design.save')} <span>{t('design.proposed',{amount:money(p.price*qty)})}</span></button><p className={styles.cartNotice} role="status" aria-live="polite">{notice&&t(notice.key,notice.values)}{notice?.key==='design.added'&&<> <a href="/shop/design-bag">{t('bag.view')}</a></>}</p><details open><summary>{t('design.details')}</summary><ul>{p.details.map(d=><li key={d} lang="en-KE">{d}</li>)}</ul></details><details><summary>{t('design.care')}</summary><p lang="en-KE">{p.care}</p></details><details><summary>{t('design.fit')}</summary><p>{p.category==='Apparel'?t('design.fitPending'):t('design.specPending')} {t('design.deliveryPending')}</p></details><p className={styles.sku}>{t('design.sku')} {p.variants.find(v=>v.label===p.colorNames[color]+' / '+size)?.sku}</p></section></div><section className={styles.related}><div className={styles.sectionHeading}><h2>{t('design.related')}</h2><a href="/shop/lookbook">{t('design.viewAll')} <InlineArrow/></a></div><div className={styles.grid}>{officialMerchProducts.filter(x=>x.id!==p.id&&x.category===p.category).concat(officialMerchProducts.filter(x=>x.category!==p.category)).slice(0,3).map(x=><ProductCard key={x.id} product={x}/>)}</div></section></div>;
}
