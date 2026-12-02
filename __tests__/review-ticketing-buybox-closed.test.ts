import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';
import {formatMessage,type Catalogue,type MessageValues} from '@/lib/i18n/messages';

// #42: an unsellable marketplace event shows "sales not open" instead of a
// buyer form and Pay button that checkout would always reject.
vi.mock('next/navigation',()=>({useRouter:()=>({push:vi.fn()})}));
vi.mock('@/ui/i18n/LanguageProvider',async original=>({
 ...await original<object>(),
 useInterfaceLanguage:()=>({locale:'en'}),
 useMessages:(catalogue:Catalogue<string>)=>(key:string,values?:MessageValues)=>formatMessage(catalogue,'en',key,values).text,
}));
import BuyBox from '@/app/marketplace/[eventId]/BuyBox';
const tiers=[{name:'General',price:500,capacity:100}];

describe('marketplace BuyBox sellability',()=>{
 it('renders no form or Pay button when sales are closed',()=>{
  const html=renderToStaticMarkup(createElement(BuyBox,{eventId:'mkt-show',tiers,sellable:false}));
  expect(html).toContain('Ticket sales are not open.');
  expect(html).not.toContain('<form');expect(html).not.toContain('<button');expect(html).not.toContain('<input');
 });
 it('renders the purchase form for a sellable event',()=>{
  const html=renderToStaticMarkup(createElement(BuyBox,{eventId:'mkt-show',tiers,sellable:true}));
  expect(html).toContain('<form');expect(html).toContain('<button');expect(html).not.toContain('Ticket sales are not open.');
 });
});
