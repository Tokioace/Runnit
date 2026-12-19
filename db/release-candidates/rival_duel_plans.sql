-- Candidate after rival_contacts.sql. Install in one explicit READ COMMITTED
-- transaction with ON_ERROR_STOP. Plans contain no location, reserve no race
-- slot and cannot create, join, start or publish a duel.
LOCK TABLE runnit_private.rival_contacts IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_private.rival_opponents(uuid)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_duel_plans')
 THEN RAISE EXCEPTION 'Reviewed private contact and session contracts required'; END IF;
END
$guard$;

-- One live plan per accepted pair. Retire the proposed times and distance
-- on closure. Keep used nonces within this relationship so a late proposal
-- cannot recreate a declined, cancelled, expired or superseded plan.
CREATE TABLE runnit_private.rival_duel_plans (
 lo uuid NOT NULL,
 hi uuid NOT NULL,
 contact_version uuid NOT NULL,
 id uuid NOT NULL,
 host_id uuid NOT NULL CHECK (host_id IN (lo,hi)),
 revision uuid NOT NULL,
 accepted_from uuid,
 state text NOT NULL CHECK (state IN ('proposed','accepted','cancelled','declined','expired')),
 distance integer CHECK (distance IN (50,60,100)),
 slots bigint[] CHECK (array_ndims(slots)=1 AND array_lower(slots,1)=1 AND cardinality(slots) BETWEEN 1 AND 4),
 slot bigint,
 created_at timestamptz NOT NULL,
 -- Keep a coarse deadline after closure, never the exact proposed times.
 receipt_until_ms bigint NOT NULL,
 cleanup_due_ms bigint GENERATED ALWAYS AS (
   CASE state WHEN 'proposed' THEN slots[cardinality(slots)]
              WHEN 'accepted' THEN slot+3600000
              ELSE receipt_until_ms END
 ) STORED NOT NULL,
 PRIMARY KEY (lo,hi,contact_version,id),
 FOREIGN KEY (lo,hi) REFERENCES runnit_private.rival_contacts(lo,hi) ON DELETE CASCADE,
 CHECK ((state IN ('proposed','accepted'))=(distance IS NOT NULL)),
 CHECK ((state IN ('proposed','accepted'))=(slots IS NOT NULL)),
 CHECK ((state='accepted')=(slot IS NOT NULL)),
 CHECK ((state='accepted')=(accepted_from IS NOT NULL)),
 CHECK (slot IS NULL OR slot=ANY(slots)),
 CHECK (slots IS NULL OR receipt_until_ms>=slots[cardinality(slots)]+90000000)
);
CREATE UNIQUE INDEX rival_duel_plans_active ON runnit_private.rival_duel_plans(lo,hi)
 WHERE state IN ('proposed','accepted');
CREATE INDEX rival_duel_plans_recent ON runnit_private.rival_duel_plans(host_id,created_at);
CREATE INDEX rival_duel_plans_due ON runnit_private.rival_duel_plans(cleanup_due_ms,lo,hi,id);
ALTER TABLE runnit_private.rival_duel_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_duel_plans FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
    AND tablename IN ('rival_contacts','rival_duel_plans'))
 THEN RAISE EXCEPTION 'Private appointments must not be published'; END IF;
END
$privacy$;

-- On removal, either stop, or a replaced contact revision, purge every
-- version including nonce receipts. A fresh contact must start empty.
CREATE FUNCTION runnit_private.purge_rival_duel_plans()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='pg_catalog'
AS $purge$
BEGIN
 DELETE FROM runnit_private.rival_duel_plans WHERE lo=OLD.lo AND hi=OLD.hi;
 RETURN NULL;
END
$purge$;
REVOKE ALL ON FUNCTION runnit_private.purge_rival_duel_plans() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER rival_duel_plans_contact_changed AFTER UPDATE ON runnit_private.rival_contacts
 FOR EACH ROW WHEN (OLD.accepted AND (
  NOT NEW.accepted OR NEW.stopped_lo OR NEW.stopped_hi
  OR NEW.revision_lo IS DISTINCT FROM OLD.revision_lo
  OR NEW.revision_hi IS DISTINCT FROM OLD.revision_hi))
 EXECUTE FUNCTION runnit_private.purge_rival_duel_plans();

-- Operator-only, unscheduled. Process at most one bounded batch. Skip
-- active transactions without acquiring contact locks in reverse order.
-- Each nonce survives through the last proposed UTC day plus 25 hours:
-- one hour for the agreed slot window and at least 24 hours for retries.
-- Once the receipt is deleted every original proposed time is in the past.
CREATE FUNCTION runnit_private.cleanup_rival_duel_plans(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $cleanup$
DECLARE cutoff_ms bigint; due record; processed integer:=0;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Invalid batch size' USING ERRCODE='22023';
 END IF;
 cutoff_ms:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint;
 FOR due IN SELECT lo,hi,contact_version,id,receipt_until_ms FROM runnit_private.rival_duel_plans
    WHERE cleanup_due_ms<=cutoff_ms ORDER BY cleanup_due_ms,lo,hi,id LIMIT p_limit FOR UPDATE SKIP LOCKED
 LOOP
  IF due.receipt_until_ms<=cutoff_ms THEN
   DELETE FROM runnit_private.rival_duel_plans p WHERE p.lo=due.lo AND p.hi=due.hi
    AND p.contact_version=due.contact_version AND p.id=due.id;
  ELSE
   UPDATE runnit_private.rival_duel_plans p SET state='expired',distance=NULL,slots=NULL,slot=NULL,accepted_from=NULL
    WHERE p.lo=due.lo AND p.hi=due.hi AND p.contact_version=due.contact_version AND p.id=due.id;
  END IF;
  processed:=processed+1;
 END LOOP;
 RETURN processed;
END
$cleanup$;
REVOKE ALL ON FUNCTION runnit_private.cleanup_rival_duel_plans(integer) FROM PUBLIC,anon,authenticated,service_role;

-- p_version binds every call to the shared contact revision. p_revision
-- fences actions on an individual proposal. Times are UTC epoch milliseconds.
CREATE FUNCTION public.rival_duel_plans(p_user_id uuid,p_action text,p_peer_id uuid,p_version uuid,
 p_plan_id uuid,p_revision uuid,p_distance integer,p_slots bigint[],p_slot bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $plans$
DECLARE
 actor uuid:=auth.uid();
 lower_id uuid:=least(actor,p_peer_id); upper_id uuid:=greatest(actor,p_peer_id);
 denied constant jsonb:='{"ok":false,"plan":null}';
 empty_result constant jsonb:='{"ok":true,"plan":null}';
 active runnit_private.rival_duel_plans;
 profiles integer; checked_at timestamptz; now_ms bigint;
 candidate bigint; previous_ms bigint:=0; closure text;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM p_user_id OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_peer_id IS NULL OR p_peer_id=actor OR p_version IS NULL
 OR p_action IS NULL OR p_action NOT IN ('list','propose','accept','decline','cancel')
 OR (p_action='list')<>(p_plan_id IS NULL)
 OR (p_action IN ('list','propose'))<>(p_revision IS NULL)
 OR (p_action='propose')<>(p_distance IS NOT NULL)
 OR (p_action='propose')<>(p_slots IS NOT NULL)
 OR (p_action='accept')<>(p_slot IS NOT NULL)
 THEN RETURN denied; END IF;
 IF p_action='propose' THEN
  IF p_plan_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  OR p_distance NOT IN (50,60,100) OR cardinality(p_slots) NOT BETWEEN 1 AND 4
  OR array_ndims(p_slots)<>1 OR array_lower(p_slots,1)<>1 THEN RETURN denied; END IF;
  FOREACH candidate IN ARRAY p_slots LOOP
   IF candidate IS NULL OR candidate<=previous_ms OR candidate>9007199254740991 THEN RETURN denied; END IF;
   previous_ms:=candidate;
  END LOOP;
 END IF;

 -- Do not take another account's lock without current mutual consent.
 -- Use the contact RPC's order, then recheck all evidence after waiting.
 IF NOT EXISTS(SELECT FROM runnit_private.rival_contacts c
   WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
     AND c.revision_lo=p_version AND c.revision_hi=p_version)
 THEN RETURN denied; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
 PERFORM u.id FROM public.users u WHERE u.id IN (actor,p_peer_id) ORDER BY u.id FOR KEY SHARE;
 GET DIAGNOSTICS profiles=ROW_COUNT;
 IF profiles<>2 THEN RETURN denied; END IF;
 PERFORM 1 FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id
   AND c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
   AND c.revision_lo=p_version AND c.revision_hi=p_version FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_peer_id)
 THEN RETURN denied; END IF;
 SELECT * INTO active FROM runnit_private.rival_duel_plans p
  WHERE p.lo=lower_id AND p.hi=upper_id AND p.state IN ('proposed','accepted') FOR UPDATE;
 checked_at:=clock_timestamp();
 IF NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
   AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>checked_at))
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 now_ms:=floor(extract(epoch FROM checked_at)*1000)::bigint;

 -- An unanswered proposal expires at its final option. A confirmed time
 -- remains visible until the end of V172's one-hour post-slot window.
 IF active.id IS NOT NULL THEN
  IF active.contact_version<>p_version THEN RETURN denied; END IF;
  IF active.cleanup_due_ms<=now_ms THEN
   UPDATE runnit_private.rival_duel_plans SET state='expired',distance=NULL,slots=NULL,slot=NULL,accepted_from=NULL
    WHERE lo=lower_id AND hi=upper_id AND contact_version=p_version AND id=active.id;
   active:=NULL;
  END IF;
 END IF;

 IF p_action='propose' THEN
  IF active.id IS NOT NULL THEN
   -- An exact retry reads the current state, never overrides acceptance.
   IF active.id<>p_plan_id OR active.host_id<>actor OR active.distance<>p_distance OR active.slots<>p_slots
   THEN RETURN denied; END IF;
  ELSE
   IF p_slots[1]<=now_ms OR p_slots[cardinality(p_slots)]>now_ms+31622400000
    OR EXISTS(SELECT FROM runnit_private.rival_duel_plans p
       WHERE p.lo=lower_id AND p.hi=upper_id AND p.contact_version=p_version AND p.id=p_plan_id)
    OR (SELECT count(*) FROM runnit_private.rival_duel_plans p
       WHERE p.host_id=actor AND p.created_at>checked_at-interval '1 minute')>=8
   THEN RETURN denied; END IF;
   INSERT INTO runnit_private.rival_duel_plans
    (lo,hi,contact_version,id,host_id,revision,state,distance,slots,created_at,receipt_until_ms)
   VALUES(lower_id,upper_id,p_version,p_plan_id,actor,gen_random_uuid(),'proposed',p_distance,p_slots,checked_at,
          (p_slots[cardinality(p_slots)]/86400000+1)*86400000+90000000)
   RETURNING * INTO active;
  END IF;
 ELSIF p_action='accept' THEN
  IF active.id IS DISTINCT FROM p_plan_id OR active.host_id<>p_peer_id THEN RETURN denied; END IF;
  IF active.state='accepted' THEN
   IF active.accepted_from<>p_revision OR active.slot<>p_slot THEN RETURN denied; END IF;
  ELSE
   IF active.revision<>p_revision OR p_slot<=now_ms OR NOT (p_slot=ANY(active.slots))
   THEN RETURN denied; END IF;
   UPDATE runnit_private.rival_duel_plans SET state='accepted',slot=p_slot,
     accepted_from=p_revision,revision=gen_random_uuid()
    WHERE lo=lower_id AND hi=upper_id AND contact_version=p_version AND id=p_plan_id
    RETURNING * INTO active;
  END IF;
 ELSIF p_action IN ('cancel','decline') THEN
  closure:=CASE WHEN p_action='cancel' THEN 'cancelled' ELSE 'declined' END;
  IF active.id IS NULL THEN
   IF EXISTS(SELECT FROM runnit_private.rival_duel_plans p
    WHERE p.lo=lower_id AND p.hi=upper_id AND p.contact_version=p_version AND p.id=p_plan_id
     AND p.state=closure AND p.receipt_until_ms>now_ms AND p.revision=p_revision AND (p.host_id=actor)=(p_action='cancel'))
   THEN RETURN empty_result; END IF;
   RETURN denied;
  END IF;
  IF active.id<>p_plan_id OR active.revision<>p_revision OR (active.host_id=actor)<>(p_action='cancel')
  THEN RETURN denied; END IF;
  UPDATE runnit_private.rival_duel_plans SET state=closure,distance=NULL,slots=NULL,slot=NULL,accepted_from=NULL
   WHERE lo=lower_id AND hi=upper_id AND contact_version=p_version AND id=p_plan_id;
  RETURN empty_result;
 END IF;

 IF active.id IS NULL THEN RETURN empty_result; END IF;
 RETURN jsonb_build_object('ok',true,'plan',jsonb_build_object(
  'id',active.id,'revision',active.revision,'host_id',active.host_id,
  'distance',active.distance,'slots',active.slots,'slot',active.slot));
END
$plans$;
REVOKE ALL ON FUNCTION public.rival_duel_plans(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_duel_plans(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)
 TO authenticated;
