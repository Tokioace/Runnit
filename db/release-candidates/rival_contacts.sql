-- Candidate only, after route_training_slots.sql. Install in one transaction
-- with fail-fast execution. A contact stop covers private contact requests
-- in both directions. It does NOT hide race history, modify matchmaking,
-- opt anyone into rankings, offer messaging or reserve a race slot.
-- LOCK cannot run outside an explicit transaction. Make all ACL changes
-- visible together with their functions, or roll back the entire candidate.
LOCK TABLE public.users IN ACCESS SHARE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('public.route_training_slot(uuid,text,uuid,integer)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_contacts')
 THEN RAISE EXCEPTION 'Reviewed session and race contracts required'; END IF;
END
$guard$;

-- One pair in canonical order, two independent stop preferences. Preserve a
-- new revision even on removal to prevent stale requests reviving contacts.
CREATE TABLE runnit_private.rival_contacts (
 lo uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 hi uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 revision_lo uuid,
 revision_hi uuid,
 stopped_lo boolean NOT NULL,
 stopped_hi boolean NOT NULL,
 accepted boolean NOT NULL,
 requester uuid,
 pending_until timestamptz,
 last_lo timestamptz,
 last_hi timestamptz,
 PRIMARY KEY (lo,hi),
 CHECK (revision_lo IS NOT NULL OR revision_hi IS NOT NULL),
 CHECK (lo<hi),
 CHECK (requester IS NULL OR requester IN (lo,hi)),
 CHECK ((requester IS NULL)=(pending_until IS NULL)),
 CHECK (NOT accepted OR requester IS NULL),
 CHECK (NOT (stopped_lo OR stopped_hi) OR (NOT accepted AND requester IS NULL))
);
CREATE INDEX rival_contacts_hi_idx ON runnit_private.rival_contacts(hi,lo);
ALTER TABLE runnit_private.rival_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_contacts FROM PUBLIC, anon, authenticated, service_role;

-- The caller may only see previous opponents, never a user directory. Like
-- runnerHistory, require the two distinct recorded participants and positive
-- times. No personal archive, route, Ghost diagnostic or leaderboard input.
-- A retired target cannot reveal an opponent or refresh the pair's recency.
CREATE FUNCTION runnit_private.rival_opponents(actor uuid)
RETURNS TABLE(peer uuid, latest timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $opponents$
 SELECT r.user_id,max(m.created_at)
 FROM public.duel_results m
 JOIN public.duels d ON d.id=m.duel_id
 JOIN public.duel_results r ON r.duel_id=d.id AND r.user_id<>m.user_id
 WHERE m.user_id=actor AND d.status='completed' AND d.target_distance_m IN (50,60,100)
 AND d.start_at IS NOT NULL AND d.start_at<=statement_timestamp()
 AND ((d.host_user_id=actor AND d.challenger_user_id=r.user_id)
   OR (d.challenger_user_id=actor AND d.host_user_id=r.user_id))
 AND m.time_ms>0 AND r.time_ms>0
 AND m.created_at<=statement_timestamp() AND r.created_at<=statement_timestamp()
 AND (SELECT count(*) FROM public.duel_results x WHERE x.duel_id=d.id)=2
 GROUP BY r.user_id
$opponents$;
REVOKE ALL ON FUNCTION runnit_private.rival_opponents(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- list(NULL,NULL) returns the caller's private state. Mutations echo the
-- exact opaque peer revision from that list. A stale/denied operation gets
-- the same empty negative reply. Re-read state on an ambiguous response.
CREATE FUNCTION public.rival_contacts(p_user_id uuid,p_action text,p_peer_id uuid,p_version uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $contacts$
DECLARE
 actor uuid:=auth.uid();
 lower_id uuid:=least(actor,p_peer_id);
 upper_id uuid:=greatest(actor,p_peer_id);
 pair runnit_private.rival_contacts;
 denied constant jsonb:='{"ok":false,"contacts":[]}';
 checked_at timestamptz; is_lower boolean:=actor=lower_id;
 shared_change boolean; next_revision uuid; owned_stop boolean; profiles integer; entries jsonb;
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor
 OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('list','request','accept','decline','remove','block','unblock')
 OR (p_action='list' AND (p_peer_id IS NOT NULL OR p_version IS NOT NULL))
 OR (p_action<>'list' AND (p_peer_id IS NULL OR p_peer_id=actor))
 THEN RETURN denied; END IF;

 -- Never take an arbitrary stranger's lock. Recheck the same evidence
 -- after waiting before changing a pair.
 IF p_action<>'list' AND NOT EXISTS(
  SELECT 1 FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_peer_id)
 THEN RETURN denied; END IF;
 -- Both devices take account locks in the same order. Serialize rate checks
 -- across different peers and handle the initially absent row without a race.
 -- Reads only need the actor's lock. Never acquire a duel or training lock.
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
 IF upper_id<>lower_id THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
 END IF;
 IF p_action<>'list' THEN
  IF NOT EXISTS(SELECT 1 FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_peer_id)
  THEN RETURN denied; END IF;
  PERFORM u.id FROM public.users u WHERE u.id IN (actor,p_peer_id) ORDER BY u.id FOR KEY SHARE;
  GET DIAGNOSTICS profiles=ROW_COUNT;
  IF profiles<>2 THEN RETURN denied; END IF;
  SELECT * INTO pair FROM runnit_private.rival_contacts WHERE lo=lower_id AND hi=upper_id;
 END IF;
 -- Revalidate ownership and expiration with a fresh snapshot after any wait.
 checked_at:=clock_timestamp();
 IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
   AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>checked_at))
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;

 IF p_action<>'list' THEN
  IF (CASE WHEN is_lower THEN pair.revision_lo ELSE pair.revision_hi END) IS DISTINCT FROM p_version THEN RETURN denied; END IF;
  IF pair.lo IS NULL THEN
   pair.lo:=lower_id; pair.hi:=upper_id; pair.accepted:=false;
   pair.stopped_lo:=false; pair.stopped_hi:=false;
  END IF;
  IF pair.pending_until<=checked_at THEN pair.requester:=NULL; pair.pending_until:=NULL; END IF;
  owned_stop:=CASE WHEN is_lower THEN pair.stopped_lo ELSE pair.stopped_hi END;

  -- Only change the other side's visible revision when its contact or
  -- pending request actually changes. An unrelated private stop is invisible.
  shared_change:=p_action NOT IN ('block','unblock') OR pair.accepted OR pair.requester IS NOT NULL;
  IF p_action IN ('block','unblock') THEN
   IF owned_stop=(p_action='block') THEN RETURN denied; END IF;
   IF is_lower THEN pair.stopped_lo:=(p_action='block');
   ELSE pair.stopped_hi:=(p_action='block'); END IF;
   pair.requester:=NULL; pair.pending_until:=NULL; pair.accepted:=false;
  ELSIF pair.stopped_lo OR pair.stopped_hi THEN RETURN denied;
  ELSIF p_action='request' THEN
   IF pair.accepted OR pair.requester IS NOT NULL
   OR (CASE WHEN is_lower THEN pair.last_lo ELSE pair.last_hi END)>checked_at-interval '1 minute'
   OR (SELECT count(*) FROM runnit_private.rival_contacts c
       WHERE (c.lo=actor AND c.last_lo>checked_at-interval '1 minute')
          OR (c.hi=actor AND c.last_hi>checked_at-interval '1 minute'))>=8
   THEN RETURN denied; END IF;
   pair.requester:=actor; pair.pending_until:=checked_at+interval '7 days';
   IF is_lower THEN pair.last_lo:=checked_at; ELSE pair.last_hi:=checked_at; END IF;
  ELSIF p_action IN ('accept','decline') THEN
   IF pair.requester IS DISTINCT FROM p_peer_id THEN RETURN denied; END IF;
   pair.accepted:=(p_action='accept'); pair.requester:=NULL; pair.pending_until:=NULL;
  ELSIF p_action='remove' THEN
   IF NOT pair.accepted AND pair.requester IS DISTINCT FROM actor THEN RETURN denied; END IF;
   pair.requester:=NULL; pair.pending_until:=NULL; pair.accepted:=false;
  END IF;

  next_revision:=gen_random_uuid();
  IF shared_change OR is_lower THEN pair.revision_lo:=next_revision; END IF;
  IF shared_change OR NOT is_lower THEN pair.revision_hi:=next_revision; END IF;
  INSERT INTO runnit_private.rival_contacts
   (lo,hi,revision_lo,revision_hi,stopped_lo,stopped_hi,accepted,requester,pending_until,last_lo,last_hi)
  VALUES(pair.lo,pair.hi,pair.revision_lo,pair.revision_hi,pair.stopped_lo,pair.stopped_hi,pair.accepted,
         pair.requester,pair.pending_until,pair.last_lo,pair.last_hi)
  ON CONFLICT(lo,hi) DO UPDATE SET revision_lo=excluded.revision_lo,revision_hi=excluded.revision_hi,
   stopped_lo=excluded.stopped_lo,stopped_hi=excluded.stopped_hi,accepted=excluded.accepted,
   requester=excluded.requester,pending_until=excluded.pending_until,
   last_lo=excluded.last_lo,last_hi=excluded.last_hi;
 END IF;

 -- An inbound stop is never labelled. "available" means prior opponent
 -- only. Do not send request metadata, race details or the peer's settings.
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'id',o.peer,
   'name',CASE WHEN char_length(btrim(u.username)) BETWEEN 1 AND 24
           AND u.username !~ '[[:cntrl:]@]' THEN btrim(u.username) ELSE 'Runner' END,
   'state',CASE
     WHEN (c.lo=actor AND c.stopped_lo) OR (c.hi=actor AND c.stopped_hi) THEN 'blocked'
     WHEN c.accepted THEN 'accepted'
     WHEN c.pending_until>checked_at AND c.requester=actor THEN 'outgoing'
     WHEN c.pending_until>checked_at AND c.requester=o.peer THEN 'incoming'
     ELSE 'available' END,
   'version',CASE WHEN c.lo=actor THEN c.revision_lo ELSE c.revision_hi END
 ) ORDER BY o.latest DESC,o.peer),'[]'::jsonb) INTO entries
 FROM runnit_private.rival_opponents(actor) o
 JOIN public.users u ON u.id=o.peer
 LEFT JOIN runnit_private.rival_contacts c ON c.lo=least(actor,o.peer) AND c.hi=greatest(actor,o.peer);
 RETURN jsonb_build_object('ok',true,'contacts',entries);
END
$contacts$;
REVOKE ALL ON FUNCTION public.rival_contacts(uuid,text,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rival_contacts(uuid,text,uuid,uuid) TO authenticated;
