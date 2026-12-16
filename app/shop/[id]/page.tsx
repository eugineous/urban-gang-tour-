import {MessageText} from '@/ui/i18n/MessageText';
import {commerceMessages} from '@/ui/i18n/catalogues/commerce';
import {ProductReviewForm} from '@/app/_components/ProductReviewForm';
import {ensureOpsSchema} from '@/lib/server/ops';
import {ProductPurchase} from '@/app/_components/ProductPurchase';
import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import { JsonLd } from '@/app/_components/JsonLd';
import { SITE } from '@/lib/site';
import { ProductGallery } from '@/app/_components/ProductGallery';
import styles from '@/app/_components/Commerce.module.css';
import detailStyles from './ProductDetail.module.css';
import { hasDb, q } from '@/lib/server/db';
import {productShareImageUrl,readPublicProducts} from '@/lib/server/public-products';
import OfficialMerchShop from '@/app/_components/merch/OfficialMerchShop';
import {getOfficialMerchDesign,getOfficialMerchCover,getOfficialMerchProduct,isRetiredColorBlastProduct} from '@/data/official-merch';
import {OfficialMerchOrderGallery,MerchOrderVariantProvider} from '@/app/_components/merch/OfficialMerchGallery';
import {findFanMerch} from '@/data/fan-merch';
import {FanMerchPreview} from '@/app/_components/merch/FanMerch';
import {ShareActions} from '@/ui/components/ShareActions';

// A design can become a real, owner-approved product. Never bake the build's
// absent database/stock into a five-minute concept page for that same ID.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Variant = { label: string; priceAdjustment: number; sku: string; stock?:number|null };
type Product = {
  id: string;
  name: string;
  price: number;
  image: string;
  category: string;
  description: string;
  variants: Variant[] | string;
  stock: number|null;
  photos?: unknown;
  size_guide?:string;
  name_on_back_enabled?:boolean|string;
  made_to_order?:boolean;
};

const productForPage = cache(async (id: string): Promise<Product | null> => {
  // A sale-held design is never a purchasable product; it renders as its preview.
  if (!/^[a-z0-9-]{1,80}$/.test(id) || isRetiredColorBlastProduct(id)) return null;
  if (!hasDb()) {
    if (process.env.UGT_SHOP_RENDERER !== 'true') return null;
    return (await readPublicProducts()).find(product => product.id === id) || null;
  }
  await ensureOpsSchema();
  const rows = await q<Product>(
    `SELECT p.id, p.name, p.price, p.image, p.category, p.description,
            to_jsonb(p)->'photos' AS photos, to_jsonb(p)->>'size_guide' AS size_guide,
            to_jsonb(p)->>'name_on_back_enabled' AS name_on_back_enabled,
            p.made_to_order,
            CASE WHEN p.inventory_tracked AND NOT p.made_to_order THEN (SELECT COALESCE(SUM(quantity),0)::int FROM merch_inventory_moves WHERE product_id=p.id) ELSE NULL END AS stock,
            COALESCE(
              jsonb_agg(jsonb_build_object('label', v.label, 'priceAdjustment', v.price_adjustment, 'sku', v.sku,'stock',(SELECT CASE WHEN p.made_to_order THEN NULL WHEN COUNT(*)>0 THEN COALESCE(SUM(quantity),0)::int ELSE NULL END FROM merch_inventory_moves WHERE variant_id=v.id))
                ORDER BY v.id) FILTER (WHERE v.id IS NOT NULL),
              '[]'::jsonb
            ) AS variants
     FROM products p
     LEFT JOIN merch_variants v ON v.product_id=p.id AND v.active=true
     WHERE p.id=$1 AND p.active
     GROUP BY p.id, p.name, p.price, p.image, p.category, p.description, p.inventory_tracked`,
    [id],
  );
  return rows[0] || null;
});

function safeVariants(value: Product['variants']): Variant[] {
  try {
    const rows = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(rows)
      ? rows.filter((variant) => typeof variant?.label === 'string').map((variant) => ({
        label: String(variant.label),
        priceAdjustment: Number(variant.priceAdjustment || 0),
        sku: String(variant.sku || ''),
        stock:variant.stock===null||variant.stock===undefined?null:Math.max(0,Number(variant.stock)),
      }))
      : [];
  } catch {
    return [];
  }
}

function imageUrl(value: string) {
  return /^https?:\/\//i.test(value) ? value : `${SITE.domain}${value}`;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (isRetiredColorBlastProduct(id)) {
    const replacement = getOfficialMerchProduct(id.replace(/^cb-/, 'ugt-'));
    permanentRedirect(replacement ? '/shop/'+replacement.id : '/shop');
  }
  const preview=getOfficialMerchProduct(id);
  const fanPreview=findFanMerch(id);
  const product = await productForPage(id).catch(error=>{if(preview||fanPreview)return null;throw error});
  if (!product && fanPreview) {
    const title = `${fanPreview.name} | Urban Gang Tour`;
    const description = fanPreview.description;
    const url = `${SITE.domain}/shop/${id}`;
    const image = productShareImageUrl(getOfficialMerchCover(id, [fanPreview.colours[2]])?.src) || SITE.defaultOg;
    return {
      title, description, alternates: {canonical: url}, robots: {index: false, follow: true},
      openGraph: {type: 'website', siteName: SITE.name, title, description, url, images: [{url: image, alt: fanPreview.name}]},
      twitter: {card: 'summary_large_image', title, description, images: [image]},
    };
  }
  if (!product && preview) {
    const title = preview.name + ' | Official UGT Design Preview';
    const description = (getOfficialMerchDesign(id)?.description || preview.description) + ' Proposed design; samples and stock unconfirmed.';
    const url = `${SITE.domain}/shop/${encodeURIComponent(id)}`;
    const image = productShareImageUrl(getOfficialMerchCover(id, preview.variants.map(option => option.label))?.src || preview.image) || SITE.defaultOg;
    return {
      title, description, alternates: {canonical: url}, robots: {index: false, follow: true},
      openGraph: {type: 'website', siteName: SITE.name, title, description, url, images: [{url: image, alt: preview.name}]},
      twitter: {card: 'summary_large_image', title, description, images: [image]},
    };
  }
  // Absent/retired products take the not-found metadata. Next only sets the
  // HTTP 404 when notFound() fails the shell; while AppShell's Suspense
  // boundaries wrap the page this is still a streamed 200 (soft 404).
  if (!product) notFound();
  const path = `/shop/${product.id}`;
  const description = getOfficialMerchDesign(product.id)?.description || product.description || `Official Urban Gang Tour ${product.name}.`;
  const title = `${product.name} | Urban Gang Merch`;
  const officialCover = getOfficialMerchCover(product.id, safeVariants(product.variants).map(option => option.label));
  const image = productShareImageUrl(officialCover?.src || product.image) || SITE.defaultOg;
  return {
    title,
    description,
    alternates: { canonical: SITE.domain + path },
    openGraph: {
      type: 'website', siteName: SITE.name, locale: 'en_KE',
      title,
      description,
      url: SITE.domain + path,
      images: [{ url: image, alt: product.name }],
    },
    twitter: {card: 'summary_large_image', title, description, images: [image]},
  };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (isRetiredColorBlastProduct(id)) {
    const replacement = getOfficialMerchProduct(id.replace(/^cb-/, 'ugt-'));
    permanentRedirect(replacement ? '/shop/'+replacement.id : '/shop');
  }
  const preview=getOfficialMerchProduct(id);
  const fanPreview=findFanMerch(id);
  const product = await productForPage(id).catch(error=>{if(preview||fanPreview)return null;throw error});
  if(!product&&fanPreview)return <FanMerchPreview product={fanPreview}/>;
  if(!product&&preview)return <OfficialMerchShop product={preview}/>;
  if (!product) notFound();
  const variants = safeVariants(product.variants);
  const officialDesign=getOfficialMerchDesign(product.id);
  const cover=getOfficialMerchCover(product.id, variants.map(option => option.label))?.src||product.image;
  const description=officialDesign?.description||product.description;
  const extra=Array.isArray(product.photos)?product.photos.filter((x):x is string=>typeof x==='string'&&(/^(https?:\/\/|\/(?!\/))/.test(x))):[];
  // The official cover is a generated illustration. Only additional owner
  // photographs can be labelled as photographs for these products.
  const sources=officialDesign?extra.filter(url=>!url.startsWith('/merch/official/')):[product.image,...extra];
  const photos=[...new Set(sources.filter(Boolean))].map((url,i)=>({id:product.id+'-'+i,url,kind:'productPhotograph' as const,ordinal:i+1}));
  const path = `/shop/${product.id}`;
  // The page shows the newest three reviews; the rating summary covers every
  // approved review so structured data matches the real totals.
  const [reviewRows, totals] = await Promise.all([
    q<{ author: string; rating: number; body: string; created_at: string }>(
      `SELECT author, rating, body, created_at::text AS created_at
       FROM product_reviews WHERE product_id=$1 AND approved ORDER BY created_at DESC LIMIT 3`,
      [product.id],
    ).catch(() => []),
    q<{ n: number; avg: number | null }>(
      `SELECT COUNT(*)::int AS n, ROUND(AVG(rating)::numeric, 1)::float AS avg
       FROM product_reviews WHERE product_id=$1 AND approved AND author <> '' AND body <> ''`,
      [product.id],
    ).catch(() => []),
  ]);
  const reviews = reviewRows.filter((review) => review.author && review.body && Number.isFinite(Number(review.rating)));
  const reviewCount = Math.max(0, Number(totals[0]?.n) || 0);
  const ratingValue = Number(totals[0]?.avg);
  const productJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${SITE.domain}${path}#product`,
    name: product.name,
    sku: product.id,
    url: `${SITE.domain}${path}`,
    image: cover ? [imageUrl(cover)] : undefined,
    description: description || undefined,
    category: product.category || undefined,
    brand: { '@id': `${SITE.domain}/#org` },
    offers: {
      '@type': 'Offer',
      url: `${SITE.domain}${path}`,
      price: String(Math.round(Number(product.price))),
      priceCurrency: 'KES',
    },
  };
  if (reviewCount > 0 && Number.isFinite(ratingValue)) {
    productJsonLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue,
      reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }
  if (reviews.length) {
    productJsonLd.review = reviews.map((review) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: review.author },
      reviewRating: { '@type': 'Rating', ratingValue: review.rating, bestRating: 5, worstRating: 1 },
      reviewBody: review.body,
      datePublished: String(review.created_at).slice(0, 10),
    }));
  }


  return <section className={`product-page ${styles.productPage} ${detailStyles.detail}`}>
    <JsonLd data={productJsonLd} />
    <div className={`wrap breadcrumbs ${detailStyles.crumbs}`}><a href="/shop"><MessageText catalogue={commerceMessages} message="shop"/></a><span aria-hidden="true">/</span><span lang="en-KE">{product.name}</span></div>
    <MerchOrderVariantProvider>
    <section className={`product-detail wrap ${styles.productDetail}`}>
      {officialDesign ? <div>
        {photos.length>0&&<ProductGallery photos={photos} name={product.name}/>}
        <OfficialMerchOrderGallery id={product.id} name={product.name} variants={variants}/>
      </div> : <ProductGallery photos={photos} name={product.name}/>}
      <div className={`product-info ${styles.productInformation} ${detailStyles.info}`}><p className="eyebrow">{product.category?<span lang="en-KE">{product.category}</span>:<MessageText catalogue={commerceMessages} message="shop.official"/>}</p><h1 lang="en-KE">{product.name}</h1><ProductPurchase sizeGuide={product.size_guide} id={product.id} price={Number(product.price)} variants={variants} stock={product.stock} madeToOrder={product.made_to_order} nameOnBackEnabled={product.name_on_back_enabled===true||product.name_on_back_enabled==='true'}/>{description&&<p className={`${styles.description} ${detailStyles.about}`} lang="en-KE">{description}</p>}<ShareActions title={product.name} path={'/shop/'+product.id}/></div>
    </section>
    </MerchOrderVariantProvider>
    {reviews.length>0&&<section className={`wrap product-reviews ${styles.reviewSection}`}><p className="eyebrow"><MessageText catalogue={commerceMessages} message="review.community"/></p><h2><MessageText catalogue={commerceMessages} message="review.heading"/></h2><div className={styles.reviewGrid}>{reviews.map((review,i)=><article key={i}><h3 lang="">{review.author}</h3><p className={styles.rating}>{review.rating} / 5</p><p lang="">{review.body}</p></article>)}</div></section>}
    <section className={`wrap product-reviews ${styles.reviewSection}`}><ProductReviewForm productId={product.id}/></section>
  </section>;
}
