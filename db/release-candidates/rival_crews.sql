-- Candidate after rival_contacts.sql. One explicit READ COMMITTED transaction
-- with ON_ERROR_STOP. Private groups only, no directory, chat or race entry.
SET LOCAL lock_timeout='5s';
LOCK TABLE runnit_private.rival_contacts IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR NOT has_any_column_privilege(current_user,'auth.sessions','UPDATE')
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_private.rival_opponents(uuid)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_crews')
 THEN RAISE EXCEPTION 'Reviewed private contact and session contracts required'; END IF;
END
$guard$;

-- Require an already trimmed, single-line title. Allow emoji and joiners.
CREATE FUNCTION runnit_private.crew_title_valid(label text)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='pg_catalog'
AS $title$
 SELECT octet_length(label)<=192 AND char_length(label) BETWEEN 1 AND 48
 AND label=btrim(label,U&'\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\202F\205F\3000')
 AND label COLLATE "C" !~ U&'[\0001-\001F\007F-\009F\061C\200B\200E-\200F\2028-\202E\2066-\2069\FEFF]'
$title$;
REVOKE ALL ON FUNCTION runnit_private.crew_title_valid(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE runnit_private.rival_crews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 revision uuid NOT NULL DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (runnit_private.crew_title_valid(title))
);
CREATE INDEX rival_crews_owner ON runnit_private.rival_crews(owner_id,id);
CREATE TABLE runnit_private.rival_crew_guests (
 crew_id uuid NOT NULL REFERENCES runnit_private.rival_crews(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 joined boolean NOT NULL DEFAULT false,
 PRIMARY KEY(crew_id,user_id)
);
CREATE INDEX rival_crew_guests_user ON runnit_private.rival_crew_guests(user_id,crew_id);
-- A short, directional invitation cooldown outlives a renamed/recreated
-- group. No crew ID, title, reason, record of earlier events or public API.
CREATE TABLE runnit_private.rival_crew_cooldowns (
 owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 guest_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 until_at timestamptz NOT NULL,
 PRIMARY KEY(owner_id,guest_id),
 CHECK(owner_id<>guest_id)
);
CREATE INDEX rival_crew_cooldowns_guest ON runnit_private.rival_crew_cooldowns(guest_id);
CREATE INDEX rival_crew_cooldowns_due ON runnit_private.rival_crew_cooldowns(until_at);
ALTER TABLE runnit_private.rival_crews ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_crew_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_crew_cooldowns ENABLE ROW LEVEL SECURITY;
CREATE VIEW runnit_private.rival_crew_roster WITH (security_invoker=true) AS
 SELECT id AS crew_id,owner_id AS user_id,'owner'::text AS state FROM runnit_private.rival_crews
 UNION ALL
 SELECT crew_id,user_id,CASE WHEN joined THEN 'member' ELSE 'invited' END
 FROM runnit_private.rival_crew_guests;
REVOKE ALL ON runnit_private.rival_crews,runnit_private.rival_crew_guests,
 runnit_private.rival_crew_cooldowns,runnit_private.rival_crew_roster
 FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
    AND tablename IN ('rival_contacts','rival_crews','rival_crew_guests','rival_crew_cooldowns'))
 THEN RAISE EXCEPTION 'Crew data must not be published'; END IF;
END
$privacy$;

-- Expiration needs no scheduler. A bounded batch runs after successful
-- writes and can also be called by the owner when the service is idle.
CREATE FUNCTION runnit_private.cleanup_crew_cooldowns()
RETURNS void LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $clean$
 WITH due AS (
  SELECT owner_id,guest_id FROM runnit_private.rival_crew_cooldowns
  WHERE until_at<=statement_timestamp() ORDER BY until_at LIMIT 32 FOR UPDATE SKIP LOCKED
 )
 DELETE FROM runnit_private.rival_crew_cooldowns d USING due
 WHERE d.owner_id=due.owner_id AND d.guest_id=due.guest_id
$clean$;
REVOKE ALL ON FUNCTION runnit_private.cleanup_crew_cooldowns() FROM PUBLIC,anon,authenticated,service_role;

-- A revision represents the whole roster including pending invitations.
-- Cascade deletion of a guest also invalidates every previous snapshot.
-- Both internal triggers run as owner so erasure needs no crew table grant.
CREATE FUNCTION runnit_private.rotate_crew_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='pg_catalog'
AS $rotate$
BEGIN
 UPDATE runnit_private.rival_crews SET revision=gen_random_uuid()
 WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.crew_id ELSE NEW.crew_id END;
 RETURN NULL;
END
$rotate$;
REVOKE ALL ON FUNCTION runnit_private.rotate_crew_revision() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER rotate_crew_revision AFTER INSERT OR UPDATE OR DELETE ON runnit_private.rival_crew_guests
 FOR EACH ROW EXECUTE FUNCTION runnit_private.rotate_crew_revision();

-- A pending invitation cannot evict a joined member. When both guests
-- have the same status, neither is privileged: both lose access. The
-- owner stays. Account erasure uses the existing FK cascades instead.
CREATE FUNCTION runnit_private.retire_crew_pair()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='pg_catalog'
AS $retire$
DECLARE affected record;
BEGIN
 IF NOT OLD.accepted THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.accepted AND NOT NEW.stopped_lo AND NOT NEW.stopped_hi
    AND NEW.revision_lo IS NOT DISTINCT FROM OLD.revision_lo
    AND NEW.revision_hi IS NOT DISTINCT FROM OLD.revision_hi THEN RETURN NULL; END IF;
 ELSIF (SELECT count(*) FROM public.users WHERE id IN (OLD.lo,OLD.hi))<>2 THEN RETURN NULL;
 END IF;
 FOR affected IN SELECT l.crew_id,(l.state='invited' OR h.state='invited') AS has_invite
  FROM runnit_private.rival_crew_roster l
  JOIN runnit_private.rival_crew_roster h ON h.crew_id=l.crew_id
  WHERE l.user_id=OLD.lo AND h.user_id=OLD.hi ORDER BY l.crew_id
 LOOP
  DELETE FROM runnit_private.rival_crew_guests
   WHERE crew_id=affected.crew_id AND user_id IN (OLD.lo,OLD.hi)
     AND (NOT affected.has_invite OR NOT joined);
 END LOOP;
 RETURN NULL;
END
$retire$;
REVOKE ALL ON FUNCTION runnit_private.retire_crew_pair() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER rival_crews_contact_changed AFTER UPDATE OR DELETE ON runnit_private.rival_contacts
 FOR EACH ROW EXECUTE FUNCTION runnit_private.retire_crew_pair();

-- Check each unordered pair, including pending invitees. Reuse the
-- contact RPC's completed-duel evidence once per lower endpoint. Never
-- divulge which necessary connection is absent, stopped or unconfirmed.
CREATE FUNCTION runnit_private.crew_compatible(people uuid[])
RETURNS boolean LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path='pg_catalog'
AS $compatible$
 SELECT cardinality(people) BETWEEN 1 AND 12 AND NOT EXISTS(
  SELECT FROM unnest(people) x(person) WHERE EXISTS(
    SELECT y.peer FROM unnest(people) y(peer) WHERE y.peer>x.person
    EXCEPT
    SELECT o.peer FROM runnit_private.rival_opponents(x.person) o
    JOIN runnit_private.rival_contacts c ON c.lo=x.person AND c.hi=o.peer
    WHERE c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi AND c.revision_lo=c.revision_hi
  )
 )
$compatible$;
REVOKE ALL ON FUNCTION runnit_private.crew_compatible(uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.rival_crews(p_user_id uuid,p_action text,p_crew_id uuid,p_revision uuid,
 p_title text,p_peer_id uuid,p_version uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $crews$
DECLARE
 actor uuid:=auth.uid(); login_id uuid; deadline timestamptz;
 denied constant jsonb:='{"ok":false}';
 people uuid[]; account uuid; my_role text; locked integer; entries jsonb;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM p_user_id
 OR current_setting('transaction_isolation')<>'read committed'
 OR runnit_session_private.has_live_session() IS DISTINCT FROM true
 OR p_action IS NULL OR p_action NOT IN ('list','create','invite','remove','accept','decline','leave','disband')
 OR (p_action IN ('list','create'))<>(p_crew_id IS NULL)
 OR (p_action IN ('list','create'))<>(p_revision IS NULL)
 OR (p_action='create')<>(p_title IS NOT NULL)
 OR (p_action='create' AND NOT runnit_private.crew_title_valid(p_title))
 OR (p_action IN ('invite','remove'))<>(p_peer_id IS NOT NULL) OR p_peer_id IS NOT DISTINCT FROM actor
 OR (p_action='invite')<>(p_version IS NOT NULL)
 THEN RETURN denied; END IF;
 login_id:=(auth.jwt()->>'session_id')::uuid;

 IF p_action='list' THEN
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('runnit:contacts:'||actor::text,0));
 ELSE
  people:=ARRAY[actor];
  IF p_action<>'create' THEN
   -- Authorize before taking locks. A guessed crew ID cannot lock a stranger.
   SELECT me.state,ARRAY(SELECT r.user_id FROM runnit_private.rival_crew_roster r WHERE r.crew_id=c.id)
    INTO my_role,people
   FROM runnit_private.rival_crews c JOIN runnit_private.rival_crew_roster me ON me.crew_id=c.id
   WHERE c.id=p_crew_id AND c.revision=p_revision AND me.user_id=actor;
   IF NOT FOUND OR my_role<>(CASE WHEN p_action IN ('accept','decline') THEN 'invited'
      WHEN p_action='leave' THEN 'member' ELSE 'owner' END)
   THEN RETURN denied; END IF;
  END IF;
  IF p_action='invite' THEN
   IF cardinality(people)>=12 OR p_peer_id=ANY(people)
   OR NOT EXISTS(SELECT FROM runnit_private.rival_contacts c
      WHERE c.lo=least(actor,p_peer_id) AND c.hi=greatest(actor,p_peer_id)
       AND c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
       AND c.revision_lo=p_version AND c.revision_hi=p_version)
   THEN RETURN denied; END IF;
   people:=array_append(people,p_peer_id);
  END IF;

  -- Same order as contact mutations. This serializes capacity checks
  -- across crews even when two owners invite the same person concurrently.
  FOR account IN SELECT id FROM unnest(people) participant(id) ORDER BY id LOOP
   PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||account::text,0));
  END LOOP;
  PERFORM u.id FROM public.users u WHERE u.id=ANY(people) ORDER BY u.id FOR KEY SHARE;
  GET DIAGNOSTICS locked=ROW_COUNT;
  IF locked<>cardinality(people) THEN RETURN denied; END IF;
  IF p_action<>'create' THEN
   PERFORM 1 FROM runnit_private.rival_crews c WHERE c.id=p_crew_id AND c.revision=p_revision FOR UPDATE;
   IF NOT FOUND THEN RETURN denied; END IF;
  END IF;
  IF p_action IN ('create','invite') AND (SELECT count(*) FROM runnit_private.rival_crew_roster r
      WHERE r.user_id=coalesce(p_peer_id,actor))>=8 THEN RETURN denied; END IF;
  IF p_action='invite' AND (NOT EXISTS(SELECT FROM runnit_private.rival_contacts c
    WHERE c.lo=least(actor,p_peer_id) AND c.hi=greatest(actor,p_peer_id)
      AND c.revision_lo=p_version AND c.revision_hi=p_version)
   OR EXISTS(SELECT FROM runnit_private.rival_crews c
      JOIN runnit_private.rival_crew_guests g ON c.id=g.crew_id
      WHERE c.owner_id=actor AND g.user_id=p_peer_id AND NOT g.joined)
   OR EXISTS(SELECT FROM runnit_private.rival_crew_cooldowns d
      WHERE d.owner_id=actor AND d.guest_id=p_peer_id AND d.until_at>clock_timestamp()))
  THEN RETURN denied; END IF;
  IF p_action IN ('invite','accept') AND NOT runnit_private.crew_compatible(people)
  THEN RETURN denied; END IF;
  SELECT s.not_after INTO deadline FROM auth.sessions s WHERE s.id=login_id AND s.user_id=actor FOR SHARE;
  IF NOT FOUND OR deadline<=clock_timestamp() THEN RETURN denied; END IF;
 END IF;

 BEGIN
  -- Never let the owner bypass an invitation refusal by withdrawing,
  -- removing a member or disbanding, then inviting into another group.
  IF p_action IN ('decline','leave','remove','disband') THEN
   INSERT INTO runnit_private.rival_crew_cooldowns(owner_id,guest_id,until_at)
    SELECT c.owner_id,g.user_id,clock_timestamp()+interval '24 hours'
    FROM runnit_private.rival_crews c JOIN runnit_private.rival_crew_guests g ON g.crew_id=c.id
    WHERE c.id=p_crew_id AND (p_action='disband' OR g.user_id=coalesce(p_peer_id,actor))
    ON CONFLICT(owner_id,guest_id) DO UPDATE SET until_at=excluded.until_at;
  END IF;
  IF p_action='create' THEN
   INSERT INTO runnit_private.rival_crews(owner_id,title) VALUES(actor,p_title);
  ELSIF p_action='invite' THEN
   INSERT INTO runnit_private.rival_crew_guests(crew_id,user_id) VALUES(p_crew_id,p_peer_id);
  ELSIF p_action='accept' THEN
   UPDATE runnit_private.rival_crew_guests SET joined=true
    WHERE crew_id=p_crew_id AND user_id=actor AND NOT joined;
  ELSIF p_action IN ('decline','leave','remove') THEN
   DELETE FROM runnit_private.rival_crew_guests
    WHERE crew_id=p_crew_id AND user_id=coalesce(p_peer_id,actor);
  ELSIF p_action='disband' THEN
   DELETE FROM runnit_private.rival_crews WHERE id=p_crew_id AND owner_id=actor;
  END IF;
  IF p_action<>'list' THEN
   IF NOT FOUND THEN RAISE EXCEPTION 'Crew unchanged' USING ERRCODE='P0212'; END IF;
   PERFORM runnit_private.cleanup_crew_cooldowns();
  END IF;

  -- Limit expensive pair checks to the actor's own groups even if the
  -- planner would otherwise choose a sequential scan of all crews.
  WITH mine AS MATERIALIZED (
   SELECT crew_id,state FROM runnit_private.rival_crew_roster WHERE user_id=actor
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'revision',c.revision,'role',me.state,
    'title',CASE WHEN me.state='invited' THEN 'Private Crew' ELSE c.title END,
    'members',(SELECT jsonb_agg(jsonb_build_object(
       'id',r.user_id,'state',r.state,
       'name',CASE WHEN char_length(u.username)<=24 AND position('@' IN u.username)=0
                    AND runnit_private.crew_title_valid(u.username) THEN u.username ELSE NULL END)
       ORDER BY CASE r.state WHEN 'owner' THEN 1 WHEN 'member' THEN 2 ELSE 3 END,r.user_id)
      FROM runnit_private.rival_crew_roster r JOIN public.users u ON u.id=r.user_id
      WHERE r.crew_id=c.id AND (r.state='owner' OR me.state='owner' OR (me.state='member' AND r.state='member')))
   ) ORDER BY c.id),'[]'::jsonb) INTO entries
  FROM mine me JOIN runnit_private.rival_crews c ON c.id=me.crew_id
  WHERE runnit_private.crew_compatible(
    ARRAY(SELECT r.user_id FROM runnit_private.rival_crew_roster r WHERE r.crew_id=me.crew_id));
  -- Check again after any lock wait or long aggregation. Never commit a
  -- change while reporting an expired session to the caller.
  IF NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=login_id AND s.user_id=actor
      AND (s.not_after IS NULL OR s.not_after>clock_timestamp()))
  THEN RAISE EXCEPTION 'Session expired' USING ERRCODE='P0212'; END IF;
  RETURN jsonb_build_object('ok',true,'crews',entries);
 EXCEPTION WHEN SQLSTATE 'P0212' THEN RETURN denied;
 END;
END
$crews$;
REVOKE ALL ON FUNCTION public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid) TO authenticated;
