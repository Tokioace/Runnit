-- Isolated candidate after rival_contacts.sql, one READ COMMITTED transaction,
-- ON_ERROR_STOP. Requires the existing session, result and erasure guards.
-- No race write, leaderboard input, service role grant or Realtime publication.
-- The owner must start and monitor cleanup before enabling the client.
SET LOCAL lock_timeout='5s';
LOCK TABLE runnit_private.rival_contacts IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR NOT has_any_column_privilege(current_user,'auth.sessions','UPDATE')
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR to_regprocedure('runnit_session_private.supports_sprint_60()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='duel_replay')
 THEN RAISE EXCEPTION 'Reviewed session, race and contact contracts required'; END IF;
END
$guard$;

-- Both slots empty is an irreversible cancellation receipt, including a
-- revoke that arrived before the original upload. No names or raw sessions.
CREATE TABLE runnit_private.duel_replays (
 duel_id uuid PRIMARY KEY REFERENCES public.duels(id) ON DELETE CASCADE,
 lo uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 hi uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 run_lo jsonb, run_hi jsonb, tag_lo bytea, tag_hi bytea,
 CHECK(lo<hi),
 CHECK((run_lo IS NULL)=(tag_lo IS NULL)),
 CHECK((run_hi IS NULL)=(tag_hi IS NULL))
);
CREATE INDEX duel_replays_pair ON runnit_private.duel_replays(lo,hi);
CREATE INDEX duel_replays_due ON runnit_private.duel_replays(expires_at,duel_id);
-- No new storage before the first cleanup or if the external worker stops.
CREATE TABLE runnit_private.duel_replay_sweep (
 singleton boolean PRIMARY KEY CHECK(singleton), last_ok timestamptz NOT NULL
);
ALTER TABLE runnit_private.duel_replays ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.duel_replay_sweep ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.duel_replays,runnit_private.duel_replay_sweep
 FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
           AND tablename IN ('duel_replays','duel_replay_sweep'))
 THEN RAISE EXCEPTION 'Replay data must not be published'; END IF;
END
$privacy$;

-- A private contact stop applies even to opponents who were never friends.
-- Do not revive either trace if the stop is later lifted.
CREATE FUNCTION runnit_private.stop_duel_replays() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='pg_catalog'
AS $stop$
BEGIN
 UPDATE runnit_private.duel_replays SET run_lo=NULL,run_hi=NULL,tag_lo=NULL,tag_hi=NULL
 WHERE lo=NEW.lo AND hi=NEW.hi AND (run_lo IS NOT NULL OR run_hi IS NOT NULL);
 RETURN NULL;
END
$stop$;
REVOKE ALL ON FUNCTION runnit_private.stop_duel_replays() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER stop_duel_replays AFTER INSERT OR UPDATE ON runnit_private.rival_contacts
 FOR EACH ROW WHEN (NEW.stopped_lo OR NEW.stopped_hi) EXECUTE FUNCTION runnit_private.stop_duel_replays();

CREATE FUNCTION runnit_private.cleanup_duel_replays(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $cleanup$
DECLARE cutoff timestamptz:=clock_timestamp(); removed integer;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 500 THEN
  RAISE EXCEPTION 'Invalid batch size' USING ERRCODE='22023';
 END IF;
 WITH due AS (
   SELECT duel_id FROM runnit_private.duel_replays WHERE expires_at<=cutoff
   ORDER BY expires_at,duel_id LIMIT p_limit FOR UPDATE SKIP LOCKED
 )
 DELETE FROM runnit_private.duel_replays r USING due WHERE r.duel_id=due.duel_id;
 GET DIAGNOSTICS removed=ROW_COUNT;
 IF NOT EXISTS(SELECT FROM runnit_private.duel_replays WHERE expires_at<=cutoff) THEN
  INSERT INTO runnit_private.duel_replay_sweep VALUES(true,cutoff)
  ON CONFLICT(singleton) DO UPDATE SET last_ok=excluded.last_ok;
 ELSE
  -- The last success may still be inside the two-minute grace period.
  -- A known backlog (including skipped locks) must stop new uploads now.
  DELETE FROM runnit_private.duel_replay_sweep WHERE singleton AND last_ok<=cutoff;
 END IF;
 RETURN removed;
END
$cleanup$;
REVOKE ALL ON FUNCTION runnit_private.cleanup_duel_replays(integer) FROM PUBLIC,anon,authenticated,service_role;

-- Narrower than the local decoder: no extra keys (including location or
-- absolute timestamps) and no earlier finish. Keep pauses and reversals.
CREATE FUNCTION runnit_private.valid_duel_replay(body jsonb,target integer,expected_ms integer)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $validate$
DECLARE point jsonb; pos numeric; stamp numeric; previous_ms integer:=0; i integer:=0; n integer;
 -- Frozen zero-based Creator indices: model, face, skin, hair, tint, build,
 -- top, legs, shoes, accessory, accent, fabric. No identity or media fields.
 sizes constant integer[]:=ARRAY[2,9,6,10,6,3,9,8,7,8,6,6];
 outfit jsonb:=body->'look';
BEGIN
 IF body IS NULL OR target IS NULL OR target NOT IN (50,60,100)
 OR expected_ms IS NULL OR expected_ms NOT BETWEEN 1 AND 300000
 OR jsonb_typeof(body)<>'object' OR octet_length(body::text)>196608 THEN RETURN false; END IF;
 IF body-ARRAY['timeMs','points','look']<>'{}'::jsonb
 OR body->'timeMs' IS DISTINCT FROM to_jsonb(expected_ms)
 OR jsonb_typeof(body->'points') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF body ? 'look' THEN
  IF jsonb_typeof(outfit) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(outfit)<>cardinality(sizes) THEN RETURN false; END IF;
  FOR slot IN 1..cardinality(sizes) LOOP
   IF jsonb_typeof(outfit->(slot-1)) IS DISTINCT FROM 'number'
   OR (outfit->>(slot-1)) !~ '^[0-9]$' THEN RETURN false; END IF;
   IF (outfit->>(slot-1))::integer>=sizes[slot] THEN RETURN false; END IF;
  END LOOP;
 END IF;
 n:=jsonb_array_length(body->'points');
 IF n NOT BETWEEN 3 AND 3002 THEN RETURN false; END IF;
 FOR point IN SELECT value FROM jsonb_array_elements(body->'points') LOOP
  IF jsonb_typeof(point)<>'object' THEN RETURN false; END IF;
  IF point-ARRAY['ms','m']<>'{}'::jsonb
  OR jsonb_typeof(point->'ms') IS DISTINCT FROM 'number'
  OR jsonb_typeof(point->'m') IS DISTINCT FROM 'number' THEN RETURN false; END IF;
  i:=i+1;
  stamp:=(point->>'ms')::numeric;
  pos:=(point->>'m')::numeric;
  IF stamp<>trunc(stamp) OR stamp NOT BETWEEN 0 AND expected_ms OR pos NOT BETWEEN 0 AND target
  OR (i=1 AND (stamp<>0 OR pos<>0))
  OR (i>1 AND stamp-previous_ms NOT BETWEEN 1 AND 3000)
  OR (i<n AND pos::double precision>=target)
  OR (i=n AND (stamp<>expected_ms OR pos<>target)) THEN RETURN false; END IF;
  previous_ms:=stamp::integer;
 END LOOP;
 RETURN true;
EXCEPTION WHEN numeric_value_out_of_range THEN RETURN false;
END
$validate$;
REVOKE ALL ON FUNCTION runnit_private.valid_duel_replay(jsonb,integer,integer)
 FROM PUBLIC,anon,authenticated,service_role;

-- "Gemeinsames Replay" is affirmative, per participant and per duel.
-- Only share_look accepts a look, explicitly sent with that runner's trace.
-- Legacy share/take keep the exact two-field SprintGhost wire format.
-- Both take variants require mutual replay consent. The optional look
-- shares the trace's immutable slot, revocation, expiry and deletion.
CREATE FUNCTION public.duel_replay(p_user_id uuid,p_duel_id uuid,p_action text,p_run jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $rpc$
DECLARE
 actor uuid:=auth.uid(); peer_id uuid; lower_id uuid; upper_id uuid; is_lower boolean;
 sid uuid; own_tag bytea; old_tag bytea; other_tag bytea;
 own_end timestamptz; other_end timestamptz; checked_at timestamptz;
 started timestamptz; target integer; profiles integer; result_row record;
 own_ms integer; other_ms integer; latest timestamptz; deadline timestamptz;
 remaining_ms numeric;
 pair runnit_private.duel_replays; present boolean; own_run jsonb; other_run jsonb;
 denied constant jsonb:='{"state":"closed","mine":null,"peer":null}';
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor
 OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_duel_id IS NULL OR p_action IS NULL
 OR p_action NOT IN ('share','status','take','revoke','look_support','share_look','take_look')
 OR (p_action IN ('share','share_look'))<>(p_run IS NOT NULL) THEN RETURN denied; END IF;
 IF p_run IS NOT NULL AND (p_action='share_look')<>(p_run ? 'look') THEN RETURN denied; END IF;

 -- Discover only a recent completed match before locking either profile.
 SELECT CASE WHEN actor=d.host_user_id THEN d.challenger_user_id ELSE d.host_user_id END
 INTO peer_id FROM public.duels d WHERE d.id=p_duel_id AND d.status='completed'
 AND actor IN (d.host_user_id,d.challenger_user_id) AND d.target_distance_m IN (50,60,100)
 AND EXISTS(SELECT FROM public.duel_results r WHERE r.duel_id=d.id
            AND r.created_at>clock_timestamp()-interval '10 minutes');
 IF peer_id IS NULL OR peer_id=actor THEN RETURN denied; END IF;
 lower_id:=least(actor,peer_id); upper_id:=greatest(actor,peer_id); is_lower:=actor=lower_id;
 -- Same order as rival_contacts, covering an initially absent contact row.
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
 PERFORM u.id FROM public.users u WHERE u.id IN (lower_id,upper_id) ORDER BY u.id FOR KEY SHARE;
 GET DIAGNOSTICS profiles=ROW_COUNT;
 IF profiles<>2 OR EXISTS(SELECT FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id
                          AND (c.stopped_lo OR c.stopped_hi)) THEN RETURN denied; END IF;
 SELECT d.start_at,d.target_distance_m INTO started,target FROM public.duels d
 WHERE d.id=p_duel_id AND d.status='completed' AND d.target_distance_m IN (50,60,100)
 AND ((d.host_user_id=actor AND d.challenger_user_id=peer_id)
 OR (d.host_user_id=peer_id AND d.challenger_user_id=actor)) FOR SHARE;
 IF NOT FOUND OR started IS NULL OR NOT isfinite(started)
 OR (target=60 AND p_action<>'revoke' AND NOT runnit_session_private.supports_sprint_60())
 THEN RETURN denied; END IF;
 -- The confirming fix can overshoot. Match the last point to the target,
 -- never to observed distance_m, and the time to the exact stored result.
 FOR result_row IN SELECT r.user_id,r.time_ms,r.created_at FROM public.duel_results r
                    WHERE r.duel_id=p_duel_id ORDER BY r.user_id FOR SHARE LOOP
  IF result_row.time_ms IS NULL OR result_row.time_ms NOT BETWEEN ceil(target*1000.0/15) AND 300000
  OR result_row.created_at IS NULL OR NOT isfinite(result_row.created_at)
  OR result_row.created_at<started
  OR result_row.time_ms>extract(epoch FROM (result_row.created_at-started))*1000+2000
  THEN RETURN denied; END IF;
  IF result_row.user_id=actor AND own_ms IS NULL THEN own_ms:=result_row.time_ms;
  ELSIF result_row.user_id=peer_id AND other_ms IS NULL THEN other_ms:=result_row.time_ms;
  ELSE RETURN denied; END IF;
  latest:=greatest(latest,result_row.created_at);
 END LOOP;
 IF own_ms IS NULL OR other_ms IS NULL THEN RETURN denied; END IF;
 deadline:=latest+interval '10 minutes';
 IF p_run IS NOT NULL AND NOT runnit_private.valid_duel_replay(p_run,target,own_ms)
 THEN RETURN denied; END IF;
 SELECT * INTO pair FROM runnit_private.duel_replays r WHERE r.duel_id=p_duel_id FOR UPDATE;
 present:=FOUND;
 IF present THEN
  IF pair.lo<>lower_id OR pair.hi<>upper_id OR pair.expires_at<>deadline
  OR (pair.run_lo IS NULL AND pair.run_hi IS NULL) THEN RETURN denied; END IF;
  own_run:=CASE WHEN is_lower THEN pair.run_lo ELSE pair.run_hi END;
  other_run:=CASE WHEN is_lower THEN pair.run_hi ELSE pair.run_lo END;
  old_tag:=CASE WHEN is_lower THEN pair.tag_lo ELSE pair.tag_hi END;
  other_tag:=CASE WHEN is_lower THEN pair.tag_hi ELSE pair.tag_lo END;
 END IF;

 -- Revalidate both consenting sessions under lock. A different active
 -- session of this account may still revoke but cannot read this replay.
 sid:=(auth.jwt()->>'session_id')::uuid;
 own_tag:=sha256(convert_to(sid::text,'UTF8'));
 SELECT s.not_after INTO own_end FROM auth.sessions s WHERE s.id=sid AND s.user_id=actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF other_tag IS NOT NULL AND p_action<>'revoke' THEN
  SELECT s.not_after INTO other_end FROM auth.sessions s WHERE s.user_id=peer_id
   AND sha256(convert_to(s.id::text,'UTF8'))=other_tag FOR SHARE;
  IF NOT FOUND THEN other_end:='-infinity'; END IF;
 END IF;
 checked_at:=clock_timestamp();
 IF own_end<=checked_at THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF latest>checked_at OR deadline<=checked_at THEN RETURN denied; END IF;
 IF p_action='revoke' OR other_end<=checked_at THEN
  INSERT INTO runnit_private.duel_replays(duel_id,lo,hi,expires_at)
  VALUES(p_duel_id,lower_id,upper_id,deadline) ON CONFLICT(duel_id)
  DO UPDATE SET run_lo=NULL,run_hi=NULL,tag_lo=NULL,tag_hi=NULL;
  RETURN denied;
 END IF;
 IF old_tag<>own_tag THEN RETURN denied; END IF;
 -- 'available' offers consent in the app. Do not invite a transmission
 -- that cannot be stored, including when a peer has already consented.
 -- Keep existing consent visible and revocable even during an outage.
 IF own_run IS NULL AND NOT EXISTS(SELECT FROM runnit_private.duel_replay_sweep
    WHERE last_ok BETWEEN checked_at-interval '2 minutes' AND checked_at)
 THEN RETURN denied; END IF;
 -- A previous server rejects this probe as closed. Never disclose whether
 -- either participant shared a look or alter an active consent on a probe.
 IF p_action='look_support' THEN RETURN '{"state":"available","mine":null,"peer":null}'; END IF;
 IF p_action IN ('share','share_look') THEN
  IF own_run IS NOT NULL THEN
   IF own_run<>p_run THEN RETURN denied; END IF;
  ELSE
   IF NOT present THEN
    INSERT INTO runnit_private.duel_replays(duel_id,lo,hi,expires_at,run_lo,run_hi,tag_lo,tag_hi)
    VALUES(p_duel_id,lower_id,upper_id,deadline,CASE WHEN is_lower THEN p_run END,
      CASE WHEN NOT is_lower THEN p_run END,CASE WHEN is_lower THEN own_tag END,CASE WHEN NOT is_lower THEN own_tag END);
   ELSIF is_lower THEN
    UPDATE runnit_private.duel_replays SET run_lo=p_run,tag_lo=own_tag WHERE duel_id=p_duel_id;
   ELSE
    UPDATE runnit_private.duel_replays SET run_hi=p_run,tag_hi=own_tag WHERE duel_id=p_duel_id;
   END IF;
   own_run:=p_run;
  END IF;
 END IF;
 IF own_run IS NULL THEN RETURN '{"state":"available","mine":null,"peer":null}'; END IF;
 IF other_run IS NULL THEN RETURN '{"state":"waiting","mine":null,"peer":null}'; END IF;
 IF p_action NOT IN ('take','take_look') THEN RETURN '{"state":"ready","mine":null,"peer":null}'; END IF;
 IF NOT runnit_private.valid_duel_replay(own_run,target,own_ms)
 OR NOT runnit_private.valid_duel_replay(other_run,target,other_ms)
 THEN RETURN denied; END IF;
 IF p_action='take' THEN
  own_run:=own_run-'look';
  other_run:=other_run-'look';
 END IF;
 -- Sample after validation. PostgreSQL LEAST ignores unbounded (NULL)
 -- session ends. A retry cannot extend the original result deadline.
 remaining_ms:=floor(extract(epoch FROM (least(deadline,own_end,other_end)-clock_timestamp()))*1000);
 IF remaining_ms IS NULL OR remaining_ms NOT BETWEEN 1 AND 600000 THEN RETURN denied; END IF;
 RETURN jsonb_build_object('state','ready','mine',own_run,'peer',other_run,'remainingMs',remaining_ms::integer);
END
$rpc$;
REVOKE ALL ON FUNCTION public.duel_replay(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.duel_replay(uuid,uuid,text,jsonb) TO authenticated;
