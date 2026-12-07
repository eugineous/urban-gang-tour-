import type {MerchProduct} from '@/data/color-blast';
import {eventMerch} from '@/data/fan-merch';
import {getOfficialMerchImage,isRetiredColorBlastProduct,officialMerchProducts} from '@/data/official-merch';

export type LiveShopProduct={id:string;name:string;price:number;image?:string;category?:string;description?:string;name_on_back_enabled?:boolean;made_to_order?:boolean;stock?:number|null;variants:{label:string;priceAdjustment:number;sku?:string;stock?:number|null}[]};
export type ShopCatalogueProduct =
 | (LiveShopProduct & {preview: false})
 | (Omit<LiveShopProduct, 'price'> & {preview: true; price: number | null});

const fanPreviews = eventMerch.map(item => ({
 id: item.id, name: item.name, category: item.category, description: item.description,
 image: getOfficialMerchImage(item.id,item.colours[2])?.src, price: null, variants: [],
}));

/** Discovery only. Never add proposed designs to the authoritative payment catalogue. */
export function buildShopCatalogue(live:LiveShopProduct[],designs:readonly MerchProduct[]=officialMerchProducts):ShopCatalogueProduct[]{
 const seen=new Set<string>(),result:ShopCatalogueProduct[]=[];
 for(const product of live){if(isRetiredColorBlastProduct(product.id)||seen.has(product.id))continue;seen.add(product.id);result.push({...product,preview:false})}
 for(const design of [...designs,...fanPreviews]){if(isRetiredColorBlastProduct(design.id)||seen.has(design.id))continue;seen.add(design.id);result.push({...design,preview:true})}
 return result;
}
export function filterShopCatalogue(products:ShopCatalogueProduct[],{selected='',category='',query='',availability='all',sort='featured'}:{selected?:string;category?:string;query?:string;availability?:string;sort?:string}){
 const search=query.trim().toLocaleLowerCase('en-KE');
 return products.filter(product=>(!selected||product.id===selected)&&(!category||product.category===category)&&(availability==='all'||(availability==='designs'?product.preview:!product.preview))&&`${product.name} ${product.category||''} ${product.description||''}`.toLocaleLowerCase('en-KE').includes(search))
  .sort((a,b)=>{
   if(sort!=='low'&&sort!=='high')return 0;
   if(a.price===null||b.price===null)return Number(a.price===null)-Number(b.price===null);
   return sort==='low'?a.price-b.price:b.price-a.price;
  });
}
