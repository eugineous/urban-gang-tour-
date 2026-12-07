'use client';
import GeneratedProductImage from './GeneratedProductImage';
import {getOfficialMerchCover,getOfficialMerchImage,merchVariantColour} from '@/data/official-merch';
import {getColourPreview} from '@/data/merch-gallery';
import type {LiveShopProduct} from '@/lib/shop-discovery';

/** Shared display only: never changes catalogue prices, availability or cart data. */
export default function ProductImage({product,variant,fit}:{product:LiveShopProduct;variant?:string;fit?:'contain'|'cover'}){
 const colour=merchVariantColour(variant);
 const official=(colour&&getOfficialMerchImage(product.id,colour))
   ||getOfficialMerchCover(product.id,product.variants.map(option=>option.label));
 if(official)return <GeneratedProductImage id={product.id} colour={official.colour} fit={fit}/>;

 const tile=product.made_to_order?getColourPreview(product.id,colour||'Black'):undefined;
 if(tile)return <GeneratedProductImage id={product.id} colour={colour} tile={tile} fit={fit}/>;
 return product.image?<img src={product.image} alt={product.name} width={400} height={500} loading="lazy" decoding="async"/>:null;
}
