-- REVIEW-ONLY migration. Never run on a live or hosted database without
-- separately verified recoverable source, migration rehearsal and owner approval.
-- The disposable local integration fixture is the only allowed execution here.
BEGIN;
CREATE TABLE ugt_school_doc_events (
 event_id text PRIMARY KEY CHECK (event_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ugt_school_doc_members (
 event_id text NOT NULL REFERENCES ugt_school_doc_events(event_id) ON DELETE RESTRICT,
 account_id text NOT NULL CHECK (account_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 role text NOT NULL CHECK (role IN ('owner','school_liaison','synapse_judge','certificate_preparer','authorised_issuer')),
 active boolean NOT NULL DEFAULT false,
 expires_at timestamptz,
 PRIMARY KEY(event_id,account_id)
);
CREATE TABLE ugt_school_documents (
 document_id text PRIMARY KEY CHECK (document_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 event_id text NOT NULL REFERENCES ugt_school_doc_events(event_id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK (kind IN ('school_pack','agreement','programme','award_certificate')),
 category text,
 state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','submitted','approved','rejected','revoked')),
 current_revision integer NOT NULL CHECK (current_revision BETWEEN 1 AND 10000),
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(document_id,event_id),
 CHECK ((kind='award_certificate' AND category IS NOT NULL AND category IN ('modelling','dance','spoken_word','public_speaking','comedy','singing','drama','news_reading','rap','acrobatics','painting','drawing')) OR (kind<>'award_certificate' AND category IS NULL))
);
CREATE TABLE ugt_school_doc_versions (
 document_id text NOT NULL,
 event_id text NOT NULL,
 revision integer NOT NULL CHECK (revision BETWEEN 1 AND 10000),
 digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object' AND octet_length(payload::text)<=24000),
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(document_id,revision),
 UNIQUE(document_id,revision,digest),
 FOREIGN KEY(document_id,event_id) REFERENCES ugt_school_documents(document_id,event_id) ON DELETE RESTRICT
);
ALTER TABLE ugt_school_documents ADD CONSTRAINT ugt_school_doc_current_version FOREIGN KEY(document_id,current_revision) REFERENCES ugt_school_doc_versions(document_id,revision) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE ugt_school_doc_audit (
 audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 document_id text NOT NULL,
 event_id text NOT NULL,
 revision integer NOT NULL,
 snapshot_digest text NOT NULL,
 actor_account_id text NOT NULL,
 action text NOT NULL CHECK (action IN ('create','edit','submit','approve','reject','revoke','credential.reserve','credential.void')),
 state_before text CHECK(state_before IN ('draft','submitted','approved','rejected','revoked')),
 state_after text NOT NULL CHECK(state_after IN ('draft','submitted','approved','rejected','revoked')),
 reason text NOT NULL DEFAULT '' CHECK (length(reason)<=350),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(document_id,revision,action),
 CHECK (action NOT IN ('approve','reject','revoke') OR length(trim(reason))>0),
 FOREIGN KEY(document_id,event_id) REFERENCES ugt_school_documents(document_id,event_id) ON DELETE RESTRICT,
 FOREIGN KEY(document_id,revision,snapshot_digest) REFERENCES ugt_school_doc_versions(document_id,revision,digest) ON DELETE RESTRICT
);
CREATE TABLE ugt_school_doc_credentials (
 token_digest text PRIMARY KEY CHECK (token_digest ~ '^[a-f0-9]{64}$'),
 document_id text NOT NULL,
 event_id text NOT NULL,
 revision integer NOT NULL,
 snapshot_digest text NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','void')),
 reserved_by text NOT NULL,
 reserved_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 UNIQUE(document_id,revision),
 CHECK ((state='pending' AND revoked_at IS NULL) OR (state='void' AND revoked_at IS NOT NULL)),
 FOREIGN KEY(document_id,event_id) REFERENCES ugt_school_documents(document_id,event_id) ON DELETE RESTRICT,
 FOREIGN KEY(document_id,revision,snapshot_digest) REFERENCES ugt_school_doc_versions(document_id,revision,digest) ON DELETE RESTRICT
);
CREATE INDEX ugt_school_doc_event_list ON ugt_school_documents(event_id,updated_at DESC,document_id);
CREATE FUNCTION ugt_school_doc_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable school document record'; END $$;
CREATE TRIGGER ugt_school_doc_version_immutable BEFORE UPDATE OR DELETE ON ugt_school_doc_versions
 FOR EACH ROW EXECUTE FUNCTION ugt_school_doc_immutable();
CREATE TRIGGER ugt_school_doc_audit_immutable BEFORE UPDATE OR DELETE ON ugt_school_doc_audit
 FOR EACH ROW EXECUTE FUNCTION ugt_school_doc_immutable();
CREATE FUNCTION ugt_school_doc_header_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'immutable school document history'; END IF;
 IF NEW.document_id IS DISTINCT FROM OLD.document_id OR NEW.event_id IS DISTINCT FROM OLD.event_id OR
    NEW.kind IS DISTINCT FROM OLD.kind OR NEW.category IS DISTINCT FROM OLD.category OR
    NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
  RAISE EXCEPTION 'immutable school document identity';
 END IF;
 IF NEW.current_revision=OLD.current_revision+1 AND OLD.state IN ('draft','rejected') AND NEW.state='draft' THEN RETURN NEW; END IF;
 IF NEW.current_revision=OLD.current_revision AND ((OLD.state='draft' AND NEW.state='submitted') OR
    (OLD.state='submitted' AND NEW.state IN ('approved','rejected')) OR (OLD.state='approved' AND NEW.state='revoked')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'invalid school document transition';
END $$;
CREATE TRIGGER ugt_school_document_transition BEFORE UPDATE OR DELETE ON ugt_school_documents
 FOR EACH ROW EXECUTE FUNCTION ugt_school_doc_header_transition();
CREATE FUNCTION ugt_school_doc_credential_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'immutable school credential evidence'; END IF;
 IF NEW.token_digest IS DISTINCT FROM OLD.token_digest OR NEW.document_id IS DISTINCT FROM OLD.document_id OR
    NEW.event_id IS DISTINCT FROM OLD.event_id OR NEW.revision IS DISTINCT FROM OLD.revision OR
    NEW.snapshot_digest IS DISTINCT FROM OLD.snapshot_digest OR NEW.reserved_by IS DISTINCT FROM OLD.reserved_by OR
    NEW.reserved_at IS DISTINCT FROM OLD.reserved_at OR OLD.state<>'pending' OR NEW.state<>'void' OR NEW.revoked_at IS NULL THEN
  RAISE EXCEPTION 'immutable school credential evidence';
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION ugt_school_doc_credential_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.state<>'pending' OR NOT EXISTS (SELECT 1 FROM ugt_school_documents d WHERE d.document_id=NEW.document_id AND d.event_id=NEW.event_id AND d.current_revision=NEW.revision AND d.kind='award_certificate' AND d.state='approved') THEN
  RAISE EXCEPTION 'school credential requires approved award revision';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ugt_school_doc_credential_insert BEFORE INSERT ON ugt_school_doc_credentials
 FOR EACH ROW EXECUTE FUNCTION ugt_school_doc_credential_insert_guard();
CREATE TRIGGER ugt_school_doc_credential_immutable BEFORE UPDATE OR DELETE ON ugt_school_doc_credentials
 FOR EACH ROW EXECUTE FUNCTION ugt_school_doc_credential_transition();
REVOKE ALL ON ugt_school_doc_events,ugt_school_doc_members,ugt_school_documents,ugt_school_doc_versions,ugt_school_doc_audit,ugt_school_doc_credentials FROM PUBLIC;
REVOKE ALL ON SEQUENCE ugt_school_doc_audit_audit_id_seq FROM PUBLIC;
COMMIT;
