// Server-rendered presentation and callback contracts, not browser/payment tests.
import {Children,createElement,isValidElement,type ChangeEvent,type ReactElement,type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';
import ShopCatalogueView,{ShopDesignCard,ShopIntro,ShopLiveProductCard,ShopNoProductsNotice} from '@/app/_components/ShopCatalogueView';
import {buildShopCatalogue,filterShopCatalogue,type LiveShopProduct} from '@/lib/shop-discovery';
import {officialMerchProducts as merchProducts} from '@/data/official-merch';
import {formatMessage,type Catalogue,type MessageValues} from '@/lib/i18n/messages';

// These callback-contract tests inspect function output directly. Keep their
// existing event/payload assertions while supplying the English label hooks.
vi.mock('@/ui/i18n/LanguageProvider',async original=>({
 ...await original<typeof import('@/ui/i18n/LanguageProvider')>(),
 useInterfaceLanguage:()=>({locale:'en'}),
 useMessages:(catalogue:Catalogue<string>)=>(key:string,values?:MessageValues)=>formatMessage(catalogue,'en',key,values).text,
}));

const product:LiveShopProduct={
 id:'original tee',name:'Original Tour Tee',price:1500,image:'/uploads/original-tee.jpg',category:'Apparel',
 description:'Original supplied artwork on the live tee.',stock:8,name_on_back_enabled:true,
 variants:[{label:'Black / M',priceAdjustment:0,stock:0},{label:'White / L',priceAdjustment:200,stock:4}],
};
const productProps=()=>({product,variation:'White / L',full:false,printableName:'Amina',onVariation:vi.fn(),onName:vi.fn(),onAdd:vi.fn()});
type NodeProps={children?:ReactNode;[name:string]:unknown};
function elements(node:ReactNode):ReactElement<NodeProps>[] {
 const result:ReactElement<NodeProps>[]=[];
 Children.forEach(node,child=>{
  if(!isValidElement<NodeProps>(child))return;
  result.push(child);result.push(...elements(child.props.children));
 });
 return result;
}
function catalogueProps(products=buildShopCatalogue([product])){
 return {products,categories:['Apparel','Headwear'],availability:'all',search:'',sort:'featured',category:'',
  printableNames:{[product.id]:'Amina'},onAvailability:vi.fn(),onSearch:vi.fn(),onSort:vi.fn(),onCategory:vi.fn(),
  variationFor:()=> 'White / L',selectionFull:()=>false,onVariation:vi.fn(),onName:vi.fn(),onAdd:vi.fn()};
}

describe('current collection shop presentation',()=>{
 it('clears the complete parent discovery state before following the Shop all catalogue anchor',()=>{
  const state={selected:'ugt-hoodie',search:'hoodie',category:'Apparel',availability:'designs',sort:'low'};
  const props={...catalogueProps(),...state,onResetDiscovery:()=>Object.assign(state,{selected:'',search:'',category:'',availability:'all',sort:'featured'})};
  const link=elements(ShopCatalogueView(props)).find(node=>node.type==='a'&&node.props.href==='#shop-product-grid');
  expect(link).toBeDefined();expect(link!.props.onClick).toBeTypeOf('function');
  (link!.props.onClick as ()=>void)();
  expect(state).toEqual({selected:'',search:'',category:'',availability:'all',sort:'featured'});
  expect(props.onAdd).not.toHaveBeenCalled();
 });
 it('offers a native reset button while filtered products still match',()=>{
  const props={...catalogueProps(buildShopCatalogue([product]).filter(item=>item.id===product.id)),search:'tour'};
  const nodes=elements(ShopCatalogueView(props));
  const reset=nodes.find(node=>node.type==='button'&&node.props.children==='Reset filters');
  expect(renderToStaticMarkup(createElement(ShopCatalogueView,props))).toContain('data-shop-product="original tee"');
  expect(reset).toBeDefined();expect(reset!.props.type).toBe('button');
  (reset!.props.onClick as ()=>void)();
  expect(props.onSearch).toHaveBeenCalledWith('');expect(props.onCategory).toHaveBeenCalledWith('');
  expect(props.onAvailability).toHaveBeenCalledWith('all');expect(props.onSort).toHaveBeenCalledWith('featured');
 });
 it('makes reset available for a hidden parent item selection and removes it when discovery is clear',()=>{
  const props=catalogueProps();
  const filtered=elements(ShopCatalogueView({...props,hasActiveDiscovery:true}));
  expect(filtered.some(node=>node.type==='button'&&node.props.children==='Reset filters')).toBe(true);
  const clear=elements(ShopCatalogueView(props));
  expect(clear.some(node=>node.type==='button'&&node.props.children==='Reset filters')).toBe(false);
 });
 it('opens a real category URL independently of a previous product selection and search',()=>{
  const state={selected:'ugt-snapback',search:'cap',category:'Headwear',availability:'designs',sort:'low'};
  const props={...catalogueProps(),...state,
   onResetDiscovery:()=>Object.assign(state,{selected:'',search:'',category:'',availability:'all',sort:'featured'}),
   onCategory:(value:string)=>{state.category=value},
  };
  const apparel=elements(ShopCatalogueView(props)).find(node=>node.type==='a'&&node.props['data-shop-collection']==='Apparel');
  expect(apparel).toBeDefined();expect(apparel!.props.href).toBe('/shop/category/apparel');
  expect(apparel!.props.onClick).toBeUndefined();
 });
 it('offers a canonical All merchandise category link that leaves current filters behind',()=>{
  const props={...catalogueProps(),search:'no matches',category:'Headwear',availability:'designs',sort:'high'};
  const all=elements(ShopCatalogueView(props)).find(node=>node.type==='a'&&node.props.children==='All merchandise');
  expect(all).toBeDefined();expect(all!.props.href).toBe('/shop');
  expect(all!.props.onClick).toBeUndefined();
 });
 it('uses actual category images and canonical category links for both cards and pills',()=>{
  const props={...catalogueProps(),search:'no matches',availability:'designs',category:'Headwear'};
  const nodes=elements(ShopCatalogueView(props));
  const apparel=nodes.find(node=>node.type==='a'&&node.props['data-shop-collection']==='Apparel');
  const headwear=nodes.find(node=>node.type==='a'&&node.props['data-shop-collection']==='Headwear');
  expect(apparel).toBeDefined();expect(headwear).toBeDefined();
  expect(apparel!.props.href).toBe('/shop/category/apparel');expect(headwear!.props.href).toBe('/shop/category/headwear');
  const html=renderToStaticMarkup(apparel!);
  expect(html).toContain('/uploads/original-tee.jpg');
  expect(renderToStaticMarkup(headwear!)).toContain('data-studio-product="ugt-snapback"');
  expect(nodes.some(node=>node.type==='a'&&node.props.href==='/shop/category/headwear'&&node.props.children==='Headwear')).toBe(true);
 });
 it('keeps collection image filters available when the current results are empty',()=>{
  const props=catalogueProps([]);
  const html=renderToStaticMarkup(createElement(ShopCatalogueView,props));
  expect(html).toContain('data-shop-collection="Apparel"');expect(html).toContain('data-shop-collection="Headwear"');
  expect(html).toContain('data-studio-product="ugt-oversized-tee"');expect(html).toContain('data-studio-product="ugt-snapback"');
  expect(html).not.toContain('data-shop-product=');expect(html).not.toContain('data-shop-design=');
 });
 it('links an activated UGT hero to its real made-to-order product instead of claiming it is not on sale',()=>{
  const featuredProduct={...product,id:'ugt-oversized-tee',name:'UGT Oversized Tee',made_to_order:true,stock:null};
  const html=renderToStaticMarkup(createElement(ShopIntro,{featuredProduct}));
  expect(html).toContain('href="/shop/ugt-oversized-tee"');
  expect(html).toContain('Made to order');expect(html).not.toContain('not on sale');
 });
 it('labels an approved made-to-order product and offers purchase without asserting ready stock',()=>{
  const html=renderToStaticMarkup(createElement(ShopLiveProductCard,{...productProps(),product:{...product,id:'ugt-hoodie',made_to_order:true,stock:null,variants:[{label:'Black / M',priceAdjustment:0,stock:null}]},variation:'Black / M'}));
  expect(html).toContain('Made to order');expect(html).toContain('Add to cart');expect(html).not.toContain('8 available');expect(html).not.toContain('Out of stock');
  expect(html).toContain('data-studio-product="ugt-hoodie"');
 });
 it('keeps legacy p1 artwork in its live product card rather than the featured hero',()=>{
  const legacy={...product,id:'p1',name:'Magenta Oversized Tee',image:'/assets/merch/magenta-tee.png',price:900,stock:null,variants:[]};
  const hero=renderToStaticMarkup(createElement(ShopIntro));
  expect(hero).toContain('data-studio-product="ugt-oversized-tee"');
  expect(hero).not.toContain('/shop/p1');expect(hero).not.toContain('/assets/merch/magenta-tee.png');
  const card=renderToStaticMarkup(createElement(ShopLiveProductCard,{...productProps(),product:legacy}));
  expect(card).toContain('href="/shop/p1"');expect(card).toContain('src="/assets/merch/magenta-tee.png"');
  expect(card).toContain('KES 900');expect(card).not.toContain('8 available');
 });
 it('explains when no products are on sale while preserving all 38 design previews',()=>{
  const notice=renderToStaticMarkup(createElement(ShopNoProductsNotice));
  expect(notice).toContain('No products currently on sale.');
  expect(notice).toContain('href="/shop/lookbook"');
  expect(notice).toContain('Samples and stock are unconfirmed.');
  expect(notice).not.toContain('The next drop is being prepared.');
  expect(notice).not.toContain('Add to cart');expect(notice).not.toContain('/checkout');
  const catalogue=renderToStaticMarkup(createElement(ShopCatalogueView,catalogueProps(buildShopCatalogue([]))));
  expect(catalogue.match(/data-shop-design=/g)).toHaveLength(38);
  expect(catalogue).toContain('38 items');
  expect(catalogue).not.toContain('data-shop-product=');
 });
 it('renders one shop heading, catalogue anchor and real cart/lookbook destinations',()=>{
  const html=renderToStaticMarkup(createElement(ShopIntro,{cartCount:3,selected:product.id}));
  expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);
  expect(html).toContain('<h1>Shop.</h1>');expect(html).toContain('href="#merchandise-catalogue"');
  expect(html).toContain('href="/cart"');expect(html).toContain('View cart (3)');
  expect(html).toContain('href="/shop"');expect(html).toContain('href="/shop/lookbook"');
  expect(html).toContain('data-studio-product="ugt-oversized-tee"');
  expect(html).toContain('UGT · design preview · not on sale');
  expect(html).not.toContain('/uploads/original-tee.jpg');expect(html).not.toContain('KES');
 });
 it('shows the existing studio preview before live products load without purchase claims',()=>{
  const html=renderToStaticMarkup(createElement(ShopIntro));
  expect(html).toContain('data-studio-product="ugt-oversized-tee"');
  expect(html).toContain('/merch/official/oversized-tee/black.webp');
  expect(html).toContain('not on sale');expect(html).not.toContain('View all merchandise');
  expect(html).toContain('View cart (0)');expect(html).not.toContain('/checkout');
  expect(html).not.toContain('Add to cart');expect(html).not.toContain('In stock');
 });
 it('renders the exact artwork, encoded detail URL and selected-variation price',()=>{
  const html=renderToStaticMarkup(createElement(ShopLiveProductCard,productProps()));
  expect(html).toContain('data-shop-product="original tee"');expect(html).toContain('src="/uploads/original-tee.jpg"');
  expect(html).toContain('href="/shop/original%20tee"');expect(html).toContain('KES 1,700');
  expect(html).toMatch(/<option[^>]*value="Black \/ M"[^>]*disabled=""/);
  expect(html).toContain('4 available');expect(html).not.toContain('8 available');
  expect(html).toContain('href="/refund-policy"');
  expect(html).toContain('aria-label="Variation for Original Tour Tee"');
  expect(html).toContain('aria-label="Printed name for Original Tour Tee"');
  expect(html).toContain('maxLength="24"');expect(html).toContain('value="Amina"');
 });
 it('only presents printed-name controls for an explicit live-product opt-in',()=>{
  for(const enabled of [false,undefined]){
   const html=renderToStaticMarkup(createElement(ShopLiveProductCard,{...productProps(),product:{...product,name_on_back_enabled:enabled}}));
   expect(html).not.toContain('Printed name for');expect(html).not.toContain('Name on the back');
  }
 });
 it('shows sold-out and cart-limit states without offering an enabled add button',()=>{
  const sold=renderToStaticMarkup(createElement(ShopLiveProductCard,{...productProps(),variation:'Black / M',full:true}));
  expect(sold).toContain('Out of stock');expect(sold).toMatch(/<button[^>]*disabled=""[^>]*>Out of stock<\/button>/);
  const full=renderToStaticMarkup(createElement(ShopLiveProductCard,{...productProps(),full:true}));
  expect(full).toContain('Your cart has the available quantity');expect(full).toMatch(/<button[^>]*disabled=""[^>]*>In your cart<\/button>/);
 });
 it('connects product selection, personalization and add actions to their existing callbacks',()=>{
  const props=productProps(),nodes=elements(ShopLiveProductCard(props));
  const select=nodes.find(node=>node.type==='select');const input=nodes.find(node=>node.type==='input');
  const button=nodes.find(node=>node.type==='button');
  expect(select).toBeDefined();expect(input).toBeDefined();expect(button).toBeDefined();
  (select!.props.onChange as (event:ChangeEvent<HTMLSelectElement>)=>void)({target:{value:'Black / M'}} as ChangeEvent<HTMLSelectElement>);
  (input!.props.onChange as (event:ChangeEvent<HTMLInputElement>)=>void)({target:{value:'Lucy'}} as ChangeEvent<HTMLInputElement>);
  (button!.props.onClick as ()=>void)();
  expect(props.onVariation).toHaveBeenCalledWith('Black / M');expect(props.onName).toHaveBeenCalledWith('Lucy');expect(props.onAdd).toHaveBeenCalledOnce();
 });
 it('keeps design previews clearly separate from live stock and purchase actions',()=>{
  const design=buildShopCatalogue([])[0];const html=renderToStaticMarkup(createElement(ShopDesignCard,{product:design}));
  expect(html).toContain('data-shop-design="'+design.id+'"');expect(html).toContain('Design · not on sale');
  expect(html).not.toContain('KES');
  expect(html).toContain('Notify me at launch');
  expect(html).toContain('mailto:admin@urbangangtour.co.ke?subject=');
  expect(html).toContain(encodeURIComponent('/shop/'+design.id));
  expect(html).toContain('href="/shop/'+design.id+'"');expect(html).not.toContain('href="/shop/design-bag"');
  expect(html).not.toContain('Add to cart');expect(html).not.toContain('/checkout');expect(html).not.toContain('<button');
 });
 it('renders all fourteen supplied live fixtures alongside every preview in one catalogue',()=>{
  const live=Array.from({length:14},(_,i)=>({...product,id:'live-'+i,name:'Live product '+i}));
  const products=buildShopCatalogue(live);const props=catalogueProps(products);
  const html=renderToStaticMarkup(createElement(ShopCatalogueView,props));
  expect(products).toHaveLength(14+merchProducts.length+15);
  expect(html.match(/data-shop-product=/g)).toHaveLength(14);expect(html.match(/data-shop-design=/g)).toHaveLength(38);
  expect(html.match(/data-design-collection-note/g)).toHaveLength(1);
  expect(html.match(/href="\/shop\/design-bag"/g)).toHaveLength(1);
  expect(html).toContain('Designs are not on sale. Samples, final prices and stock are unconfirmed.');
  expect(html.match(/Design · not on sale/g)).toHaveLength(38);expect(html).not.toContain('Proposed KES');
  expect(html.match(/Price to be confirmed/g)).toHaveLength(38);
  expect(html.lastIndexOf('data-shop-product=')).toBeLessThan(html.indexOf('data-design-collection-note'));
  expect(html.indexOf('data-design-collection-note')).toBeLessThan(html.indexOf('data-shop-design='));
  expect(html).toContain('id="merchandise-catalogue"');expect(html).toContain('52 items');
  expect(html).toContain('Merchandise categories');expect(html).toContain('All merchandise &amp; designs');
  expect(html).toContain('Price: low to high');expect(html).toContain('Price: high to low');
  expect(props.onAdd).not.toHaveBeenCalled();
 });
 it('passes search, availability and sort choices to the existing catalogue state',()=>{
  const props=catalogueProps();const nodes=elements(ShopCatalogueView(props));
  const search=nodes.find(node=>node.type==='input'&&node.props.type==='search');
  const availability=nodes.find(node=>node.type==='select'&&node.props.value==='all');
  const sort=nodes.find(node=>node.type==='select'&&node.props.value==='featured');
  (search!.props.onChange as (event:ChangeEvent<HTMLInputElement>)=>void)({target:{value:'hoodie'}} as ChangeEvent<HTMLInputElement>);
  (availability!.props.onChange as (event:ChangeEvent<HTMLSelectElement>)=>void)({target:{value:'designs'}} as ChangeEvent<HTMLSelectElement>);
  (sort!.props.onChange as (event:ChangeEvent<HTMLSelectElement>)=>void)({target:{value:'low'}} as ChangeEvent<HTMLSelectElement>);
  expect(props.onSearch).toHaveBeenCalledWith('hoodie');expect(props.onAvailability).toHaveBeenCalledWith('designs');
  expect(props.onSort).toHaveBeenCalledWith('low');
 });
 it('renders filtered or empty data truthfully without inventing replacement products',()=>{
  const filtered=filterShopCatalogue(buildShopCatalogue([product]),{query:'hoodie'});
  const html=renderToStaticMarkup(createElement(ShopCatalogueView,catalogueProps(filtered)));
  expect(html).toContain('3 items');expect(html.match(/data-shop-design=/g)).toHaveLength(3);expect(html).not.toContain('data-shop-product=');
  const empty=renderToStaticMarkup(createElement(ShopCatalogueView,catalogueProps([])));
  expect(empty).toContain('0 items');expect(empty).not.toContain('data-shop-product=');expect(empty).not.toContain('data-shop-design=');
 });
});
