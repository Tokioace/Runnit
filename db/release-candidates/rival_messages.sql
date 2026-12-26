-- Candidate only, after rival_contacts.sql. Install with ON_ERROR_STOP
-- in a single explicit transaction. No Realtime, public room or attachment.
-- LOCK fails outside a transaction, before any object or grant is created.
LOCK TABLE runnit_private.rival_contacts IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_private.rival_opponents(uuid)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_messages')
 THEN RAISE EXCEPTION 'Reviewed private contact and session contracts required'; END IF;
END
$guard$;

-- Match ECMAScript trim at the edges. Preserve the exact plain text,
-- including interior LF, emoji and joiners. Disallow control and bidi marks.
CREATE FUNCTION runnit_private.rival_text_valid(body text)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='pg_catalog'
AS $valid$
 SELECT octet_length(body)<=4000 AND char_length(body) BETWEEN 1 AND 1000
 AND body=btrim(body,U&'\000A\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000')
 AND body COLLATE "C" !~ U&'[\0001-\0009\000B-\001F\007F-\009F\200B\200E-\200F\202A-\202E\2066-\2069\FEFF]'
$valid$;
REVOKE ALL ON FUNCTION runnit_private.rival_text_valid(text) FROM PUBLIC, anon, authenticated, service_role;

-- Conversation-local numbers avoid leaking activity of unrelated pairs.
-- The nonce is scoped to the sender and to this exact contact incarnation.
CREATE TABLE runnit_private.rival_messages (
 lo uuid NOT NULL,
 hi uuid NOT NULL,
 revision uuid NOT NULL,
 id bigint NOT NULL CHECK (id BETWEEN 1 AND 9007199254740991),
 sender_id uuid NOT NULL CHECK (sender_id IN (lo,hi)),
 client_id uuid NOT NULL,
 body text NOT NULL CHECK (runnit_private.rival_text_valid(body)),
 sent_at timestamptz NOT NULL,
 PRIMARY KEY (lo,hi,revision,id),
 UNIQUE (lo,hi,revision,sender_id,client_id),
 FOREIGN KEY (lo,hi) REFERENCES runnit_private.rival_contacts(lo,hi) ON DELETE CASCADE
);
-- Keep the sender's rolling quota separate so deleting a thread cannot
-- reset the limit. Never record a recipient, session or text here.
CREATE TABLE runnit_private.rival_send_window (
 sender_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
 stamps timestamptz[] NOT NULL CHECK (cardinality(stamps) BETWEEN 1 AND 30)
);
ALTER TABLE runnit_private.rival_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_send_window ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_messages,runnit_private.rival_send_window FROM PUBLIC, anon, authenticated, service_role;
DO $publication$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication_tables WHERE schemaname='runnit_private'
           AND tablename IN ('rival_contacts','rival_messages','rival_send_window'))
 THEN RAISE EXCEPTION 'Private contacts and messages must not be published'; END IF;
END
$publication$;

-- A stop or removal deletes the thread in the same transaction, even
-- when invoked through the original contacts RPC. Account deletion uses
-- the FK cascade. Reconnecting creates a completely new conversation.
CREATE FUNCTION runnit_private.purge_rival_messages()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='pg_catalog'
AS $purge$
BEGIN
 DELETE FROM runnit_private.rival_messages WHERE lo=OLD.lo AND hi=OLD.hi;
 RETURN NULL;
END
$purge$;
REVOKE ALL ON FUNCTION runnit_private.purge_rival_messages() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER rival_messages_contact_changed AFTER UPDATE ON runnit_private.rival_contacts
 FOR EACH ROW WHEN (OLD.accepted AND (
  NOT NEW.accepted OR NEW.stopped_lo OR NEW.stopped_hi
  OR NEW.revision_lo IS DISTINCT FROM OLD.revision_lo
  OR NEW.revision_hi IS DISTINCT FROM OLD.revision_hi))
 EXECUTE FUNCTION runnit_private.purge_rival_messages();

-- list takes an optional exclusive local id. send takes a client UUIDv4
-- and exact text, returning only the stored acknowledgement on retry.
CREATE FUNCTION public.rival_messages(p_user_id uuid,p_action text,p_peer_id uuid,p_version uuid,
 p_client_id uuid,p_text text,p_before bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $messages$
DECLARE
 actor uuid:=auth.uid();
 lower_id uuid:=least(actor,p_peer_id);
 upper_id uuid:=greatest(actor,p_peer_id);
 denied constant jsonb:='{"ok":false,"messages":[],"more":false}';
 profiles integer; checked_at timestamptz; recent timestamptz[];
 ack bigint; prior text; response jsonb;
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor
 OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_peer_id IS NULL OR actor=p_peer_id OR p_version IS NULL
 OR p_action IS NULL OR p_action NOT IN ('list','send')
 OR (p_action='list' AND (p_client_id IS NOT NULL OR p_text IS NOT NULL
       OR p_before NOT BETWEEN 1 AND 9007199254740991))
 OR (p_action='send' AND (p_before IS NOT NULL OR p_client_id IS NULL
       OR p_client_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR p_text IS NULL OR octet_length(p_text)>4000))
 THEN RETURN denied; END IF;
 IF p_action='send' AND NOT runnit_private.rival_text_valid(p_text) THEN RETURN denied; END IF;

 -- Never lock a stranger's account. Serialize both directions with contact
 -- changes and concurrent sends using precisely the contacts RPC's order.
 IF NOT EXISTS(SELECT 1 FROM runnit_private.rival_contacts c
  WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted
   AND c.revision_lo=p_version AND c.revision_hi=p_version AND NOT c.stopped_lo AND NOT c.stopped_hi)
 THEN RETURN denied; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
 PERFORM u.id FROM public.users u WHERE u.id IN (actor,p_peer_id) ORDER BY u.id FOR KEY SHARE;
 GET DIAGNOSTICS profiles=ROW_COUNT;
 IF profiles<>2 THEN RETURN denied; END IF;
 PERFORM 1 FROM runnit_private.rival_contacts c
  WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted
   AND c.revision_lo=p_version AND c.revision_hi=p_version AND NOT c.stopped_lo AND NOT c.stopped_hi
  FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_peer_id)
 THEN RETURN denied; END IF;
 -- Recheck JWT ownership and real expiry after all waits, before even
 -- looking up an old receipt. The other participant may be offline.
 checked_at:=clock_timestamp();
 IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
   AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>checked_at))
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;

 IF p_action='send' THEN
  SELECT m.id,m.body INTO ack,prior FROM runnit_private.rival_messages m
   WHERE m.lo=lower_id AND m.hi=upper_id AND m.revision=p_version
    AND m.sender_id=actor AND m.client_id=p_client_id;
  IF FOUND THEN
   IF prior IS DISTINCT FROM p_text THEN RETURN denied; END IF;
  ELSE
   recent:=ARRAY(SELECT s.stamp FROM runnit_private.rival_send_window w
    CROSS JOIN LATERAL unnest(w.stamps) AS s(stamp)
    WHERE w.sender_id=actor AND s.stamp>checked_at-interval '1 minute');
   IF cardinality(recent)>=30 THEN
    -- Only authenticated members of this exact pair reach the quota check.
    RETURN '{"ok":false,"rate_limited":true}'::jsonb;
   END IF;
   SELECT coalesce(max(m.id),0)+1 INTO ack FROM runnit_private.rival_messages m
    WHERE m.lo=lower_id AND m.hi=upper_id AND m.revision=p_version;
   IF ack>9007199254740991 THEN RETURN denied; END IF;
   INSERT INTO runnit_private.rival_send_window(sender_id,stamps)
    VALUES(actor,array_append(recent,checked_at))
    ON CONFLICT(sender_id) DO UPDATE SET stamps=excluded.stamps;
   INSERT INTO runnit_private.rival_messages(lo,hi,revision,id,sender_id,client_id,body,sent_at)
    VALUES(lower_id,upper_id,p_version,ack,actor,p_client_id,p_text,checked_at);
  END IF;
 ELSIF p_before IS NOT NULL AND NOT EXISTS(SELECT 1 FROM runnit_private.rival_messages m
    WHERE m.lo=lower_id AND m.hi=upper_id AND m.revision=p_version AND m.id=p_before)
 THEN RETURN denied; END IF;

 -- Fetch at most one additional row to determine whether a page follows.
 SELECT jsonb_build_object('ok',true,'more',count(*)>30,
  'messages',coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'sender_id',p.sender_id,'client_id',p.client_id,'text',p.body,
    'sent_at',to_char(p.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    ORDER BY p.id DESC) FILTER (WHERE p.pos<=30),'[]'::jsonb))
 INTO response FROM (
  SELECT m.id,m.sender_id,m.client_id,m.body,m.sent_at,row_number() OVER (ORDER BY m.id DESC) AS pos
  FROM runnit_private.rival_messages m
  WHERE m.lo=lower_id AND m.hi=upper_id AND m.revision=p_version
   AND m.id>=coalesce(ack,1) AND m.id<coalesce(p_before,ack+1,9007199254740992)
  ORDER BY m.id DESC LIMIT 31
 ) p;
 RETURN response;
END
$messages$;
-- Keep the standalone implementation inaccessible. Only the gated
-- wrapper installed by rival_reports.sql is a client-facing endpoint.
REVOKE ALL ON FUNCTION public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint) FROM PUBLIC, anon, authenticated, service_role;
