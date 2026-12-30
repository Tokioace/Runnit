-- Candidate after rival_duel_start.sql. Apply atomically with ON_ERROR_STOP.
-- The covering index needs a write lock. Plan any future installation
-- separately from the rollback rehearsal. No change to Realtime or chat ACLs.
SET LOCAL lock_timeout='5s';
LOCK TABLE runnit_private.rival_messages IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('public.rival_duel_start(uuid,text,uuid,uuid,uuid,uuid,uuid,integer)') IS NULL
 OR to_regprocedure('public.rival_duel_plans(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)') IS NULL
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_private.rival_opponents(uuid)') IS NULL
 OR to_regprocedure('runnit_private.rival_reporting_window()') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_inbox')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='runnit_private.rival_contacts'::regclass
     AND tgname='rival_messages_contact_changed' AND tgenabled IN ('O','A')
     AND tgfoid='runnit_private.purge_rival_messages()'::regprocedure)
 THEN RAISE EXCEPTION 'Reviewed private messaging and contact contracts required'; END IF;
END
$guard$;

-- A private cursor, never a read receipt for the other participant. At
-- most two rows per pair/revision. The existing contact-stop trigger and
-- account deletion cascade remove the underlying message and this cursor.
CREATE TABLE runnit_private.rival_inbox_seen (
 lo uuid NOT NULL, hi uuid NOT NULL, revision uuid NOT NULL,
 reader_id uuid NOT NULL CHECK (reader_id IN (lo,hi)),
 through_id bigint NOT NULL,
 PRIMARY KEY(lo,hi,revision,reader_id),
 FOREIGN KEY(lo,hi,revision,through_id)
   REFERENCES runnit_private.rival_messages(lo,hi,revision,id) ON DELETE CASCADE
);
ALTER TABLE runnit_private.rival_inbox_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_inbox_seen FROM PUBLIC,anon,authenticated,service_role;
-- Existing contact indexes handle either side. The partial unique plan
-- index bounds each open-plan lookup. Count only this peer's unread suffix.
CREATE INDEX rival_inbox_incoming ON runnit_private.rival_messages(lo,hi,revision,sender_id,id);
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
   AND tablename IN ('rival_contacts','rival_messages','rival_duel_plans','rival_inbox_seen'))
 THEN RAISE EXCEPTION 'Inbox data must not be published'; END IF;
END
$privacy$;

CREATE FUNCTION public.rival_inbox(p_user_id uuid,p_action text,p_peer_id uuid,p_version uuid,p_through bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $inbox$
DECLARE
 actor uuid:=auth.uid();
 lower_id uuid:=least(actor,p_peer_id); upper_id uuid:=greatest(actor,p_peer_id);
 denied constant jsonb:='{"ok":false}';
 enabled boolean; still_enabled boolean; checked_at timestamptz; now_ms bigint; result jsonb;
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('summary','list','preview','seen','activity','activity_preview')
 OR (p_action<>'seen' AND (p_peer_id IS NOT NULL OR p_version IS NOT NULL OR p_through IS NOT NULL))
 OR (p_action='seen' AND (p_peer_id IS NULL OR actor=p_peer_id OR p_version IS NULL
     OR p_through IS NULL OR p_through NOT BETWEEN 1 AND 9007199254740991))
 THEN RETURN denied; END IF;

 -- Acquire the policy row before any contact lock, exactly like the
 -- messaging and reporting RPCs. The window also revalidates the session.
 enabled:=runnit_private.rival_reporting_window() IS NOT NULL;
 IF p_action='seen' AND (NOT enabled OR NOT EXISTS(SELECT FROM runnit_private.rival_contacts c
    WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
      AND c.revision_lo=p_version AND c.revision_hi=p_version))
 THEN RETURN denied; END IF;
 -- For summary/list both IDs are the caller. A single lock serializes
 -- reads with every plan, contact or message mutation involving that user.
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
 IF lower_id<>upper_id THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
 END IF;
 enabled:=runnit_private.rival_reporting_window() IS NOT NULL;

 IF p_action='seen' THEN
  IF NOT enabled THEN RETURN denied; END IF;
  PERFORM 1 FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id
   AND c.revision_lo=p_version AND c.revision_hi=p_version AND c.accepted
   AND NOT c.stopped_lo AND NOT c.stopped_hi FOR SHARE;
  IF NOT FOUND OR NOT EXISTS(SELECT FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_peer_id)
  OR NOT EXISTS(SELECT FROM runnit_private.rival_messages m WHERE m.lo=lower_id AND m.hi=upper_id
     AND m.revision=p_version AND m.id=p_through AND m.sender_id=p_peer_id)
  THEN RETURN denied; END IF;
  BEGIN
   INSERT INTO runnit_private.rival_inbox_seen AS cursor_row(lo,hi,revision,reader_id,through_id)
    VALUES(lower_id,upper_id,p_version,actor,p_through)
    ON CONFLICT(lo,hi,revision,reader_id) DO UPDATE SET through_id=excluded.through_id
    WHERE cursor_row.through_id<excluded.through_id;
   -- Roll back this mutation if the window closed during the write.
   IF runnit_private.rival_reporting_window() IS NULL THEN
    RAISE EXCEPTION 'Inbox unavailable' USING ERRCODE='P0198';
   END IF;
  EXCEPTION WHEN SQLSTATE 'P0198' THEN RETURN denied;
  END;
  RETURN '{"ok":true}'::jsonb;
 END IF;

 LOOP
  checked_at:=clock_timestamp();
  now_ms:=floor(extract(epoch FROM checked_at)*1000)::bigint;
  WITH items AS MATERIALIZED (
   SELECT o.peer,c.revision_lo AS version,coalesce(s.through_id,0) AS seen_through,
     (c.requester=o.peer AND c.pending_until>checked_at) AS incoming,
     (c.accepted AND EXISTS(SELECT FROM runnit_private.rival_duel_plans p
        WHERE p.lo=c.lo AND p.hi=c.hi AND p.contact_version=c.revision_lo
          AND p.host_id=o.peer AND p.state='proposed' AND p.cleanup_due_ms>now_ms)) AS plan,
     CASE WHEN enabled AND c.accepted THEN
       (SELECT count(*) FROM runnit_private.rival_messages m
         WHERE m.lo=c.lo AND m.hi=c.hi AND m.revision=c.revision_lo
           AND m.sender_id=o.peer AND m.id>coalesce(s.through_id,0))
       ELSE 0 END AS unread
   FROM runnit_private.rival_opponents(actor) o
   JOIN runnit_private.rival_contacts c ON c.lo=least(actor,o.peer) AND c.hi=greatest(actor,o.peer)
   LEFT JOIN runnit_private.rival_inbox_seen s ON s.lo=c.lo AND s.hi=c.hi
     AND s.revision=c.revision_lo AND s.reader_id=actor
   WHERE NOT c.stopped_lo AND NOT c.stopped_hi AND c.revision_lo=c.revision_hi
    AND (c.accepted OR (c.requester=o.peer AND c.pending_until>checked_at))
  )
  SELECT jsonb_build_object('ok',true,'requests',count(*) FILTER (WHERE i.incoming),
    'plans',count(*) FILTER (WHERE i.plan),'unread',coalesce(sum(i.unread),0),
    'threads',coalesce(jsonb_agg(jsonb_build_object('peer_id',i.peer,'version',i.version,
       'unread',i.unread,'plan',i.plan) ORDER BY i.peer)
       FILTER (WHERE p_action='list' AND (i.unread>0 OR i.plan)),'[]'::jsonb))
    -- One server clock value per inbox, never a global sequence, sender
    -- or thread ID. Only a separate opt-in projection carries any text.
    || CASE WHEN p_action IN ('preview','activity','activity_preview') THEN coalesce((
      SELECT CASE WHEN p_action='preview' THEN '{}'::jsonb
        ELSE jsonb_build_object('latest_us',floor(extract(epoch FROM m.sent_at)*1000000)::bigint) END
        || CASE WHEN p_action='activity' THEN '{}'::jsonb
        ELSE jsonb_build_object('preview',rtrim(left(m.body,56),E' \n')) END
      FROM items incoming
      JOIN runnit_private.rival_messages m
        ON m.lo=least(actor,incoming.peer) AND m.hi=greatest(actor,incoming.peer)
        AND m.revision=incoming.version AND m.sender_id=incoming.peer
      WHERE incoming.unread>0 AND m.id>incoming.seen_through
      ORDER BY m.sent_at DESC,m.id DESC,incoming.peer LIMIT 1
    ),CASE p_action WHEN 'preview' THEN '{"preview":null}'::jsonb
       WHEN 'activity' THEN '{"latest_us":null}'::jsonb
       ELSE '{"latest_us":null,"preview":null}'::jsonb END) ELSE '{}'::jsonb END
   INTO result FROM items i;
  -- If a lease expires during aggregation, discard all message-derived
  -- counts and identifiers. The second pass only sees requests and plans.
  still_enabled:=runnit_private.rival_reporting_window() IS NOT NULL;
  IF NOT enabled OR still_enabled THEN RETURN result; END IF;
  enabled:=false;
 END LOOP;
END
$inbox$;
REVOKE ALL ON FUNCTION public.rival_inbox(uuid,text,uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_inbox(uuid,text,uuid,uuid,bigint) TO authenticated;
