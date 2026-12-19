-- Candidate after rival_duel_start.sql. One READ COMMITTED transaction
-- with ON_ERROR_STOP. No additional table, publication or table grants.
SET LOCAL lock_timeout='5s';
LOCK TABLE runnit_private.rival_contacts,runnit_private.rival_duel_plans IN ACCESS SHARE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('public.rival_duel_start(uuid,text,uuid,uuid,uuid,uuid,uuid,integer)') IS NULL
 OR to_regprocedure('public.rival_duel_plans(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)') IS NULL
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_private.rival_opponents(uuid)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_calendar')
 OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
           AND tablename IN ('rival_contacts','rival_duel_plans'))
 OR NOT EXISTS(SELECT FROM pg_index WHERE indexrelid='runnit_private.rival_duel_plans_active'::regclass
           AND indrelid='runnit_private.rival_duel_plans'::regclass AND indisvalid AND indisunique)
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='runnit_private.rival_contacts'::regclass
           AND tgname='rival_duel_plans_contact_changed' AND tgenabled IN ('O','A')
           AND tgfoid='runnit_private.purge_rival_duel_plans()'::regprocedure)
 THEN RAISE EXCEPTION 'Reviewed private contact and rematch contracts required'; END IF;
END
$guard$;

-- Only read. VOLATILE gives a fresh snapshot after waiting for a contact,
-- plan or check-in mutation. Sharing the caller's lock avoids taking any
-- peer or race locks. Never call the per-peer list RPC here: it can retire
-- expired rows. Exclude them without performing any opportunistic cleanup.
CREATE FUNCTION public.rival_calendar(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $calendar$
DECLARE
 actor uuid:=auth.uid();
 denied constant jsonb:='{"ok":false}';
 session_id uuid; now_ms bigint; earliest_due bigint; entries jsonb;
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor
 OR current_setting('transaction_isolation')<>'read committed'
 OR runnit_session_private.has_live_session() IS DISTINCT FROM true
 THEN RETURN denied; END IF;
 session_id:=(auth.jwt()->>'session_id')::uuid;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('runnit:contacts:'||actor::text,0));

 -- The opponent evidence, both sides' consent and the contact incarnation
 -- must still agree. The existing partial unique index allows one active
 -- plan per pair. Preserve all original choices until the final proposal
 -- expires, or until one hour after the agreed slot, exactly as in list.
 FOR pass IN 1..2 LOOP
  now_ms:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint;
  SELECT min(p.cleanup_due_ms),coalesce(jsonb_agg(jsonb_build_object(
     'peer_id',o.peer,'version',c.revision_lo,
     'plan',jsonb_build_object('id',p.id,'revision',p.revision,'host_id',p.host_id,
                              'distance',p.distance,'slots',p.slots,'slot',p.slot))
     ORDER BY o.peer),'[]'::jsonb)
  INTO earliest_due,entries
  FROM runnit_private.rival_opponents(actor) o
  JOIN runnit_private.rival_contacts c ON c.lo=least(actor,o.peer) AND c.hi=greatest(actor,o.peer)
  JOIN runnit_private.rival_duel_plans p ON p.lo=c.lo AND p.hi=c.hi
    AND p.contact_version=c.revision_lo AND p.contact_version=c.revision_hi
  WHERE c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
    AND p.state IN ('proposed','accepted') AND p.cleanup_due_ms>now_ms;

  -- A session can be revoked or time out during a wait or a long scan.
  IF NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=session_id AND s.user_id=actor
                AND (s.not_after IS NULL OR s.not_after>clock_timestamp()))
  THEN RETURN denied; END IF;
  IF earliest_due IS NULL OR earliest_due>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  THEN RETURN jsonb_build_object('ok',true,'entries',entries); END IF;
  -- An entry just expired during aggregation. Refresh once, then fail closed.
 END LOOP;
 RETURN denied;
END
$calendar$;
REVOKE ALL ON FUNCTION public.rival_calendar(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_calendar(uuid) TO authenticated;
