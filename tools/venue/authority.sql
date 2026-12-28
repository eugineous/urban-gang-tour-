-- Disposable rehearsal fixture only. This is deliberately outside migrations.
CREATE TABLE venue_authority (
 event_id text PRIMARY KEY,
 phase text NOT NULL DEFAULT 'cloud' CHECK (phase IN ('cloud','preparing','local','reconciling')),
 epoch integer NOT NULL DEFAULT 0 CHECK (epoch >= 0),
 operation uuid UNIQUE,
 hub text,
 envelope jsonb,
 CHECK (phase <> 'local' OR (operation IS NOT NULL AND hub IS NOT NULL AND envelope IS NOT NULL))
);

-- All gates for an event can hold shared locks together. The exclusive
-- handoff waits until every earlier admission commits or rolls back.
CREATE FUNCTION fence_admission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 target text := coalesce(OLD.marketplace_event_id, OLD.event_id);
 current_phase text;
BEGIN
 IF target IS DISTINCT FROM coalesce(NEW.marketplace_event_id, NEW.event_id) THEN
  RAISE EXCEPTION 'event_changed';
 END IF;
 INSERT INTO venue_authority(event_id) VALUES(target) ON CONFLICT DO NOTHING;
 SELECT phase INTO STRICT current_phase FROM venue_authority WHERE event_id=target FOR SHARE;
 IF current_phase <> 'cloud' THEN
  RAISE EXCEPTION 'venue_authority_active' USING ERRCODE='PUG01';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fence_admission BEFORE UPDATE OF used_at ON tickets
 FOR EACH ROW WHEN (OLD.used_at IS DISTINCT FROM NEW.used_at)
 EXECUTE FUNCTION fence_admission();
