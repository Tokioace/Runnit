-- Isolated candidate after rival_crew_reporting.sql. One READ COMMITTED
-- transaction with ON_ERROR_STOP. No directory, notifications or Realtime.
SET LOCAL lock_timeout='5s';
LOCK TABLE runnit_private.rival_contacts,runnit_private.rival_crews,
 runnit_private.rival_crew_guests IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR NOT has_any_column_privilege(current_user,'auth.sessions','UPDATE')
 OR to_regprocedure('public.report_rival_crew(uuid,uuid,uuid,text)') IS NULL
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_private.crew_compatible(uuid[])') IS NULL
 OR to_regprocedure('runnit_private.rival_text_valid(text)') IS NULL
 OR to_regclass('runnit_private.rival_send_window') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
   AND proname IN ('rival_crew_messages','report_rival_crew_message'))
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='runnit_private.rival_contacts'::regclass
   AND tgname='rival_crews_contact_changed' AND tgenabled IN ('O','A')
   AND tgfoid='runnit_private.retire_crew_pair()'::regprocedure)
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='runnit_private.rival_crew_guests'::regclass
   AND tgname='rotate_crew_revision' AND tgenabled IN ('O','A')
   AND tgfoid='runnit_private.rotate_crew_revision()'::regprocedure)
 THEN RAISE EXCEPTION 'Reviewed crew and messaging contracts required'; END IF;
END
$guard$;

-- The counter survives the departure of the latest sender, including when
-- the history becomes empty. New members can read retained history. Bind
-- guest posts to their actual membership so leaving, removal and contact
-- revocation all purge the text, even if a person later rejoins.
CREATE TABLE runnit_private.rival_crew_sequences (
 crew_id uuid PRIMARY KEY REFERENCES runnit_private.rival_crews(id) ON DELETE CASCADE,
 last_id bigint NOT NULL CHECK(last_id BETWEEN 1 AND 9007199254740991)
);
CREATE TABLE runnit_private.rival_crew_messages (
 crew_id uuid NOT NULL REFERENCES runnit_private.rival_crews(id) ON DELETE CASCADE,
 id bigint NOT NULL CHECK(id BETWEEN 1 AND 9007199254740991),
 sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 guest_id uuid CHECK(guest_id=sender_id),
 client_id uuid NOT NULL,
 body text NOT NULL CHECK(runnit_private.rival_text_valid(body)),
 sent_at timestamptz NOT NULL,
 PRIMARY KEY(crew_id,id),
 UNIQUE(crew_id,sender_id,client_id),
 FOREIGN KEY(crew_id,guest_id) REFERENCES runnit_private.rival_crew_guests(crew_id,user_id) ON DELETE CASCADE
);
CREATE INDEX crew_messages_sender ON runnit_private.rival_crew_messages(sender_id);
CREATE INDEX crew_messages_membership ON runnit_private.rival_crew_messages(crew_id,guest_id);

-- A separate approval. No implicit activation via the direct or title gate.
CREATE TABLE runnit_private.rival_crew_message_report_policy
 (LIKE runnit_private.rival_crew_report_policy INCLUDING ALL);
INSERT INTO runnit_private.rival_crew_message_report_policy DEFAULT VALUES;
CREATE TABLE runnit_private.rival_crew_message_reports (
 reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 crew_id uuid NOT NULL,revision uuid NOT NULL,message_id uuid NOT NULL,
 reason text NOT NULL CHECK(reason IN ('spam','abuse','threat','other')),
 evidence text NOT NULL CHECK(runnit_private.rival_text_valid(evidence)),
 reported_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 PRIMARY KEY(reporter_id,crew_id,revision,sender_id,message_id),
 CHECK(reporter_id<>sender_id AND expires_at>reported_at AND expires_at<=reported_at+interval '720 hours')
);
CREATE INDEX crew_message_reports_sender ON runnit_private.rival_crew_message_reports(sender_id);
CREATE INDEX crew_message_reports_expiry ON runnit_private.rival_crew_message_reports(expires_at);
ALTER TABLE runnit_private.rival_crew_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_crew_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_crew_message_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_crew_message_report_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_crew_messages,runnit_private.rival_crew_sequences,
 runnit_private.rival_crew_message_reports,runnit_private.rival_crew_message_report_policy
 FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
    AND tablename IN ('rival_crew_messages','rival_crew_sequences','rival_crew_message_reports',
      'rival_crew_message_report_policy','rival_crew_guests','rival_crews','rival_send_window'))
 THEN RAISE EXCEPTION 'Private chat data must not be published'; END IF;
END
$privacy$;

CREATE FUNCTION runnit_private.purge_expired_rival_crew_message_reports()
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $purge$
DECLARE cutoff timestamptz; removed bigint;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM runnit_private.rival_crew_message_report_policy WHERE singleton FOR UPDATE;
 cutoff:=clock_timestamp();
 DELETE FROM runnit_private.rival_crew_message_reports WHERE expires_at<=cutoff;
 GET DIAGNOSTICS removed=ROW_COUNT;
 IF EXISTS(SELECT FROM runnit_private.rival_crew_message_reports WHERE expires_at<=cutoff)
 THEN RAISE EXCEPTION 'Incomplete chat evidence cleanup'; END IF;
 UPDATE runnit_private.rival_crew_message_report_policy SET cleaned_at=cutoff WHERE singleton;
 RETURN removed;
END
$purge$;
REVOKE ALL ON FUNCTION runnit_private.purge_expired_rival_crew_message_reports() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION runnit_private.crew_chat_window()
RETURNS smallint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $window$
DECLARE policy runnit_private.rival_crew_message_report_policy; checked_at timestamptz;
BEGIN
 IF auth.uid() IS NULL OR runnit_session_private.has_live_session() IS DISTINCT FROM true
 OR current_setting('transaction_isolation')<>'read committed' THEN RETURN NULL; END IF;
 SELECT * INTO policy FROM runnit_private.rival_crew_message_report_policy WHERE singleton FOR SHARE;
 checked_at:=clock_timestamp();
 IF policy.enabled IS NOT TRUE OR policy.approved_until IS NULL OR policy.approved_until<=checked_at
 OR policy.cleaned_at IS NULL OR policy.cleaned_at>checked_at OR policy.cleaned_at<=checked_at-interval '1 hour'
 OR NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
    AND s.user_id=auth.uid() AND (s.not_after IS NULL OR s.not_after>checked_at))
 OR EXISTS(SELECT FROM runnit_private.rival_crew_message_reports WHERE expires_at<=checked_at)
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('runnit_private.purge_expired_rival_crew_message_reports()')
    AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.provolatile='v'
    AND p.prorettype='bigint'::regtype AND 'search_path=pg_catalog'=ANY(p.proconfig)
    AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
    AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.report_rival_crew_message(uuid,uuid,uuid,uuid,uuid,text)')
    AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='v'
    AND p.prokind='f' AND NOT p.proretset AND p.prorettype='boolean'::regtype
    AND p.proargnames=ARRAY['p_user_id','p_crew_id','p_revision','p_sender_id','p_message_id','p_reason']
    AND 'search_path=pg_catalog'=ANY(p.proconfig)
    AND has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
    AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 THEN RETURN NULL; END IF;
 RETURN policy.retention_days;
END
$window$;
REVOKE ALL ON FUNCTION runnit_private.crew_chat_window() FROM PUBLIC,anon,authenticated,service_role;

-- Same ordering as contacts and membership writes. A waiting operation
-- must still own a live session and the exact roster after every lock.
CREATE FUNCTION runnit_private.lock_crew_chat(actor uuid,target uuid,version uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $lock$
DECLARE people uuid[]; account uuid; profiles integer; leader uuid;
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM auth.uid() OR target IS NULL OR version IS NULL
 OR runnit_private.crew_chat_window() IS NULL THEN RETURN NULL; END IF;
 SELECT ARRAY(SELECT r.user_id FROM runnit_private.rival_crew_roster r WHERE r.crew_id=c.id)
 INTO people FROM runnit_private.rival_crews c
 JOIN runnit_private.rival_crew_roster me ON me.crew_id=c.id AND me.user_id=actor
 WHERE c.id=target AND c.revision=version AND me.state IN ('member','owner');
 IF NOT FOUND OR cardinality(people) NOT BETWEEN 1 AND 12 THEN RETURN NULL; END IF;
 FOR account IN SELECT id FROM unnest(people) participant(id) ORDER BY id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||account::text,0));
 END LOOP;
 PERFORM u.id FROM public.users u WHERE u.id=ANY(people) ORDER BY u.id FOR KEY SHARE;
 GET DIAGNOSTICS profiles=ROW_COUNT;
 IF profiles<>cardinality(people) THEN RETURN NULL; END IF;
 SELECT c.owner_id INTO leader FROM runnit_private.rival_crews c WHERE c.id=target AND c.revision=version
  AND EXISTS(SELECT FROM runnit_private.rival_crew_roster me WHERE me.crew_id=c.id AND me.user_id=actor
    AND me.state IN ('member','owner')) FOR SHARE;
 IF NOT FOUND OR NOT runnit_private.crew_compatible(people) THEN RETURN NULL; END IF;
 PERFORM 1 FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid AND s.user_id=actor FOR SHARE;
 IF NOT FOUND OR runnit_private.crew_chat_window() IS NULL THEN RETURN NULL; END IF;
 RETURN leader;
END
$lock$;
REVOKE ALL ON FUNCTION runnit_private.lock_crew_chat(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.rival_crew_messages(p_user_id uuid,p_action text,p_crew_id uuid,p_revision uuid,
 p_client_id uuid,p_text text,p_before bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $messages$
DECLARE
 actor uuid:=auth.uid(); leader uuid; recent timestamptz[]; checked_at timestamptz;
 denied constant jsonb:='{"ok":false,"messages":[],"more":false}';
 ack bigint; prior text; response jsonb;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('list','send')
 OR (p_action='list' AND (p_client_id IS NOT NULL OR p_text IS NOT NULL
     OR p_before NOT BETWEEN 1 AND 9007199254740991))
 OR (p_action='send' AND (p_before IS NOT NULL OR p_client_id IS NULL
    OR p_client_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    OR p_text IS NULL OR octet_length(p_text)>4000))
 THEN RETURN denied; END IF;
 IF p_action='send' AND NOT runnit_private.rival_text_valid(p_text) THEN RETURN denied; END IF;
 leader:=runnit_private.lock_crew_chat(p_user_id,p_crew_id,p_revision);
 IF leader IS NULL THEN RETURN denied; END IF;
 IF p_action='send' THEN
  SELECT m.id,m.body INTO ack,prior FROM runnit_private.rival_crew_messages m
   WHERE m.crew_id=p_crew_id AND m.sender_id=actor AND m.client_id=p_client_id;
  IF FOUND THEN
   IF prior IS DISTINCT FROM p_text THEN RETURN denied; END IF;
  ELSE
   -- Share the existing per-account quota. Switching groups, disbanding
   -- or opening a direct thread cannot reset a sender's rolling minute.
   checked_at:=clock_timestamp();
   recent:=ARRAY(SELECT s.stamp FROM runnit_private.rival_send_window w
    CROSS JOIN LATERAL unnest(w.stamps) AS s(stamp)
    WHERE w.sender_id=actor AND s.stamp>checked_at-interval '1 minute');
   IF cardinality(recent)>=30 THEN RETURN '{"ok":false,"rate_limited":true}'::jsonb; END IF;
   INSERT INTO runnit_private.rival_crew_sequences AS counter(crew_id,last_id) VALUES(p_crew_id,1)
    ON CONFLICT(crew_id) DO UPDATE SET last_id=counter.last_id+1 WHERE counter.last_id<9007199254740991
    RETURNING last_id INTO ack;
   IF NOT FOUND THEN RETURN denied; END IF;
   INSERT INTO runnit_private.rival_send_window(sender_id,stamps)
    VALUES(actor,array_append(recent,checked_at))
    ON CONFLICT(sender_id) DO UPDATE SET stamps=excluded.stamps;
   INSERT INTO runnit_private.rival_crew_messages(crew_id,id,sender_id,guest_id,client_id,body,sent_at)
    VALUES(p_crew_id,ack,actor,CASE WHEN actor<>leader THEN actor END,p_client_id,p_text,checked_at);
   IF NOT FOUND THEN RAISE EXCEPTION 'Message not stored' USING ERRCODE='P0217'; END IF;
  END IF;
 ELSIF p_before IS NOT NULL AND NOT EXISTS(SELECT FROM runnit_private.rival_crew_messages m
   WHERE m.crew_id=p_crew_id AND m.id=p_before)
 THEN RETURN denied; END IF;

 SELECT jsonb_build_object('ok',true,'more',count(*)>30,
  'messages',coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'sender_id',p.sender_id,'client_id',p.client_id,'text',p.body,
    'sent_at',to_char(p.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    ORDER BY p.id DESC) FILTER (WHERE p.pos<=30),'[]'::jsonb))
 INTO response FROM (
  SELECT m.id,m.sender_id,m.client_id,m.body,m.sent_at,row_number() OVER (ORDER BY m.id DESC) AS pos
  FROM runnit_private.rival_crew_messages m
  WHERE m.crew_id=p_crew_id AND m.id>=coalesce(ack,1) AND m.id<coalesce(p_before,ack+1,9007199254740992)
  ORDER BY m.id DESC LIMIT 31
 ) p;
 IF runnit_private.crew_chat_window() IS NULL THEN RAISE EXCEPTION 'Window closed' USING ERRCODE='P0217'; END IF;
 RETURN response;
EXCEPTION WHEN SQLSTATE 'P0217' THEN RETURN denied;
END
$messages$;
REVOKE ALL ON FUNCTION public.rival_crew_messages(uuid,text,uuid,uuid,uuid,text,bigint)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_crew_messages(uuid,text,uuid,uuid,uuid,text,bigint) TO authenticated;

CREATE FUNCTION public.report_rival_crew_message(p_user_id uuid,p_crew_id uuid,p_revision uuid,
 p_sender_id uuid,p_message_id uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $report$
DECLARE actor uuid:=auth.uid(); lower_id uuid:=least(actor,p_sender_id); upper_id uuid:=greatest(actor,p_sender_id);
 contact_version uuid; selected_body text; created timestamptz; days_to_keep smallint;
BEGIN
 IF p_sender_id IS NULL OR p_sender_id=actor OR p_message_id IS NULL
 OR p_reason IS NULL OR p_reason NOT IN ('spam','abuse','threat','other') THEN RETURN false; END IF;
 IF runnit_private.lock_crew_chat(p_user_id,p_crew_id,p_revision) IS NULL THEN RETURN false; END IF;
 SELECT m.body INTO selected_body FROM runnit_private.rival_crew_messages m
 JOIN runnit_private.rival_crew_roster r ON r.crew_id=m.crew_id AND r.user_id=m.sender_id
 WHERE m.crew_id=p_crew_id AND m.sender_id=p_sender_id AND m.client_id=p_message_id
  AND r.state IN ('owner','member');
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT c.revision_lo INTO contact_version FROM runnit_private.rival_contacts c
  WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted AND NOT c.stopped_lo AND NOT c.stopped_hi
    AND c.revision_lo=c.revision_hi FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 days_to_keep:=runnit_private.crew_chat_window();
 IF days_to_keep IS NULL THEN RETURN false; END IF;

 IF public.rival_contacts(actor,'block',p_sender_id,contact_version)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Contact stop failed'; END IF;
 IF NOT EXISTS(SELECT FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id
    AND NOT c.accepted AND (CASE WHEN actor=lower_id THEN c.stopped_lo ELSE c.stopped_hi END))
 OR EXISTS(SELECT FROM runnit_private.rival_crew_roster a JOIN runnit_private.rival_crew_roster b USING(crew_id)
    WHERE a.user_id=actor AND b.user_id=p_sender_id)
 OR EXISTS(SELECT FROM runnit_private.rival_messages WHERE lo=lower_id AND hi=upper_id)
 THEN RAISE EXCEPTION 'Incomplete contact stop'; END IF;
 created:=clock_timestamp();
 INSERT INTO runnit_private.rival_crew_message_reports
  (reporter_id,sender_id,crew_id,revision,message_id,reason,evidence,reported_at,expires_at)
 VALUES(actor,p_sender_id,p_crew_id,p_revision,p_message_id,p_reason,selected_body,
    created,created+days_to_keep*interval '24 hours');
 IF NOT FOUND OR runnit_private.crew_chat_window() IS NULL THEN RAISE EXCEPTION 'Evidence unavailable'; END IF;
 RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END
$report$;
REVOKE ALL ON FUNCTION public.report_rival_crew_message(uuid,uuid,uuid,uuid,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.report_rival_crew_message(uuid,uuid,uuid,uuid,uuid,text) TO authenticated;
