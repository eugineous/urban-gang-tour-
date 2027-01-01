import { NextResponse, after } from 'next/server';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { sameOrigin } from '@/lib/server/origin';
import { readJsonObject } from '@/lib/server/json-body';
import { notifyNewBooking } from '@/lib/server/notify';
import {signToken,sessionSecretConfigured} from '@/lib/server/session';
import { ensureBookingsSchema } from '@/lib/server/bookings-schema';
import {isBookingRequestUuid} from '@/lib/shared/booking-contract';
import {LEGACY_BOOKING_TYPES,legacyBookingDetails} from '@/lib/shared/legacy-booking-intake';

const TYPES = ['School Booking', 'Campus Rave', 'Sponsorship', 'Partnership', 'Mega Event', 'Media', 'Join the Crew'];

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function bookingId(requestId: unknown): string {
  const candidate = clean(requestId, 80).replace(/[^a-zA-Z0-9]/g, '');
  // Public clients send a per-attempt random id. Keeping it in the primary key
  // makes a retry idempotent without retaining a device identifier or storing
  // any additional visitor data. Older clients still receive a fresh id.
  const entropy = candidate.length >= 16
    ? candidate
    : `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, '')}`;
  return `B-${entropy.toUpperCase().slice(0, 48)}`;
}

function cleanDate(value: unknown): string | null {
  const raw = clean(value, 20);
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return 'invalid';
  const date = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || raw !== date.toISOString().slice(0, 10) ? 'invalid' : raw;
}

function cleanAttendance(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 500000) return NaN;
  return n;
}

function receipt(req:Request,id:string,duplicate=false){
 const saved={ok:true,id,...(duplicate?{duplicate:true}:{})};
 if(!sessionSecretConfigured())return NextResponse.json(saved);
 // Older installed clients still expect a signed link.
 if(req.headers.get('X-Booking-Receipt')!=='private'){
  return NextResponse.json({...saved,statusToken:signToken({scope:'booking_status',bookingId:id},30)});
 }
 const response=NextResponse.json({...saved,privateStatus:true});
 response.cookies.set('tour_booking_'+id,signToken({scope:'booking_status',bookingId:id},1/48),{
  httpOnly:true,secure:new URL(req.url).protocol==='https:',sameSite:'strict',path:'/book/status',maxAge:1800,
 });
 return response;
}

export async function POST(req: Request) {
  const result = await submitBooking(req);
  result.headers.set('Cache-Control', 'private, no-store');
  return result;
}

async function submitBooking(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  if(req.headers.has('X-Booking-Receipt')&&req.headers.get('X-Booking-Receipt')!=='private')return NextResponse.json({error:'invalid_receipt_mode'},{status:400});
  const privateReceipt=req.headers.get('X-Booking-Receipt')==='private';
  if(privateReceipt&&!sessionSecretConfigured())return NextResponse.json({error:'booking_unavailable'},{status:503});
  // Per device, not per IP — see lib/server/ratelimit.ts.
  if (!rateLimit('bookings:' + clientIp(req), 5, 60_000, req)) {
    return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  }
  let body: any;
  // Bounded read: field limits only run after the parse, so cap the bytes first.
  const parsed = await readJsonObject(req, 16384);
  if (!parsed.ok) return NextResponse.json({ error: parsed.status === 400 ? 'invalid_json' : parsed.error }, { status: parsed.status });
  body = parsed.value;
  if(!body||typeof body!=='object'||Array.isArray(body))return NextResponse.json({error:'invalid_body'},{status:400});
  if(privateReceipt&&!isBookingRequestUuid(body.requestId))return NextResponse.json({error:'invalid_request_id'},{status:400});
  for(const [field,limit]of [['name',100],['org',200],['email',254],['phone',20],['message',3000],['eventBrief',1000],['venue',200],['county',40],['budget',20]] as const){if(body[field]!==undefined&&(typeof body[field]!=='string'||body[field].length>limit))return NextResponse.json({error:'invalid_'+field},{status:400});}

  // strict schema: reject unexpected fields
  const allowed = new Set([
    'name',
    'org',
    'email',
    'phone',
    'type',
    'message',
    'preferredDate',
    'expectedAttendance',
    'eventBrief',
    'schoolContactConfirmed',
    'privacyAccepted',
    'requestId',
    ...(!privateReceipt?['venue','county','budget']:[]),
  ]);
  for (const k of Object.keys(body)) {
    if (!allowed.has(k)) return NextResponse.json({ error: `unexpected_field:${k}` }, { status: 400 });
  }
  const name = clean(body.name, 100);
  const org = clean(body.org, 200);
  const email = clean(body.email, 254).toLowerCase();
  const phone = clean(body.phone, 20);
  const type = clean(body.type, 40);
  const message = clean(body.message, 3000);
  const preferredDate = cleanDate(body.preferredDate);
  const expectedAttendance = cleanAttendance(body.expectedAttendance);
  const rawBrief = clean(body.eventBrief, 1000);
  const extended=legacyBookingDetails(body,rawBrief);
  if(!extended.ok)return NextResponse.json({error:extended.error},{status:400});
  const eventBrief=extended.brief;
  if (name.length < 2) return NextResponse.json({ error: 'invalid_name' }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
  if (!(privateReceipt?TYPES:LEGACY_BOOKING_TYPES as readonly string[]).includes(type)) return NextResponse.json({ error: 'invalid_type' }, { status: 400 });
  if (phone && !/^[+()\d\s-]{7,20}$/.test(phone)) return NextResponse.json({ error: 'invalid_phone' }, { status: 400 });
  if (preferredDate === 'invalid') return NextResponse.json({ error: 'invalid_preferred_date' }, { status: 400 });
  if (Number.isNaN(expectedAttendance)) return NextResponse.json({ error: 'invalid_expected_attendance' }, { status: 400 });
  if (type === 'School Booking') {
    // A booking enquiry must come from an adult or authorised institution
    // contact. The public form intentionally does not collect student names,
    // guardian details, health information or other safeguarding data.
    if (!org) return NextResponse.json({ error: 'school_org_required' }, { status: 400 });
    if (message.length < 10) return NextResponse.json({ error: 'school_request_details_required' }, { status: 400 });
    if (body.schoolContactConfirmed !== true) return NextResponse.json({ error: 'school_contact_confirmation_required' }, { status: 400 });
  }

  // Old already-open clients have no consent field; preserve their verified
  // retained contract. Every new private client must attest consent, and an
  // explicit non-true value is never treated as acceptance.
  if ((privateReceipt||body.privacyAccepted!==undefined)&&body.privacyAccepted!==true)return NextResponse.json({ error: 'privacy_confirmation_required' }, { status: 400 });

  const booking = {
    id: bookingId(body.requestId),
    name,
    org,
    email,
    phone,
    type,
    message,
    preferredDate,
    expectedAttendance,
    eventBrief,
    date: new Date().toISOString(),
    status: 'new',
  };

  // persist to DB when configured (admin Bookings Inbox reads from here)
  try {
    const { q, hasDb } = await import('@/lib/server/db');
    if (!hasDb()) return NextResponse.json({ error: 'booking_unavailable' }, { status: 503 });
    await ensureBookingsSchema();
    const inserted = await q<{ id: string }>(
      `INSERT INTO bookings (id, name, org, email, phone, type, message, preferred_date, expected_attendance, event_brief, venue, county, budget_range, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'site')
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [booking.id, name, org, email, phone, type, message, preferredDate, expectedAttendance, eventBrief,extended.venue,extended.county,extended.budget]
    );
    // A browser retry with the same random request id is already in the desk.
    // Return the same acknowledgement and do not notify or create another lead.
    if (!inserted.length){
     const existing=await q<{id:string}>(`SELECT id FROM bookings WHERE id=$1 AND name=$2 AND org=$3 AND email=$4 AND phone=$5 AND type=$6 AND message=$7 AND preferred_date IS NOT DISTINCT FROM $8::date AND expected_attendance IS NOT DISTINCT FROM $9::integer AND event_brief=$10 AND COALESCE(venue,'')=$11 AND COALESCE(county,'')=$12 AND COALESCE(budget_range,'')=$13`,[booking.id,name,org,email,phone,type,message,preferredDate,expectedAttendance,eventBrief,extended.venue,extended.county,extended.budget]);
     if(!existing.length)return NextResponse.json({error:'request_details_changed'},{status:409});
     return receipt(req,booking.id,true);
    }
  } catch (e) {
    console.error('[booking-db] persistence failed');
    return NextResponse.json({ error: 'booking_unavailable' }, { status: 503 });
  }

  // Routine "new booking" owner notification is opt-in and only runs after
  // the desk has durably accepted the request. It never blocks the response.
  const notificationMessage = [
    message,
    preferredDate ? `Preferred date: ${preferredDate}` : '',
    expectedAttendance ? `Expected attendance: ${expectedAttendance}` : '',
    eventBrief ? `Event brief: ${eventBrief}` : '',
  ].filter(Boolean).join('\n\n');
  after(() => notifyNewBooking({ id: booking.id, name, org, email, phone, type, message: notificationMessage }));

  return receipt(req,booking.id);
}
