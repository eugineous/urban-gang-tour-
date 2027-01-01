import {NextResponse} from 'next/server';
import {sessionSecretConfigured} from '@/lib/server/session';
import {PRIVATE_BOOKING_CONTRACT} from '@/lib/shared/booking-contract';

export const dynamic='force-dynamic';
// Contract discovery performs no data read or write and accepts no personal
// inputs. It does not attest that the database or a particular booking works.
export function GET(){
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'};
 return sessionSecretConfigured()
  ?NextResponse.json({ok:true,contract:PRIVATE_BOOKING_CONTRACT,privateReceipt:true},{headers})
  :NextResponse.json({ok:false,error:'booking_unavailable'},{status:503,headers});
}
