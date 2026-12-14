-- Owner correction received 14 December 2026, Africa/Nairobi.
-- Deploy the matching public/events/mr-miss-uon-2026.jpg before applying.
-- Poster and listed categories: https://madfun.com/events/mr-and-mrs-uon
-- Source: https://madfun-assets.s3.af-south-1.amazonaws.com/events/432b6b47-177e-4fde-8951-8e4a3f1c8c6e/images/20261124_fe9a307a3c45.jpg
-- https://apps.little.africa/events/mr-mrs-uon also lists 09:00. The
-- organiser artwork says 16:00, so leave the calendar time unset.
-- Run once against the catalogue, separately from a Worker deployment.
-- The two changes and their audit records are atomic. No ticket or order writes.
BEGIN;
SET LOCAL lock_timeout = '3s';
LOCK TABLE tour_events IN SHARE ROW EXCLUSIVE MODE;
DO $correction$
DECLARE
  bash tour_events%ROWTYPE;
  pageant_id CONSTANT text := 'mr-miss-uon-2026';
  batch CONSTANT text := 'campus-correction-20261214';
BEGIN
  IF EXISTS (SELECT FROM audit_log WHERE action='campus_event_correction' AND detail->>'batch'=batch) THEN
    RETURN;
  END IF;
  SELECT * INTO STRICT bash FROM tour_events WHERE id='mku-end-of-year-bash-2026';
  IF bash.kind <> 'partner' OR bash.slug <> bash.id OR bash.status <> 'published'
     OR bash.event_date IS DISTINCT FROM DATE '2026-12-18'
     OR bash.name <> 'MKU End-of-Year Bash 2026' OR bash.tiers IS DISTINCT FROM '[]'::jsonb
     OR bash.partner_details->>'admission' IS DISTINCT FROM 'unconfirmed'
     OR coalesce(bash.partner_details->>'ticketUrl','') <> '' THEN
    RAISE EXCEPTION 'MKU listing has changed. Reconcile with the current catalogue.';
  END IF;
  IF EXISTS (SELECT FROM tour_events WHERE id=pageant_id OR slug=pageant_id OR
    (event_date BETWEEN DATE '2026-01-01' AND DATE '2026-12-31'
      AND name ~* '(mr|mister).*miss' AND name ~* '(uon\M|university of nairobi)')) THEN
    RAISE EXCEPTION 'Possible existing UoN pageant. Review before creating another record.';
  END IF;

  UPDATE tour_events SET status='cancelled', previous_start_at=event_date, event_date='2026-12-11',
    date_label='', event_time='', updated_at=now(),
    description='The MKU End-of-Year Bash began on Friday 11 December 2026 and was cancelled shortly afterwards.',
    partner_details=jsonb_set(partner_details,'{role}','"Entertainment partner"'::jsonb)
  WHERE id=bash.id;

  INSERT INTO tour_events (id,slug,kind,name,status,event_date,city,venue,image,description,partner_details,tiers)
  VALUES (pageant_id,pageant_id,'partner','Mr & Miss UoN 26/27','announced','2026-12-18','Nairobi','A.S.K. Dome','/events/mr-miss-uon-2026.jpg',
    'The University of Nairobi and Sherehe Vibes Africa present the Mr & Miss UoN 26/27 finale at A.S.K. Dome in Nairobi on Friday 18 December. The poster lists regular tickets at KES 150, VIP at KES 500 and VVIP at KES 1,000. It says 4 pm, while ticketing sites list 9 am. Check the start time and ticket availability with the organisers before travelling.',
    '{"organizer":"University of Nairobi and Sherehe Vibes Africa","client":"","role":"","admission":"external","ticketUrl":"https://madfun.com/events/mr-and-mrs-uon","institutions":["University of Nairobi"],"posters":[],"newsSlug":"","posterCaption":"Mr & Miss UoN 26/27. Poster by the University of Nairobi and Sherehe Vibes Africa via Madfun."}'::jsonb,
    '[]'::jsonb);

  INSERT INTO audit_log(actor,action,detail) VALUES
    (current_user,'campus_event_correction',jsonb_build_object('batch',batch,'id',bash.id,
      'oldDate',bash.event_date,'date','2026-12-11','status','cancelled',
      'note','Owner reported no turnout after the event began.','previous',to_jsonb(bash))),
    (current_user,'campus_event_correction',jsonb_build_object('batch',batch,'id',pageant_id,
      'date','2026-12-18','status','announced','admission','external','timeConfirmed',false));
END
$correction$;
COMMIT;
