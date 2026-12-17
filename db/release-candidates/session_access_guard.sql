-- RELEASE CANDIDATE ONLY. Install after result, ranking and account-erasure candidates.
-- JWT signatures are validated by Supabase. Check session existence and ownership
-- against Auth; never use editable user metadata for authorization.
CREATE SCHEMA IF NOT EXISTS runnit_session_private;
REVOKE ALL ON SCHEMA runnit_session_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA runnit_session_private TO authenticated;

CREATE OR REPLACE FUNCTION runnit_session_private.has_live_session()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='pg_catalog'
AS $session$
DECLARE
  actor uuid := auth.uid();
  session_claim text := auth.jwt()->>'session_id';
BEGIN
  IF actor IS NULL OR session_claim IS NULL OR
     session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id=session_claim::uuid
    AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>statement_timestamp()));
END
$session$;
REVOKE ALL ON FUNCTION runnit_session_private.has_live_session() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION runnit_session_private.has_live_session() TO authenticated;

-- Restrictive policies are ANDed with existing ownership/access policies.
-- They do not grant access to any additional rows or columns.
CREATE POLICY runnit_live_session ON public.users AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
CREATE POLICY runnit_live_session ON public.duels AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
CREATE POLICY runnit_live_session ON public.duel_results AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
CREATE POLICY runnit_live_session ON public.ghost_runs AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
CREATE POLICY runnit_live_session ON public.ghost_run_sessions AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
CREATE POLICY runnit_live_session ON public.runner_stats_preferences AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
CREATE POLICY runnit_live_session ON public.account_deletion_requests AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
CREATE POLICY runnit_live_session ON public.archived_personal_duel_times AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));

-- Explicit client ACL allowlists; RLS below/above still determines row access.
-- Registration is handled by the existing privileged auth trigger. The only
-- current profile writes are nickname and leaderboard consent updates.
REVOKE ALL ON TABLE public.users FROM PUBLIC, anon, authenticated;
GRANT SELECT (id,username,leaderboard_opt_in), UPDATE (username,leaderboard_opt_in)
  ON TABLE public.users TO authenticated;

-- Legacy ghost_runs feeds the map's unverified scoreboard and is read-only
-- for clients. Current Ghost/Solo saves only private ghost_run_sessions.
-- Preserve private diagnostic read/insert/delete and Stats goal upsert.
REVOKE ALL ON TABLE public.ghost_runs, public.ghost_run_sessions,
  public.runner_stats_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ghost_runs TO authenticated;
GRANT SELECT, DELETE ON public.ghost_run_sessions TO authenticated;
-- Client chooses the diagnostic UUID for exact-save recovery, never the
-- server-owned storage timestamp or additional future columns.
GRANT INSERT (id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,
  gps_accepted,gps_rejected,motion_samples,motion_gaps,max_speed_mps,motion_permission,interrupted,source)
  ON public.ghost_run_sessions TO authenticated;
-- The optional acceleration candidate may be installed before or after
-- this guard. Preserve that existing optional write contract either way.
DO $ghost_optional_acl$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_attribute
    WHERE attrelid='public.ghost_run_sessions'::regclass
      AND attname='max_accel_mps2' AND attnum>0 AND NOT attisdropped) THEN
  GRANT INSERT (max_accel_mps2) ON public.ghost_run_sessions TO authenticated;
 END IF;
END
$ghost_optional_acl$;
-- Experiment only. Preserve 75 m rows verbatim. Keep the four-value
-- history domain separate from the three-value INSERT and RPC contracts.
-- Stop on an unexpected historical schema instead of assuming its ACLs.
ALTER TABLE public.ghost_run_sessions
  DROP CONSTRAINT ghost_run_sessions_target_distance_m_check,
  ADD CONSTRAINT ghost_run_sessions_target_distance_m_check
  CHECK (target_distance_m IN (50,60,75,100));
CREATE POLICY runnit_active_distance ON public.ghost_run_sessions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (target_distance_m IN (50,60,100));
-- Build 951 cannot construct a 60 m GPS sprint. This PostgREST hint is
-- caller-controlled and ONLY negotiates compatibility. It cannot grant access,
-- replace the live-session predicate or relax any existing ownership rules.
CREATE OR REPLACE FUNCTION runnit_session_private.supports_sprint_60()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $compat$
 SELECT coalesce((nullif(current_setting('request.headers',true),'')::jsonb ->> 'x-client-info')
                  = 'runnit/sprint-60-v1',false)
$compat$;
REVOKE ALL ON FUNCTION runnit_session_private.supports_sprint_60() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION runnit_session_private.supports_sprint_60() TO authenticated;

-- A host-only unique index cannot serialize two joins on different rows,
-- or the same account joining and hosting on separate devices. Both entry
-- paths take the same transaction lock before checking BOTH roles. The
-- definer must see existing matches even if the requesting build cannot.
-- No caller-supplied identity and no access to another player's slot.
CREATE OR REPLACE FUNCTION runnit_session_private.can_enter_duel()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $slot$
DECLARE actor uuid := auth.uid();
BEGIN
 IF actor IS NULL OR NOT runnit_session_private.has_live_session() THEN RETURN false; END IF;
 -- The SELECT after a wait must take a fresh snapshot. A repeatable-read
 -- snapshot can predate the winning transaction, so never admit it here.
 IF current_setting('transaction_isolation') <> 'read committed' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:duel:' || actor::text,0));
 -- VOLATILE takes a new snapshot here. Recheck both revocation and wall
 -- time after contention, even when the previous slot owner rolled back.
 IF NOT EXISTS (
   SELECT 1 FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
   AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>clock_timestamp())
 ) THEN
   RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
 END IF;
 RETURN NOT EXISTS (
   SELECT 1 FROM public.duels
   WHERE status IN ('open','matched') AND (host_user_id=actor OR challenger_user_id=actor)
 );
END
$slot$;
REVOKE ALL ON FUNCTION runnit_session_private.can_enter_duel() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION runnit_session_private.can_enter_duel() TO authenticated;

CREATE POLICY runnit_active_distance ON public.duels
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (target_distance_m IN (50,60,100)
    AND (target_distance_m <> 60 OR runnit_session_private.supports_sprint_60())
    AND runnit_session_private.can_enter_duel());

-- Older devices sharing the same account can recover a match without
-- calling Join/Ready. Their history validator rejects an entire page if it
-- contains even one 60 m training session. Never rewrite historical data.
-- Headerless Realtime reads also fail closed for active 60 m events. The
-- supported client has an independent, authenticated REST recovery poll.
CREATE POLICY runnit_compatible_read ON public.duels
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (target_distance_m IS DISTINCT FROM 60 OR status NOT IN ('open','matched')
    OR (SELECT runnit_session_private.supports_sprint_60()));
CREATE POLICY runnit_compatible_read ON public.ghost_run_sessions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (target_distance_m IS DISTINCT FROM 60
    OR (SELECT runnit_session_private.supports_sprint_60()));

-- Match the existing private History validator. Do not scan, alter or
-- discard historical rows as part of this staged write-only restriction.
ALTER TABLE public.ghost_run_sessions
  ADD CONSTRAINT runnit_ghost_state_elapsed_check
  CHECK ((run_state='finished' AND elapsed_ms IS NOT NULL)
      OR (run_state='stopped' AND elapsed_ms IS NULL)) NOT VALID;
GRANT SELECT, INSERT, UPDATE ON public.runner_stats_preferences TO authenticated;

-- Existing lifecycle triggers are internal, not application RPCs.
-- Trigger registration already exists; client EXECUTE is not needed to fire
-- an installed trigger during a permitted row write.
REVOKE ALL ON FUNCTION public.guard_duel_cancellation(),
  public.runnit_duel_lifecycle_guard() FROM PUBLIC, anon, authenticated;

-- Existing privileged RPCs also need a guard because their owner bypasses RLS.
CREATE OR REPLACE FUNCTION public.abort_duel(p_duel_id uuid)
 RETURNS public.duels
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_duel public.duels;
  v_actor uuid := auth.uid();
BEGIN
  IF NOT runnit_session_private.has_live_session() THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_duel FROM public.duels WHERE id = p_duel_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_actor IS DISTINCT FROM v_duel.host_user_id
     AND v_actor IS DISTINCT FROM v_duel.challenger_user_id THEN
    RAISE EXCEPTION 'Not a participant' USING ERRCODE = '42501';
  END IF;
  -- Idempotence if both devices try to abort simultaneously or retry.
  IF v_duel.status = 'abandoned' THEN
    RETURN v_duel;
  END IF;
  IF v_duel.status IS DISTINCT FROM 'matched' THEN
    RAISE EXCEPTION 'Only matched duels can be aborted'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public.duels SET status = 'abandoned'
  WHERE id = p_duel_id AND status = 'matched'
  RETURNING * INTO v_duel;
  IF NOT FOUND OR v_duel.status <> 'abandoned' THEN
    RAISE EXCEPTION 'Duel abort was not confirmed'
      USING ERRCODE = '23514';
  END IF;
  RETURN v_duel;
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_duel_results(p_duel_id uuid)
 RETURNS TABLE(user_id uuid, username text, time_ms integer, steps_count integer, step_length_m_avg double precision, max_speed_mps double precision, max_accel_mps2 double precision, distance_m double precision, metrics_json jsonb, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT r.user_id,
         COALESCE(u.username, 'runner')::text AS username,
         r.time_ms,
         r.steps_count,
         r.step_length_m_avg,
         r.max_speed_mps,
         r.max_accel_mps2,
         r.distance_m,
         CASE WHEN r.user_id = auth.uid() THEN r.metrics_json ELSE NULL::jsonb END,
         r.created_at
  FROM public.duel_results AS r
  LEFT JOIN public.users AS u ON u.id = r.user_id
  WHERE r.duel_id = p_duel_id
    AND runnit_session_private.has_live_session()
    AND EXISTS (
      SELECT 1
      FROM public.duels AS d
      WHERE d.id = p_duel_id
        AND (d.host_user_id = auth.uid() OR d.challenger_user_id = auth.uid())
    )
  ORDER BY r.created_at ASC;
$function$;
CREATE OR REPLACE FUNCTION public.get_top_ghost_runs(city_name text, limit_count integer DEFAULT 100)
 RETURNS TABLE(id uuid, user_id uuid, username text, time_ms integer, user_lat double precision, user_lng double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT gr.id,
         NULL::uuid AS user_id,
         COALESCE(u.username, 'runner')::text AS username,
         gr.time_ms,
         NULL::double precision AS user_lat,
         NULL::double precision AS user_lng
  FROM public.ghost_runs AS gr
  LEFT JOIN public.users AS u ON u.id = gr.user_id
  WHERE runnit_session_private.has_live_session()
    AND gr.city = city_name
  ORDER BY gr.time_ms ASC NULLS LAST
  LIMIT GREATEST(1, LEAST(COALESCE(limit_count, 100), 100));
$function$;
CREATE OR REPLACE FUNCTION public.join_duel(duel_id uuid)
 RETURNS public.duels
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_duel public.duels;
  v_session_end timestamptz;
BEGIN
  IF NOT runnit_session_private.has_live_session() THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_duel
  FROM public.duels
  WHERE id = join_duel.duel_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel not found';
  END IF;
  IF v_duel.status <> 'open' OR v_duel.expires_at <= clock_timestamp()
     OR v_duel.target_distance_m IS NULL OR v_duel.target_distance_m NOT IN (50,60,100) THEN
    RAISE EXCEPTION 'Challenge expired or unavailable'
      USING ERRCODE = '23514';
  END IF;
  IF v_duel.target_distance_m = 60 AND NOT runnit_session_private.supports_sprint_60() THEN
    RAISE EXCEPTION 'Update RUNNIT for 60 m' USING ERRCODE = '23514';
  END IF;
  IF v_duel.host_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Host cannot join own duel'
      USING ERRCODE = '42501';
  END IF;

  IF NOT runnit_session_private.can_enter_duel() THEN
    RAISE EXCEPTION 'Existing active duel' USING ERRCODE = '23514';
  END IF;
  -- Join lock guard. Never wait on an erasure or a session change while
  -- holding the duel and actor locks. Pin the FK before the session.
  PERFORM 1 FROM public.users u WHERE u.id = auth.uid() FOR KEY SHARE NOWAIT;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
  END IF;
  SELECT s.not_after INTO v_session_end FROM auth.sessions s
    WHERE s.id = (auth.jwt()->>'session_id')::uuid AND s.user_id = auth.uid()
    FOR SHARE NOWAIT;
  IF NOT FOUND OR v_session_end <= clock_timestamp() THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
  END IF;
  -- End Join lock guard.
  UPDATE public.duels
  SET challenger_user_id = auth.uid(), status = 'matched'
  WHERE id = duel_id AND status = 'open'
    AND expires_at > clock_timestamp()
    AND challenger_user_id IS NULL
  RETURNING * INTO v_duel;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel was already joined or expired'
      USING ERRCODE = '23514';
  END IF;
  RETURN v_duel;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ready_for_duel(p_duel_id uuid)
 RETURNS public.duels
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_duel public.duels;
  v_actor uuid := auth.uid();
  v_is_host boolean;
  v_session_end timestamptz;
  v_decision_at timestamptz;
begin
  if not runnit_session_private.has_live_session() then
    raise exception 'Login required' using errcode = '42501';
  end if;
  select * into v_duel
    from public.duels
    where id = p_duel_id
    for update;
  if not found then
    raise exception 'Duel not found' using errcode = 'P0002';
  end if;
  -- Ready lock guard. The initial STABLE check predates any wait on
  -- the duel. Recheck the same login, even for a retry of an existing
  -- countdown. Do not wait on a concurrent session change or erasure.
  select s.not_after into v_session_end from auth.sessions s
    where s.id = (auth.jwt()->>'session_id')::uuid and s.user_id = v_actor
    for share nowait;
  if not found then
    raise exception 'Login required' using errcode = '42501';
  end if;
  v_decision_at := clock_timestamp();
  if v_session_end <= v_decision_at then
    raise exception 'Login required' using errcode = '42501';
  end if;
  -- End Ready lock guard.
  if v_duel.status is distinct from 'matched' or v_duel.challenger_user_id is null then
    raise exception 'Duel not matched' using errcode = '23514';
  end if;
  if v_actor is distinct from v_duel.host_user_id
     and v_actor is distinct from v_duel.challenger_user_id then
    raise exception 'Not a participant' using errcode = '42501';
  end if;
  if v_duel.target_distance_m = 60 and not runnit_session_private.supports_sprint_60() then
    raise exception 'Update RUNNIT for 60 m' using errcode = '23514';
  end if;
  -- Ready and the chosen start time are immutable once scheduled.
  if v_duel.start_at is not null then return v_duel; end if;
  if v_duel.target_distance_m is null or v_duel.target_distance_m not in (50,60,100) then
    raise exception 'Distance archived' using errcode = '23514';
  end if;
  v_is_host := v_actor = v_duel.host_user_id;

  update public.duels
     set host_ready = case when v_is_host then true else host_ready end,
         challenger_ready = case when not v_is_host then true else challenger_ready end,
         start_at = case
           when (v_is_host or host_ready) and (not v_is_host or challenger_ready)
             then v_decision_at + interval '10 seconds'
           else start_at
         end
   where id = p_duel_id and status = 'matched'
   returning * into v_duel;

  if not found then
    raise exception 'Duel unavailable' using errcode = '23514';
  end if;
  return v_duel;
end;
$function$;
-- Add session validation to the existing public entry point only.
-- Never replace or duplicate the canonical finish validation/storage body.
CREATE OR REPLACE FUNCTION public.submit_duel_result(
  p_duel_id uuid,
  p_time_ms integer,
  p_steps_count integer DEFAULT NULL,
  p_step_length_m_avg double precision DEFAULT NULL,
  p_max_speed_mps double precision DEFAULT NULL,
  p_max_accel_mps2 double precision DEFAULT NULL,
  p_distance_m double precision DEFAULT NULL,
  p_metrics_json jsonb DEFAULT NULL
) RETURNS public.duel_results
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $finish$
DECLARE
  v_duel public.duels;
  v_actor uuid := auth.uid();
  v_session_end timestamptz;
BEGIN
  IF NOT runnit_session_private.has_live_session() THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
  -- Take the core's duel lock before checking current session and wall time.
  -- The core reuses it for the original receipt or the single result write.
  SELECT * INTO v_duel FROM public.duels WHERE id = p_duel_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel not found' USING ERRCODE='P0002';
  END IF;
  IF v_actor IS DISTINCT FROM v_duel.host_user_id
     AND v_actor IS DISTINCT FROM v_duel.challenger_user_id THEN
    RAISE EXCEPTION 'Not a duel participant' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.users u WHERE u.id = v_actor FOR KEY SHARE NOWAIT;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
  SELECT s.not_after INTO v_session_end FROM auth.sessions s
    WHERE s.id = (auth.jwt()->>'session_id')::uuid AND s.user_id = v_actor
    FOR SHARE NOWAIT;
  IF NOT FOUND OR v_session_end <= clock_timestamp() THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;

  IF NOT EXISTS(SELECT FROM public.duel_results WHERE duel_id=p_duel_id AND user_id=v_actor) THEN
    IF v_duel.target_distance_m = 60 AND NOT runnit_session_private.supports_sprint_60() THEN
      RAISE EXCEPTION 'Update RUNNIT for 60 m' USING ERRCODE='23514';
    END IF;
    IF v_duel.start_at <= clock_timestamp() - interval '4 hours' THEN
      RAISE EXCEPTION 'Duel finish recovery window expired' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN runnit_private.submit_duel_result_core(p_duel_id,p_time_ms,p_steps_count,
    p_step_length_m_avg,p_max_speed_mps,p_max_accel_mps2,p_distance_m,p_metrics_json);
END;
$finish$;

REVOKE ALL ON FUNCTION public.abort_duel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abort_duel(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_duel_results(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_duel_results(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_top_ghost_runs(text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_top_ghost_runs(text,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.join_duel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_duel(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.ready_for_duel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ready_for_duel(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb) TO authenticated;
