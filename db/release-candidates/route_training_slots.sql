-- Candidate only, after the reviewed sprint-slot upgrade. Install as ONE
-- explicit transaction with fail-fast execution. No result or GPS storage.
-- Build 951 still creates/join duels via the same policy and RPC. Legacy
-- Solo/Ghost never claims a slot, so those clients cannot be serialized.
SET LOCAL lock_timeout='5s';
LOCK TABLE public.duels IN ACCESS EXCLUSIVE MODE;
DO $baseline$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='route_training_slot')
 OR NOT EXISTS(SELECT 1 FROM pg_proc p
   WHERE oid='runnit_session_private.can_enter_duel()'::regprocedure
   AND prosecdef AND provolatile='v' AND proowner=current_user::regrole
   AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')='668d63899aefc2d3e4196aaf0897b72c31382a88f91e7fd9f4c314e4d6c5220f'
   AND has_function_privilege('authenticated',oid,'EXECUTE')
   AND NOT has_function_privilege('anon',oid,'EXECUTE'))
 OR NOT EXISTS(SELECT 1 FROM pg_policy
   WHERE polrelid='public.duels'::regclass AND polname='runnit_active_distance'
   AND polcmd='a' AND NOT polpermissive
   AND polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
   AND pg_get_expr(polwithcheck,polrelid) LIKE '%runnit_session_private.can_enter_duel()%')
 OR position('runnit_session_private.can_enter_duel()' IN pg_get_functiondef('public.join_duel(uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Reviewed sprint slot contract required'; END IF;
END
$baseline$;

-- The generation is retained after release to reject delayed retries. The
-- binding is a one-way digest of session and random attempt, never a token.
-- Revocation cannot create overlap before the last acknowledged TTL ends.
CREATE TABLE runnit_private.route_training_slots (
 user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
 generation integer NOT NULL CHECK (generation>0),
 binding bytea CHECK (octet_length(binding)=32),
 expires_at timestamptz,
 CHECK ((binding IS NULL)=(expires_at IS NULL))
);
ALTER TABLE runnit_private.route_training_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.route_training_slots FROM PUBLIC, anon, authenticated, service_role;

-- One lock for both entry paths. After waiting, a VOLATILE read under READ
-- COMMITTED sees the winning transaction and rechecks session revocation.
CREATE FUNCTION runnit_private.lock_race_actor()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $lock$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:duel:' || actor::text,0));
 IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
   AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>clock_timestamp()))
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 RETURN true;
END
$lock$;
REVOKE ALL ON FUNCTION runnit_private.lock_race_actor() FROM PUBLIC, anon, authenticated, service_role;

-- Replace only the policy helper, preserving its OID, existing grants, the
-- 951 compatibility filters, Join/Ready signatures and pending finish paths.
CREATE OR REPLACE FUNCTION runnit_session_private.can_enter_duel()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $slot$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF NOT runnit_private.lock_race_actor() THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT 1 FROM public.duels
   WHERE status IN ('open','matched') AND (host_user_id=actor OR challenger_user_id=actor))
 AND NOT EXISTS(SELECT 1 FROM runnit_private.route_training_slots
   WHERE user_id=actor AND expires_at>clock_timestamp());
END
$slot$;

-- probe(NULL,NULL) offers the next generation but acquires nothing. Each
-- client supplies a fresh UUIDv4 and this generation for all further calls.
-- A duplicate claim only returns remaining TTL, never renews automatically.
CREATE FUNCTION public.route_training_slot(p_user_id uuid, p_action text, p_attempt_id uuid, p_generation integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $training$
DECLARE
 actor uuid:=auth.uid();
 slot runnit_private.route_training_slots;
 denied constant jsonb:='{"ok":false,"generation":null,"ttl_ms":0}';
 occupied boolean; same_attempt boolean; next_generation bigint;
 tag bytea; deadline timestamptz; ttl integer; checked_at timestamptz;
BEGIN
 IF p_user_id IS NULL OR p_user_id IS DISTINCT FROM actor OR NOT runnit_private.lock_race_actor()
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('probe','claim','renew','release')
 OR (p_action='probe' AND (p_attempt_id IS NOT NULL OR p_generation IS NOT NULL))
 OR (p_action<>'probe' AND (p_attempt_id IS NULL OR p_generation IS NULL OR p_generation<1
      OR p_attempt_id::text !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'))
 THEN RAISE EXCEPTION 'Invalid training request' USING ERRCODE='22023'; END IF;

 IF p_action<>'release' AND EXISTS(SELECT 1 FROM public.duels
    WHERE status IN ('open','matched') AND (host_user_id=actor OR challenger_user_id=actor))
 THEN RETURN denied; END IF;
 SELECT * INTO slot FROM runnit_private.route_training_slots WHERE user_id=actor;
 checked_at:=clock_timestamp();
 occupied:=coalesce(slot.expires_at>checked_at,false);
 next_generation:=coalesce(slot.generation,0)::bigint+1;
 IF p_action='probe' THEN
   IF occupied OR next_generation>2147483647 THEN RETURN denied; END IF;
   RETURN jsonb_build_object('ok',true,'generation',next_generation,'ttl_ms',0);
 END IF;

 tag:=sha256(convert_to((auth.jwt()->>'session_id')::uuid::text||':'||p_attempt_id::text,'UTF8'));
 same_attempt:=coalesce(slot.generation=p_generation AND slot.binding=tag,false);
 IF p_action='release' THEN
   IF same_attempt THEN
     UPDATE runnit_private.route_training_slots SET binding=NULL,expires_at=NULL WHERE user_id=actor;
   ELSIF NOT occupied AND next_generation=p_generation THEN
     -- Cancellation can arrive before a delayed claim. Fence that generation
     -- only when no attempt is active. Never release a replacement owner.
     INSERT INTO runnit_private.route_training_slots(user_id,generation) VALUES(actor,p_generation)
       ON CONFLICT(user_id) DO UPDATE SET generation=excluded.generation,binding=NULL,expires_at=NULL;
   ELSE RETURN denied;
   END IF;
   RETURN jsonb_build_object('ok',true,'generation',p_generation,'ttl_ms',0);
 END IF;

 IF occupied AND same_attempt THEN
   deadline:=slot.expires_at;
   IF p_action='renew' THEN
     deadline:=checked_at+interval '60 seconds';
     UPDATE runnit_private.route_training_slots SET expires_at=deadline WHERE user_id=actor;
   END IF;
 ELSIF NOT occupied AND p_action='claim' AND next_generation=p_generation THEN
   deadline:=checked_at+interval '60 seconds';
   INSERT INTO runnit_private.route_training_slots(user_id,generation,binding,expires_at)
     VALUES(actor,p_generation,tag,deadline)
     ON CONFLICT(user_id) DO UPDATE SET generation=excluded.generation,
       binding=excluded.binding,expires_at=excluded.expires_at;
 ELSE RETURN denied;
 END IF;
 ttl:=floor(extract(epoch FROM deadline-clock_timestamp())*1000)::integer;
 IF ttl NOT BETWEEN 1 AND 60000 THEN RETURN denied; END IF;
 RETURN jsonb_build_object('ok',true,'generation',p_generation,'ttl_ms',ttl);
END
$training$;
REVOKE ALL ON FUNCTION public.route_training_slot(uuid,text,uuid,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.route_training_slot(uuid,text,uuid,integer) TO authenticated;
