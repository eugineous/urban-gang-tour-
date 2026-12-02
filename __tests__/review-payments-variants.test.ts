import {beforeEach,describe,expect,it,vi} from 'vitest';
// #41: a negative variant adjustment applied after a sale discount must not
// produce a negative line that underprices the rest of the cart.
const s=vi.hoisted(()=>({q:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:s.q}));
import {applyVerifiedMerchVariants} from '@/lib/server/merch-variants';
const adjust=(value:number)=>s.q.mockImplementation(async(sql:string)=>sql.includes('price_adjustment')?[{label:'Small',price_adjustment:value}]:[]);
beforeEach(()=>{vi.clearAllMocks()});

describe('verified variant pricing',()=>{
 it('rejects a 70% sale on a 1000 product combined with a -400 variant',async()=>{
  adjust(-400);
  await expect(applyVerifiedMerchVariants([{id:'tee',qty:20,variant:'Small'}],[{id:'tee',qty:20,name:'Tee',unit:300}])).rejects.toThrow('invalid_variant_price');
 });
 it('keeps a cheaper variant that stays non-negative',async()=>{
  adjust(-200);
  const priced=await applyVerifiedMerchVariants([{id:'tee',qty:2,variant:'Small'}],[{id:'tee',qty:2,name:'Tee',unit:300}]);
  expect(priced.lines[0]).toMatchObject({unit:100,variant:'Small',name:'Tee (Small)'});expect(priced.adjustment).toBe(-400);
 });
 it('still allows a fully discounted line with no variant adjustment',async()=>{
  adjust(0);
  const priced=await applyVerifiedMerchVariants([{id:'tee',qty:1,variant:'Small'}],[{id:'tee',qty:1,name:'Tee',unit:0}]);
  expect(priced.lines[0].unit).toBe(0);expect(priced.adjustment).toBe(0);
 });
});
