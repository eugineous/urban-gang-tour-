import {expect,it,vi} from 'vitest';
import BookingStatus from '@/app/book/status/page';
import {signToken} from '@/lib/server/session';

const store=vi.hoisted(()=>({read:vi.fn(),cookie:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:store.read}));
vi.mock('next/headers',()=>({cookies:async()=>({get:store.cookie})}));

it('checks the signed cookie against the requested reference before reading any booking',async()=>{
 const ref='B-ABCD1234ABCD1234',other='B-1234ABCD1234ABCD';
 const token=signToken({scope:'booking_status',bookingId:ref},1/48);
 const request=(query:{ref?:string;token?:string})=>BookingStatus({searchParams:Promise.resolve(query)});
 store.read.mockResolvedValue([]);
 await request({ref});
 store.cookie.mockReturnValue({value:token});
 await request({ref:other});
 await request({ref:other,token});
 store.cookie.mockReturnValue({value:signToken({scope:'booking_status',bookingId:ref},-1)});
 await request({ref});
 store.cookie.mockReturnValue({value:signToken({scope:'different',bookingId:ref})});
 await request({ref});
 expect(store.read).not.toHaveBeenCalled();
 store.cookie.mockReturnValue({value:token});
 await request({ref});
 expect(store.cookie).toHaveBeenLastCalledWith('tour_booking_'+ref);
 expect(store.read).toHaveBeenCalledWith(expect.any(String),[ref]);
 await request({token});
 expect(store.read).toHaveBeenCalledTimes(2);
});
