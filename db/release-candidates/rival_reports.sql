-- Local candidate after rival_contacts.sql and rival_messages.sql. Use
-- ON_ERROR_STOP inside one explicit transaction. Installation closes both
-- chat actions. No operator approval, scheduler or moderation desk is implied.
LOCK TABLE runnit_private.rival_contacts,runnit_private.rival_messages IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint)') IS NULL
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
           AND proname IN ('report_rival_message','rival_reporting_available'))
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_messages')<>1
 THEN RAISE EXCEPTION 'Reviewed private message and session contracts required'; END IF;
END
$guard$;

-- Only the database owner may approve an intake window after arranging
-- moderation and recurring cleanup. Each expiry is fixed on collection.
CREATE TABLE runnit_private.rival_report_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 enabled boolean NOT NULL DEFAULT false,
 approved_until timestamptz CHECK (isfinite(approved_until)),
 retention_days smallint CHECK (retention_days BETWEEN 1 AND 30),
 cleaned_at timestamptz CHECK (isfinite(cleaned_at)),
 CHECK (NOT enabled OR (approved_until IS NOT NULL AND retention_days IS NOT NULL))
);
INSERT INTO runnit_private.rival_report_policy DEFAULT VALUES;

-- Exactly the reported text, captured server-side. No conversation history,
-- free-form complaint, profile, session identifier or location. Both account
-- deletions cascade, independently of the normal contact-stop text purge.
CREATE TABLE runnit_private.rival_reports (
 reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 rival_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 revision uuid NOT NULL,
 message_id uuid NOT NULL,
 reason text NOT NULL CHECK (reason IN ('spam','abuse','threat','other')),
 evidence text NOT NULL CHECK (runnit_private.rival_text_valid(evidence)),
 stop_version uuid NOT NULL,
 reported_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY (reporter_id,rival_id,revision),
 CHECK (reporter_id<>rival_id AND revision<>stop_version),
 CHECK (expires_at>reported_at AND expires_at<=reported_at+interval '720 hours')
);
CREATE INDEX rival_reports_rival_idx ON runnit_private.rival_reports(rival_id);
CREATE INDEX rival_reports_expiry_idx ON runnit_private.rival_reports(expires_at);
ALTER TABLE runnit_private.rival_report_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_report_policy,runnit_private.rival_reports
 FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
   AND tablename IN ('rival_report_policy','rival_reports','rival_messages','rival_contacts'))
 THEN RAISE EXCEPTION 'Moderation and conversation data must stay private'; END IF;
END
$privacy$;

-- Remain able to delete expired cases with intake disabled. There is no
-- client-controlled cutoff, no data return and no automatic renewal.
CREATE FUNCTION runnit_private.purge_expired_rival_reports()
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $cleanup$
DECLARE cutoff timestamptz; removed bigint;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM runnit_private.rival_report_policy WHERE singleton FOR UPDATE;
 cutoff:=clock_timestamp();
 DELETE FROM runnit_private.rival_reports WHERE expires_at<=cutoff;
 GET DIAGNOSTICS removed=ROW_COUNT;
 UPDATE runnit_private.rival_report_policy SET cleaned_at=cutoff WHERE singleton;
 RETURN removed;
END
$cleanup$;
REVOKE ALL ON FUNCTION runnit_private.purge_expired_rival_reports() FROM PUBLIC,anon,authenticated,service_role;

-- All three public entry points use this gate. A successful purge within
-- the last hour is necessary but insufficient if any evidence has expired.
-- Lock the operator decision for this transaction and check wall time after
-- waits, including session revocation on another device.
CREATE FUNCTION runnit_private.rival_reporting_window()
RETURNS smallint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $window$
DECLARE actor uuid:=auth.uid(); checked_at timestamptz; policy runnit_private.rival_report_policy;
BEGIN
 IF actor IS NULL OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 SELECT * INTO policy FROM runnit_private.rival_report_policy WHERE singleton FOR SHARE;
 checked_at:=clock_timestamp();
 IF NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
    AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>checked_at))
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF policy.enabled IS NOT TRUE OR policy.approved_until IS NULL OR policy.approved_until<=checked_at
 OR policy.cleaned_at IS NULL OR policy.cleaned_at>checked_at OR policy.cleaned_at<=checked_at-interval '1 hour'
 OR to_regprocedure('runnit_private.purge_expired_rival_reports()') IS NULL
 -- Verify the precise named PostgREST contract and the effective ACL.
 -- An inherited PUBLIC grant also confers execution on anon.
 OR NOT EXISTS(SELECT FROM pg_proc rpc
   WHERE rpc.oid=to_regprocedure('public.report_rival_message(uuid,uuid,uuid,text)')
    AND rpc.prokind='f' AND rpc.prosecdef AND NOT rpc.proretset AND rpc.prorettype='boolean'::regtype
    AND rpc.proargnames=ARRAY['p_rival_id','p_revision','p_message_id','p_reason']
    AND 'search_path=pg_catalog'=ANY(rpc.proconfig)
    AND has_function_privilege('authenticated',rpc.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',rpc.oid,'EXECUTE')
    AND NOT has_function_privilege('service_role',rpc.oid,'EXECUTE'))
 OR EXISTS(SELECT FROM runnit_private.rival_reports r WHERE r.expires_at<=checked_at)
 THEN RETURN NULL; END IF;
 RETURN policy.retention_days;
END
$window$;
REVOKE ALL ON FUNCTION runnit_private.rival_reporting_window() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.rival_reporting_available()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $ready$
 SELECT runnit_private.rival_reporting_window() IS NOT NULL
$ready$;
REVOKE ALL ON FUNCTION public.rival_reporting_available() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_reporting_available() TO authenticated;

-- Move the reviewed implementation behind a gate without duplicating
-- message logic or leaving the old function callable by its original OID.
ALTER FUNCTION public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint) SET SCHEMA runnit_private;
REVOKE ALL ON FUNCTION runnit_private.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint)
 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.rival_messages(p_user_id uuid,p_action text,p_peer_id uuid,p_version uuid,
 p_client_id uuid,p_text text,p_before bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $gated$
DECLARE result jsonb;
BEGIN
 IF runnit_private.rival_reporting_window() IS NULL THEN
  RETURN '{"ok":false,"messages":[],"more":false}'::jsonb;
 END IF;
 result:=runnit_private.rival_messages(p_user_id,p_action,p_peer_id,p_version,p_client_id,p_text,p_before);
 IF runnit_private.rival_reporting_window() IS NULL THEN
  RAISE EXCEPTION 'Messaging unavailable' USING ERRCODE='42501';
 END IF;
 RETURN result;
END
$gated$;
REVOKE ALL ON FUNCTION public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint) TO authenticated;

-- p_message_id is the sender's UUID client_id, never the numeric page
-- cursor. The reporter is the current session owner. The exact stop
-- revision allows a lost acknowledgement to be retried without reviving a
-- stop after the user explicitly cleared it or opened a new conversation.
CREATE FUNCTION public.report_rival_message(p_rival_id uuid,p_revision uuid,p_message_id uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $report$
DECLARE
 actor uuid:=auth.uid();
 lower_id uuid:=least(actor,p_rival_id); upper_id uuid:=greatest(actor,p_rival_id);
 pair runnit_private.rival_contacts; profiles integer; days_to_keep smallint;
 selected_body text; stopped_version uuid; created timestamptz;
BEGIN
 IF runnit_private.rival_reporting_window() IS NULL
 OR p_rival_id IS NULL OR p_rival_id=actor OR p_revision IS NULL OR p_message_id IS NULL
 OR p_reason IS NULL OR p_reason NOT IN ('spam','abuse','threat','other')
 THEN RETURN false; END IF;
 -- No advisory locks on arbitrary stranger accounts. Use the same lock
 -- order as messages and contacts, then recheck all membership evidence.
 IF NOT EXISTS(SELECT FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id
   AND (c.accepted OR (CASE WHEN actor=lower_id THEN c.stopped_lo ELSE c.stopped_hi END)))
 THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
 PERFORM u.id FROM public.users u WHERE u.id IN (actor,p_rival_id) ORDER BY u.id FOR KEY SHARE;
 GET DIAGNOSTICS profiles=ROW_COUNT;
 IF profiles<>2 THEN RETURN false; END IF;
 SELECT * INTO pair FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_rival_id)
 THEN RETURN false; END IF;
 days_to_keep:=runnit_private.rival_reporting_window();
 IF days_to_keep IS NULL THEN RETURN false; END IF;
 IF (CASE WHEN actor=lower_id THEN pair.stopped_lo ELSE pair.stopped_hi END) THEN
  RETURN EXISTS(SELECT FROM runnit_private.rival_reports r
    WHERE r.reporter_id=actor AND r.rival_id=p_rival_id AND r.revision=p_revision
     AND r.message_id=p_message_id AND r.reason=p_reason AND r.expires_at>clock_timestamp()
     AND r.stop_version=CASE WHEN actor=lower_id THEN pair.revision_lo ELSE pair.revision_hi END);
 END IF;
 IF NOT pair.accepted OR pair.stopped_lo OR pair.stopped_hi
 OR pair.revision_lo IS DISTINCT FROM p_revision OR pair.revision_hi IS DISTINCT FROM p_revision
 THEN RETURN false; END IF;
 SELECT m.body INTO selected_body FROM runnit_private.rival_messages m
  WHERE m.lo=lower_id AND m.hi=upper_id AND m.revision=p_revision
   AND m.sender_id=p_rival_id AND m.client_id=p_message_id;
 IF NOT FOUND THEN RETURN false; END IF;

 -- Keep the existing block transition and its purge trigger authoritative.
 -- Any failure after invoking it must abort both operations. Never include
 -- report content, raw backend diagnostics or user identifiers in errors.
 BEGIN
  IF (public.rival_contacts(actor,'block',p_rival_id,p_revision)->>'ok') IS DISTINCT FROM 'true'
  THEN RAISE EXCEPTION 'Stop failed'; END IF;
  SELECT CASE WHEN actor=lower_id THEN c.revision_lo ELSE c.revision_hi END INTO stopped_version
   FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id AND NOT c.accepted
    AND (CASE WHEN actor=lower_id THEN c.stopped_lo ELSE c.stopped_hi END);
  IF stopped_version IS NULL OR EXISTS(SELECT FROM runnit_private.rival_messages m
    WHERE m.lo=lower_id AND m.hi=upper_id)
  THEN RAISE EXCEPTION 'Stop incomplete'; END IF;
  created:=clock_timestamp();
  INSERT INTO runnit_private.rival_reports
   (reporter_id,rival_id,revision,message_id,reason,evidence,stop_version,reported_at,expires_at)
   VALUES(actor,p_rival_id,p_revision,p_message_id,p_reason,selected_body,stopped_version,
          created,created+days_to_keep*interval '24 hours');
  IF NOT FOUND OR runnit_private.rival_reporting_window() IS NULL THEN RAISE EXCEPTION 'Not saved'; END IF;
 EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'Report unavailable' USING ERRCODE='P0001';
 END;
 RETURN true;
END
$report$;
REVOKE ALL ON FUNCTION public.report_rival_message(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.report_rival_message(uuid,uuid,uuid,text) TO authenticated;
