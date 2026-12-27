-- Candidate after rival_duel_plans.sql. Explicit single READ COMMITTED
-- transaction, ON_ERROR_STOP. Rehearse only on a disposable database.
-- No public offer or start location. Pairing creates a lobby, not a Ready
-- acknowledgement, countdown, race time or result.
SET LOCAL lock_timeout='5s';
LOCK TABLE public.duels,runnit_private.rival_duel_plans IN ACCESS EXCLUSIVE MODE;
DO $baseline$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR NOT has_any_column_privilege(current_user,'auth.sessions','UPDATE')
 OR NOT has_any_column_privilege(current_user,'public.users','UPDATE')
 OR to_regprocedure('public.rival_duel_plans(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_duel_start')
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.duels'::regclass AND attname='location'
    AND NOT attnotnull AND NOT attisdropped)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.duels'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.duels'::regclass AND tgtype=23
   AND tgname='runnit_duel_lifecycle_guard' AND tgenabled IN ('O','A') AND tgqual IS NULL
   AND tgfoid='public.runnit_duel_lifecycle_guard()'::regprocedure)
 OR (SELECT count(*) FROM pg_policy WHERE polrelid='public.duels'::regclass
      AND polpermissive AND polcmd IN ('r','*'))<>1
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.duels'::regclass
   AND polname='Read open or participating duels' AND polpermissive AND polcmd='r'
   AND polroles=ARRAY['authenticated'::regrole::oid]
   AND regexp_replace(pg_get_expr(polqual,polrelid),'[[:space:]()]','','g')
    ='status=''open''::textORhost_user_id=SELECTauth.uidASuidORchallenger_user_id=SELECTauth.uidASuid')
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.duels'::regclass
   AND polname='runnit_active_distance' AND NOT polpermissive AND polcmd='a'
   AND polroles=ARRAY['authenticated'::regrole::oid]
   AND regexp_replace(pg_get_expr(polwithcheck,polrelid),'[[:space:]]','','g')
    ='((target_distance_m=ANY(ARRAY[50,60,100]))AND((target_distance_m<>60)ORrunnit_session_private.supports_sprint_60())ANDrunnit_session_private.can_enter_duel())')
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.duels'::regclass
   AND polname='runnit_live_session' AND NOT polpermissive AND polcmd='*'
   AND polroles=ARRAY['authenticated'::regrole::oid]
   AND regexp_replace(pg_get_expr(polqual,polrelid),'[[:space:]]','','g')
    ='(SELECTrunnit_session_private.has_live_session()AShas_live_session)')
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.duels'::regclass
   AND polname='runnit_compatible_read' AND NOT polpermissive AND polcmd='r'
   AND polroles=ARRAY['authenticated'::regrole::oid]
   AND regexp_replace(pg_get_expr(polqual,polrelid),'[[:space:]]','','g')
    ='((target_distance_mISDISTINCTFROM60)OR(status<>ALL(ARRAY[''open''::text,''matched''::text]))OR(SELECTrunnit_session_private.supports_sprint_60()ASsupports_sprint_60))')
 OR EXISTS(SELECT FROM (VALUES
    ('public.runnit_duel_lifecycle_guard()',false,'53b20bc450ea8c75587663bc5de93ead436275d65de490cdc53fe11ed0a0fd60'),
    ('runnit_session_private.has_live_session()',true,'f75b026a80ff0514d09994bcc7bb94567ca69f63eb2ea9143fde81959e420842'),
    ('runnit_session_private.supports_sprint_60()',false,'cb811d290849605b35bb2190260e732f0ae93e48509a91dd52a581103478efac'),
    ('public.join_duel(uuid)',true,'724c9f529e914194774bb5951cdbd82b8d59c71ed529157e80c6b8aadb73a647'),
    ('public.ready_for_duel(uuid)',true,'5a19bac27fdc68c8e697fd2459bbb8837943ee38c45bdf75186f3df68a2b2a06'),
    ('runnit_session_private.can_enter_duel()',true,'f857046685001914a85dc7d49c9fb64aa234f74151c23f3e85f029ae259f7a4d'),
    ('runnit_private.lock_race_actor()',false,'18b4b88b4eae840403f363c735a65a909b099afe216877fba1f740a9bbe5bc98'),
    ('public.route_training_slot(uuid,text,uuid,integer)',true,'19f3238e3ebb1305d79a1c5cb19f6cb3950d1a51ed2bd270deedc34c5f4386c5')
   ) expected(signature,definer,digest) WHERE NOT EXISTS(SELECT FROM pg_proc p
     WHERE p.oid=to_regprocedure(expected.signature) AND p.proowner='postgres'::regrole
     AND (expected.signature NOT IN ('runnit_session_private.can_enter_duel()','runnit_private.lock_race_actor()')
          OR p.provolatile='v')
     AND p.prosecdef=expected.definer AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=expected.digest))
 THEN RAISE EXCEPTION 'Reviewed duel privacy, lifecycle and race lock contracts required'; END IF;
END
$baseline$;

-- At most two device-bound attempts per plan. No bearer token, raw Auth
-- session identifier, coordinates or public subscription. A null deadline
-- fences a withdrawn generation even if leave arrives before arrive.
CREATE TABLE runnit_private.rival_duel_arrivals (
 lo uuid NOT NULL, hi uuid NOT NULL, contact_version uuid NOT NULL, plan_id uuid NOT NULL,
 revision uuid NOT NULL, runner uuid NOT NULL CHECK(runner IN (lo,hi)),
 generation integer NOT NULL CHECK(generation>0),
 session_tag bytea NOT NULL CHECK(octet_length(session_tag)=32),
 attempt_tag bytea NOT NULL CHECK(octet_length(attempt_tag)=32),
 expires_at timestamptz,
 supports_60 boolean NOT NULL,
 PRIMARY KEY(lo,hi,contact_version,plan_id,runner),
 FOREIGN KEY(lo,hi,contact_version,plan_id) REFERENCES runnit_private.rival_duel_plans(lo,hi,contact_version,id)
   ON DELETE CASCADE
);
-- One single-use admission and subsequent recovery receipt. Its lifetime
-- is bounded by contact erasure and the parent plan's nonce cleanup.
CREATE TABLE runnit_private.rival_duel_matches (
 lo uuid NOT NULL, hi uuid NOT NULL, contact_version uuid NOT NULL, plan_id uuid NOT NULL,
 revision uuid NOT NULL, duel_id uuid NOT NULL UNIQUE, consumed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(lo,hi,contact_version,plan_id),
 FOREIGN KEY(lo,hi,contact_version,plan_id) REFERENCES runnit_private.rival_duel_plans(lo,hi,contact_version,id)
   ON DELETE CASCADE
);
ALTER TABLE runnit_private.rival_duel_arrivals ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_duel_matches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_duel_arrivals,runnit_private.rival_duel_matches
 FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
    AND tablename IN ('rival_duel_arrivals','rival_duel_matches','rival_duel_plans','rival_contacts'))
 THEN RAISE EXCEPTION 'Private appointments must not be published'; END IF;
END
$privacy$;

CREATE FUNCTION runnit_private.retire_duel_arrivals()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='pg_catalog'
AS $retire$
BEGIN
 DELETE FROM runnit_private.rival_duel_arrivals
 WHERE lo=OLD.lo AND hi=OLD.hi AND contact_version=OLD.contact_version AND plan_id=OLD.id;
 RETURN NULL;
END
$retire$;
REVOKE ALL ON FUNCTION runnit_private.retire_duel_arrivals() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER rival_duel_retired AFTER UPDATE ON runnit_private.rival_duel_plans
 FOR EACH ROW WHEN (OLD.state='accepted' AND (NEW.state<>'accepted' OR NEW.revision<>OLD.revision))
 EXECUTE FUNCTION runnit_private.retire_duel_arrivals();

-- Extend only the INSERT branch of the pinned 20261116_004 guard. An app
-- role cannot enter the privileged branch, even with a guessed plan ID.
-- The two original Ready calls still control the ten-second countdown.
CREATE OR REPLACE FUNCTION public.runnit_duel_lifecycle_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = 'pg_catalog', 'public'
AS $fn$
BEGIN
  IF TG_OP='INSERT' AND NEW.status='matched' AND current_user='postgres' THEN
    IF NEW.location IS NOT NULL OR NEW.start_at IS NOT NULL OR NEW.host_ready IS NOT FALSE
       OR NEW.challenger_ready IS NOT FALSE OR NEW.max_distance_km IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'Invalid private admission' USING ERRCODE='23514';
    END IF;
    UPDATE runnit_private.rival_duel_matches m SET consumed=true
    FROM runnit_private.rival_duel_plans p
    WHERE m.duel_id=NEW.id AND NOT m.consumed
      AND (p.lo,p.hi,p.contact_version,p.id,p.revision)=(m.lo,m.hi,m.contact_version,m.plan_id,m.revision)
      AND p.state='accepted' AND p.host_id=NEW.host_user_id AND auth.uid() IN (p.lo,p.hi)
      AND NEW.challenger_user_id=CASE WHEN p.host_id=p.lo THEN p.hi ELSE p.lo END
      AND p.distance=NEW.target_distance_m AND p.distance IN (50,60,100)
      AND abs(p.slot-extract(epoch FROM clock_timestamp())*1000)<3600000
      AND (SELECT count(*) FROM runnit_private.rival_duel_arrivals a
        WHERE (a.lo,a.hi,a.contact_version,a.plan_id,a.revision)=(p.lo,p.hi,p.contact_version,p.id,p.revision)
          AND a.expires_at>clock_timestamp() AND (p.distance<>60 OR a.supports_60))=2;
    IF NOT FOUND THEN RAISE EXCEPTION 'Private admission missing' USING ERRCODE='23514'; END IF;
    NEW.created_at:=clock_timestamp();
    NEW.matched_at:=NEW.created_at;
    NEW.expires_at:=NEW.created_at+interval '60 minutes';
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.host_user_id IS NULL OR NEW.status IS DISTINCT FROM 'open'
       OR NEW.challenger_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'New challenges must be open and owned by one host'
        USING ERRCODE = '23514';
    END IF;
    -- Browser-supplied timestamps cannot lengthen or backdate a lobby.
    NEW.created_at := statement_timestamp();
    NEW.expires_at := NEW.created_at + interval '60 minutes';
    NEW.matched_at := NULL;
    RETURN NEW;
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'Challenge expiry is server-controlled'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'open' AND NEW.status = 'matched' THEN
      IF OLD.expires_at <= statement_timestamp()
         OR NEW.challenger_user_id IS NULL
         OR NEW.challenger_user_id IS NOT DISTINCT FROM NEW.host_user_id THEN
        RAISE EXCEPTION 'Challenge expired or opponent invalid'
          USING ERRCODE = '23514';
      END IF;
      NEW.matched_at := statement_timestamp();
    ELSIF OLD.status = 'open' AND NEW.status = 'expired' THEN
      IF OLD.expires_at > statement_timestamp() THEN
        RAISE EXCEPTION 'Challenge has not expired yet'
          USING ERRCODE = '23514';
      END IF;
    ELSIF OLD.status = 'open' AND NEW.status = 'cancelled' THEN
      -- The existing guard_duel_cancellation trigger protects ownership.
      NULL;
    ELSIF OLD.status = 'matched' AND NEW.status = 'completed' THEN
      IF OLD.challenger_user_id IS NULL OR OLD.start_at IS NULL
         OR NOT EXISTS (
           SELECT 1 FROM public.duel_results r
           WHERE r.duel_id = OLD.id AND r.user_id = OLD.host_user_id
         )
         OR NOT EXISTS (
           SELECT 1 FROM public.duel_results r
           WHERE r.duel_id = OLD.id AND r.user_id = OLD.challenger_user_id
         ) THEN
        RAISE EXCEPTION 'Both participants must finish before completing'
          USING ERRCODE = '23514';
      END IF;
    ELSIF OLD.status = 'matched' AND NEW.status = 'abandoned' THEN
      -- A participant can explicitly abandon the matched duel at any time.
      -- The periodic expiry job still has its original 30m/4h timeouts.
      -- No other columns may be altered in either path.
      IF (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status') THEN
        RAISE EXCEPTION 'Only duel status may change during abandonment'
          USING ERRCODE = '42501';
      END IF;
      IF NOT (
        (auth.uid() IS NOT NULL
          AND (OLD.host_user_id = auth.uid() OR OLD.challenger_user_id = auth.uid()))
        OR (OLD.start_at IS NULL
            AND OLD.matched_at <= statement_timestamp() - interval '30 minutes')
        OR (OLD.start_at IS NOT NULL
            AND OLD.start_at <= statement_timestamp() - interval '4 hours')
      ) THEN
        RAISE EXCEPTION 'Only a participant can abort a live matched duel'
          USING ERRCODE = '42501';
      END IF;
    ELSE
      RAISE EXCEPTION 'Forbidden challenge lifecycle transition'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.matched_at IS DISTINCT FROM OLD.matched_at THEN
    RAISE EXCEPTION 'Match timestamp is server-controlled'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.runnit_duel_lifecycle_guard() FROM PUBLIC,anon,authenticated,service_role;

-- probe is read-only and reveals only the actor's waiting state. Neither
-- polling nor replay extends the deadline. A wait is an expiring intent,
-- not a race reservation. Recheck both competitors under both race locks
-- at the second explicit arrival, including legacy devices on either side.
CREATE FUNCTION public.rival_duel_start(p_user_id uuid,p_action text,p_peer_id uuid,p_version uuid,
 p_plan_id uuid,p_revision uuid,p_attempt_id uuid,p_generation integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $start$
DECLARE
 actor uuid:=auth.uid(); lower_id uuid:=least(actor,p_peer_id); upper_id uuid:=greatest(actor,p_peer_id);
 denied constant jsonb:='{"ok":false,"state":"denied","generation":null,"ttl_ms":0,"duel_id":null}';
 plan runnit_private.rival_duel_plans; mine runnit_private.rival_duel_arrivals;
 other runnit_private.rival_duel_arrivals; profiles integer;
 session_id uuid; own_tag bytea; attempt bytea; session_end timestamptz; other_end timestamptz;
 checked_at timestamptz; deadline timestamptz; occupied boolean; same_attempt boolean;
 next_gen bigint; ttl integer; compatible boolean; match_id uuid; match_distance integer;
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_peer_id IS NULL OR p_peer_id=actor OR p_version IS NULL OR p_plan_id IS NULL OR p_revision IS NULL
 OR p_action IS NULL OR p_action NOT IN ('probe','arrive','leave')
 OR (p_action='probe' AND (p_attempt_id IS NOT NULL OR p_generation IS NOT NULL))
 OR (p_action<>'probe' AND (p_attempt_id IS NULL OR p_generation IS NULL OR p_generation<1
    OR p_attempt_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'))
 THEN RETURN denied; END IF;
 IF NOT EXISTS(SELECT FROM runnit_private.rival_contacts c
    WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
      AND c.revision_lo=p_version AND c.revision_hi=p_version)
 THEN RETURN denied; END IF;

 -- Same UUID order as contacts and plans. Never wait on an unrelated
 -- runner's race lock merely because someone guessed a contact identifier.
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
 PERFORM u.id FROM public.users u WHERE u.id IN (lower_id,upper_id) ORDER BY u.id FOR KEY SHARE;
 GET DIAGNOSTICS profiles=ROW_COUNT;
 IF profiles<>2 THEN RETURN denied; END IF;
 PERFORM 1 FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id
  AND c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
  AND c.revision_lo=p_version AND c.revision_hi=p_version FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_peer_id)
 THEN RETURN denied; END IF;
 SELECT * INTO plan FROM runnit_private.rival_duel_plans p WHERE p.lo=lower_id AND p.hi=upper_id
   AND p.contact_version=p_version AND p.id=p_plan_id AND p.revision=p_revision FOR UPDATE;
 IF NOT FOUND THEN RETURN denied; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:duel:'||lower_id::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:duel:'||upper_id::text,0));

 session_id:=(auth.jwt()->>'session_id')::uuid;
 own_tag:=sha256(convert_to(session_id::text,'UTF8'));
 attempt:=sha256(convert_to(session_id::text||':'||p_attempt_id::text,'UTF8'));
 SELECT s.not_after INTO session_end FROM auth.sessions s WHERE s.id=session_id AND s.user_id=actor FOR SHARE;
 IF NOT FOUND OR session_end<=clock_timestamp() THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 compatible:=runnit_session_private.supports_sprint_60();

 -- A concurrent leave cannot cancel an already created match. Recover its
 -- ID only while the exact two-party match is still active. Ordinary map
 -- recovery, not this receipt, is authoritative for later race phases.
 IF plan.state<>'accepted' THEN
  SELECT d.id,d.target_distance_m INTO match_id,match_distance FROM runnit_private.rival_duel_matches m
    JOIN public.duels d ON d.id=m.duel_id
    WHERE m.lo=lower_id AND m.hi=upper_id AND m.contact_version=p_version AND m.plan_id=p_plan_id
     AND m.revision=p_revision AND m.consumed AND d.status='matched'
     AND d.host_user_id=plan.host_id AND d.challenger_user_id IN (lower_id,upper_id)
     AND d.host_user_id<>d.challenger_user_id AND d.location IS NULL;
  IF NOT FOUND OR (match_distance=60 AND NOT compatible) THEN RETURN denied; END IF;
  RETURN jsonb_build_object('ok',true,'state','matched','generation',NULL,'ttl_ms',0,'duel_id',match_id);
 END IF;
 checked_at:=clock_timestamp();
 IF plan.distance NOT IN (50,60,100) OR (plan.distance=60 AND NOT compatible)
 OR abs(plan.slot-extract(epoch FROM checked_at)*1000)>=3600000 THEN RETURN denied; END IF;
 SELECT * INTO mine FROM runnit_private.rival_duel_arrivals a WHERE a.lo=lower_id AND a.hi=upper_id
   AND a.contact_version=p_version AND a.plan_id=p_plan_id AND a.runner=actor;
 IF mine.runner IS NOT NULL AND mine.revision<>p_revision THEN RETURN denied; END IF;
 occupied:=coalesce(mine.expires_at>checked_at,false);
 same_attempt:=coalesce(mine.generation=p_generation AND mine.attempt_tag=attempt,false);
 next_gen:=coalesce(mine.generation,0)::bigint+1;

 IF p_action='leave' THEN
  IF same_attempt THEN
   UPDATE runnit_private.rival_duel_arrivals SET expires_at=NULL
    WHERE lo=lower_id AND hi=upper_id AND contact_version=p_version AND plan_id=p_plan_id AND runner=actor;
  ELSIF NOT occupied AND p_generation=next_gen THEN
   -- An early leave fences the next generation even when arrive is delayed.
   INSERT INTO runnit_private.rival_duel_arrivals
      (lo,hi,contact_version,plan_id,revision,runner,generation,session_tag,attempt_tag,expires_at,supports_60)
    VALUES(lower_id,upper_id,p_version,p_plan_id,p_revision,actor,p_generation,own_tag,attempt,NULL,compatible)
    ON CONFLICT(lo,hi,contact_version,plan_id,runner) DO UPDATE
      SET generation=excluded.generation,session_tag=excluded.session_tag,attempt_tag=excluded.attempt_tag,
          expires_at=NULL,supports_60=excluded.supports_60;
   next_gen:=next_gen+1;
  ELSE RETURN denied; END IF;
  IF next_gen>2147483647 THEN RETURN denied; END IF;
  RETURN jsonb_build_object('ok',true,'state','idle','generation',next_gen,'ttl_ms',0,'duel_id',NULL);
 END IF;
 IF EXISTS(SELECT FROM public.duels d WHERE d.status IN ('open','matched')
      AND (d.host_user_id=actor OR d.challenger_user_id=actor))
 OR EXISTS(SELECT FROM runnit_private.route_training_slots s WHERE s.user_id=actor AND s.expires_at>checked_at)
 THEN RETURN denied; END IF;
 IF occupied THEN
  IF mine.session_tag<>own_tag OR (p_action='arrive' AND NOT same_attempt) THEN RETURN denied; END IF;
  deadline:=least(mine.expires_at,session_end);
  ttl:=floor(extract(epoch FROM deadline-clock_timestamp())*1000)::integer;
  IF ttl NOT BETWEEN 1 AND 90000 THEN RETURN denied; END IF;
  RETURN jsonb_build_object('ok',true,'state','waiting','generation',mine.generation,'ttl_ms',ttl,'duel_id',NULL);
 END IF;
 IF next_gen>2147483647 THEN RETURN denied; END IF;
 IF p_action='probe' THEN
  RETURN jsonb_build_object('ok',true,'state','idle','generation',next_gen,'ttl_ms',0,'duel_id',NULL);
 END IF;
 IF p_generation<>next_gen THEN RETURN denied; END IF;

 SELECT * INTO other FROM runnit_private.rival_duel_arrivals a WHERE a.lo=lower_id AND a.hi=upper_id
    AND a.contact_version=p_version AND a.plan_id=p_plan_id AND a.runner=p_peer_id AND a.expires_at>checked_at;
 IF FOUND THEN
  -- A revoked, incompatible, or occupied waiting runner cannot be paired.
  -- Check Auth by owner and hashed session ID, then hold the verified rows
  -- through commit so logout cannot race a successful second admission.
  SELECT s.not_after INTO other_end FROM auth.sessions s WHERE s.user_id=p_peer_id
   AND sha256(convert_to(s.id::text,'UTF8'))=other.session_tag FOR SHARE;
  checked_at:=clock_timestamp();
  IF NOT FOUND OR other_end<=checked_at OR other.expires_at<=checked_at OR other.revision<>p_revision
   OR (plan.distance=60 AND NOT other.supports_60)
   OR EXISTS(SELECT FROM public.duels d WHERE d.status IN ('open','matched')
       AND (d.host_user_id=p_peer_id OR d.challenger_user_id=p_peer_id))
   OR EXISTS(SELECT FROM runnit_private.route_training_slots s WHERE s.user_id=p_peer_id AND s.expires_at>checked_at)
  THEN RETURN denied; END IF;
 END IF;
 IF session_end<=checked_at THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 deadline:=least(checked_at+interval '90 seconds',session_end,to_timestamp(plan.slot/1000.0)+interval '1 hour');
 IF deadline<=checked_at+interval '1 millisecond' THEN RETURN denied; END IF;
 INSERT INTO runnit_private.rival_duel_arrivals
    (lo,hi,contact_version,plan_id,revision,runner,generation,session_tag,attempt_tag,expires_at,supports_60)
  VALUES(lower_id,upper_id,p_version,p_plan_id,p_revision,actor,p_generation,own_tag,attempt,deadline,compatible)
  ON CONFLICT(lo,hi,contact_version,plan_id,runner) DO UPDATE
    SET generation=excluded.generation,session_tag=excluded.session_tag,attempt_tag=excluded.attempt_tag,
        expires_at=excluded.expires_at,supports_60=excluded.supports_60;
 IF other.runner IS NULL THEN
  ttl:=floor(extract(epoch FROM deadline-clock_timestamp())*1000)::integer;
  IF ttl NOT BETWEEN 1 AND 90000 THEN RAISE EXCEPTION 'Arrival expired' USING ERRCODE='23514'; END IF;
  RETURN jsonb_build_object('ok',true,'state','waiting','generation',p_generation,'ttl_ms',ttl,'duel_id',NULL);
 END IF;

 match_id:=gen_random_uuid();
 INSERT INTO runnit_private.rival_duel_matches(lo,hi,contact_version,plan_id,revision,duel_id)
  VALUES(lower_id,upper_id,p_version,p_plan_id,p_revision,match_id);
 INSERT INTO public.duels(id,host_user_id,challenger_user_id,target_distance_m,max_distance_km,status,
    location,host_ready,challenger_ready,start_at)
  VALUES(match_id,plan.host_id,CASE WHEN plan.host_id=lower_id THEN upper_id ELSE lower_id END,
         plan.distance,1,'matched',NULL,false,false,NULL);
 IF NOT FOUND OR other_end<=clock_timestamp() OR session_end<=clock_timestamp()
 OR NOT EXISTS(SELECT FROM runnit_private.rival_duel_matches m WHERE m.duel_id=match_id AND m.consumed)
 THEN RAISE EXCEPTION 'Pairing could not be confirmed' USING ERRCODE='23514'; END IF;
 -- Terminal through the existing plan contract. Its retained nonce protects
 -- against a stale proposal. The separate receipt enables match recovery.
 UPDATE runnit_private.rival_duel_plans SET state='expired',slots=NULL,slot=NULL,distance=NULL,accepted_from=NULL
  WHERE lo=lower_id AND hi=upper_id AND contact_version=p_version AND id=p_plan_id AND revision=p_revision;
 IF NOT FOUND THEN RAISE EXCEPTION 'Plan not retired' USING ERRCODE='23514'; END IF;
 RETURN jsonb_build_object('ok',true,'state','matched','generation',NULL,'ttl_ms',0,'duel_id',match_id);
END
$start$;
REVOKE ALL ON FUNCTION public.rival_duel_start(uuid,text,uuid,uuid,uuid,uuid,uuid,integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_duel_start(uuid,text,uuid,uuid,uuid,uuid,uuid,integer) TO authenticated;
