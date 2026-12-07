import {it,expect} from 'vitest';
import {existsSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {HomeMerch} from '@/ui/components/HomeDiscovery';
import ProductImage from '@/app/_components/merch/ProductImage';
import {eventMerch} from '@/data/fan-merch';
import {officialMerchProducts as merchProducts} from '@/data/official-merch';
import {getOfficialMerchDesign,getOfficialMerchImage} from '@/data/official-merch';
it('shows the actual merchandise preview instead of the catalogue artwork placeholder',()=>{
 const html=renderToStaticMarkup(createElement(HomeMerch,{products:[{id:'ugt-oversized-tee',name:'UGT tee',price:1800,made_to_order:true,image:'/assets/color-blast/original-artwork.png',variants:[]}]}));
 expect(html).toContain('data-studio-product="ugt-oversized-tee"');
 expect(html).toContain('/merch/official/oversized-tee/black.webp');
 expect(html).not.toContain('src="/assets/color-blast/original-artwork.png"');
});
it.each(merchProducts)('renders a product-specific preview for $id',product=>{
 const html=renderToStaticMarkup(createElement(ProductImage,{product:{...product,made_to_order:true}}));
 expect(html).toContain('data-studio-product="'+product.id+'"');
});
it('uses the selected colour when a matching view exists',()=>{
 const html=renderToStaticMarkup(createElement(ProductImage,{product:{...merchProducts.find(p=>p.id==='ugt-oversized-tee')!,made_to_order:true},variant:'White / M'}));
 expect(html).toContain('data-example-colour="White"');
 expect(html).toContain('/merch/official/oversized-tee/white.webp');
});
it('preserves ordinary catalogue photography for other products',()=>{
 const html=renderToStaticMarkup(createElement(ProductImage,{product:{id:'other',name:'Other product',price:100,image:'/photos/item.jpg',variants:[]}}));
 expect(html).toContain('src="/photos/item.jpg"');
 expect(html).not.toContain('data-studio-product');
});
it.each(merchProducts)('ships each official colour mockup for $id',product=>{
 const design=getOfficialMerchDesign(product.id);
 expect(design?.colours.length).toBeGreaterThanOrEqual(2);
 expect(design?.colours).toEqual(expect.arrayContaining(product.colorNames));
 for(const colour of design!.colours){
  const image=getOfficialMerchImage(product.id,colour);
  expect(existsSync('public'+image?.src)).toBe(true);
 }
});
it.each(eventMerch)('ships three mockups and an admin-compatible ID for $name',product=>{
 expect(product.id).toBe(product.name.toLowerCase().replace(/[^a-z0-9]+/g,'-'));
 expect(product.colours).toHaveLength(3);
 for(const colour of product.colours)expect(existsSync('public'+getOfficialMerchImage(product.id,colour)?.src)).toBe(true);
});
