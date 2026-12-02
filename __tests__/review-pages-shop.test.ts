import {beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const state=vi.hoisted(()=>({q:vi.fn()}));
vi.mock('@/lib/server/ops',()=>({ensureOpsSchema:vi.fn(async()=>{})}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:state.q}));
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('not-found')}}));
import ProductPage,{generateMetadata} from '@/app/shop/[id]/page';
import {ProductPurchase} from '@/app/_components/ProductPurchase';
import {readPublicProducts,productShareImageUrl} from '@/lib/server/public-products';
import {invalidate} from '@/lib/server/microcache';
import {ARTWORK,SALE_HELD_MERCH_IDS,getMerchProduct,isMerchSaleHeld} from '@/data/color-blast';
import {COLOR_BLAST_COLLECTION_HASH,approvedColorBlastProducts} from '@/lib/server/color-blast-activation';

beforeEach(()=>{state.q.mockReset().mockResolvedValue([]);invalidate('site-products')});

describe('share images (#11)',()=>{
 it('shares the 3 MB artwork and other same-origin rasters as a resized 1200px JPEG',()=>{
  expect(productShareImageUrl(ARTWORK)).toBe('https://urbangangtour.co.ke/cdn-cgi/image/width=1200,quality=80,format=jpeg/assets/color-blast/original-artwork.png');
  expect(productShareImageUrl('https://urbangangtour.co.ke/media/x.webp')).toBe('https://urbangangtour.co.ke/cdn-cgi/image/width=1200,quality=80,format=jpeg/media/x.webp');
 });
 it('leaves external, already-resized, vector and invalid images alone',()=>{
  expect(productShareImageUrl('https://images.example.test/a.png')).toBe('https://images.example.test/a.png');
  expect(productShareImageUrl('/cdn-cgi/image/width=480/assets/a.png')).toBe('https://urbangangtour.co.ke/cdn-cgi/image/width=480/assets/a.png');
  expect(productShareImageUrl('/assets/color-blast/tee.svg')).toBe('https://urbangangtour.co.ke/assets/color-blast/tee.svg');
  expect(productShareImageUrl('')).toBeUndefined();expect(productShareImageUrl('javascript:alert(1)')).toBeUndefined();
 });
 it('uses the resized image in the product page social cards',async()=>{
  state.q.mockResolvedValue([{id:'cb-oversized-tee',name:'Color Blast Oversized Tee',price:1800,image:ARTWORK,variants:[]}]);
  const metadata=await generateMetadata({params:Promise.resolve({id:'cb-oversized-tee'})});
  expect(JSON.stringify(metadata.openGraph)).toContain('/cdn-cgi/image/width=1200');
  expect(JSON.stringify(metadata.twitter)).toContain('/cdn-cgi/image/width=1200');
 });
});

describe('sale-held transfer sheet (#17)',()=>{
 it('keeps the design record and its activation payload unchanged',()=>{
  expect(SALE_HELD_MERCH_IDS).toEqual(['cb-tattoo-sheet']);expect(isMerchSaleHeld('cb-tattoo-sheet')).toBe(true);expect(isMerchSaleHeld('cb-hoodie')).toBe(false);
  expect(getMerchProduct('cb-tattoo-sheet')?.description).toContain('documentation is required before sale');
  expect(approvedColorBlastProducts.some(product=>product.id==='cb-tattoo-sheet')).toBe(true);
  expect(COLOR_BLAST_COLLECTION_HASH).toMatch(/^[a-f0-9]{64}$/);
 });
 it('renders only the non-paying design preview even when an active product row exists',async()=>{
  state.q.mockResolvedValue([{id:'cb-tattoo-sheet',name:'Color Blast Transfer Sheet',price:350,image:ARTWORK,variants:[{label:'Original artwork / A6 sheet',priceAdjustment:0}],made_to_order:true}]);
  const html=renderToStaticMarkup(await ProductPage({params:Promise.resolve({id:'cb-tattoo-sheet'})}));
  expect(html).not.toContain('Add to cart');expect(html).not.toContain('"@type":"Offer"');expect(html).not.toContain('Buy now');
  expect(state.q).not.toHaveBeenCalled();
  expect((await generateMetadata({params:Promise.resolve({id:'cb-tattoo-sheet'})})).title).toContain('Design Preview');
 });
 it('excludes it from the public catalogue query',async()=>{
  await readPublicProducts();
  const [sql,params]=state.q.mock.calls[0];
  expect(sql).toContain('NOT (p.id = ANY($1::text[]))');expect(params).toEqual([['cb-tattoo-sheet']]);
 });
});

describe('variant order and default (#19)',()=>{
 it('lists variants in insertion order (XS..3XL), not alphabetically',async()=>{
  await readPublicProducts();
  expect(state.q.mock.calls[0][0]).toContain('ORDER BY v.id)');expect(state.q.mock.calls[0][0]).not.toContain('ORDER BY v.label');
  state.q.mockReset().mockResolvedValue([]);
  await ProductPage({params:Promise.resolve({id:'real-product'})}).catch(()=>{});
  expect(state.q.mock.calls[0][0]).toContain('ORDER BY v.id)');
 });
 it('requires an explicit choice when there are several colour/size options',()=>{
  const html=renderToStaticMarkup(createElement(ProductPurchase,{id:'tee',price:1800,madeToOrder:true,variants:[{label:'Black / XS',priceAdjustment:0},{label:'Black / 2XL',priceAdjustment:0}]}));
  expect(html).toMatch(/<select[^>]*required/);
  expect(html).toContain('<option value="" disabled="" selected="">Choose your options</option>');
  expect(html).not.toContain('<option value="Black / 2XL" selected');expect(html).not.toContain('<option value="Black / XS" selected');
 });
 it('still preselects a single option',()=>{
  const html=renderToStaticMarkup(createElement(ProductPurchase,{id:'cap',price:1400,variants:[{label:'One size',priceAdjustment:0}]}));
  expect(html).toContain('<option value="One size" selected="">');expect(html).not.toContain('<option value="" disabled');
 });
});

describe('review rich data (#52)',()=>{
 it('reports every approved review in aggregateRating while listing the newest three',async()=>{
  state.q.mockImplementation(async(sql:string)=>{
   if(sql.includes('COUNT(*)'))return [{n:40,avg:4.2}];
   if(sql.includes('product_reviews'))return [1,2,3].map(i=>({author:'Buyer '+i,rating:5,body:'Great',created_at:'2026-11-0'+i}));
   return [{id:'real-product',name:'Real product',price:800,image:'/assets/ugt-logo.png',variants:[]}];
  });
  const html=renderToStaticMarkup(await ProductPage({params:Promise.resolve({id:'real-product'})}));
  expect(html).toContain('"reviewCount":40');expect(html).toContain('"ratingValue":4.2');
  expect(html.match(/"@type":"Review"/g)).toHaveLength(3);
 });
 it('omits aggregateRating when there are no approved reviews',async()=>{
  state.q.mockImplementation(async(sql:string)=>sql.includes('COUNT(*)')?[{n:0,avg:null}]:sql.includes('product_reviews')?[]:[{id:'real-product',name:'Real product',price:800,image:'',variants:[]}]);
  expect(renderToStaticMarkup(await ProductPage({params:Promise.resolve({id:'real-product'})}))).not.toContain('AggregateRating');
 });
});
