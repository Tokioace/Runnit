-- Isolated candidate after rival_crews.sql and rival_reports.sql. Install
-- atomically under READ COMMITTED with ON_ERROR_STOP. Crew moderation has
-- its own explicit approval, evidence and purge cadence. Initially closed.
SET LOCAL lock_timeout='5s';
LOCK TABLE runnit_private.rival_contacts,runnit_private.rival_crews,
 runnit_private.rival_crew_guests IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR NOT has_any_column_privilege(current_user,'auth.sessions','UPDATE')
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR to_regprocedure('public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)') IS NULL
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rival_crews')<>1
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='report_rival_crew')
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='runnit_private.rival_contacts'::regclass
    AND tgname='rival_crews_contact_changed' AND tgenabled IN ('O','A')
    AND tgfoid='runnit_private.retire_crew_pair()'::regprocedure)
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='runnit_private.rival_crew_guests'::regclass
    AND tgname='rotate_crew_revision' AND tgenabled IN ('O','A')
    AND tgfoid='runnit_private.rotate_crew_revision()'::regprocedure)
 THEN RAISE EXCEPTION 'Reviewed crew and contact contracts required'; END IF;
END
$guard$;

-- Reuse the policy constraints, never the chat approval or cleanup timestamp.
CREATE TABLE runnit_private.rival_crew_report_policy
 (LIKE runnit_private.rival_report_policy INCLUDING ALL);
INSERT INTO runnit_private.rival_crew_report_policy DEFAULT VALUES;
-- Retain the single reported title across a crew disband, never a roster.
-- Erasing either account deletes the evidence independently of retention.
CREATE TABLE runnit_private.rival_crew_reports (
 reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 crew_id uuid NOT NULL,
 revision uuid NOT NULL,
 reason text NOT NULL CHECK (reason IN ('spam','abuse','threat','other')),
 evidence text NOT NULL CHECK (runnit_private.crew_title_valid(evidence)),
 reported_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(reporter_id,crew_id,revision),
 CHECK (reporter_id<>owner_id AND expires_at>reported_at AND expires_at<=reported_at+interval '720 hours')
);
CREATE INDEX rival_crew_reports_owner ON runnit_private.rival_crew_reports(owner_id);
CREATE INDEX rival_crew_reports_expiry ON runnit_private.rival_crew_reports(expires_at);
ALTER TABLE runnit_private.rival_crew_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.rival_crew_report_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.rival_crew_reports,runnit_private.rival_crew_report_policy
 FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private'
    AND tablename IN ('rival_crew_report_policy','rival_crew_reports','rival_crews','rival_crew_guests'))
 THEN RAISE EXCEPTION 'Crew evidence must stay private'; END IF;
END
$privacy$;

CREATE FUNCTION runnit_private.purge_expired_rival_crew_reports()
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $purge$
DECLARE cutoff timestamptz; removed bigint;
BEGIN
 IF current_user<>'postgres' THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM runnit_private.rival_crew_report_policy WHERE singleton FOR UPDATE;
 cutoff:=clock_timestamp();
 DELETE FROM runnit_private.rival_crew_reports WHERE expires_at<=cutoff;
 GET DIAGNOSTICS removed=ROW_COUNT;
 IF EXISTS(SELECT FROM runnit_private.rival_crew_reports WHERE expires_at<=cutoff)
 THEN RAISE EXCEPTION 'Incomplete crew evidence cleanup'; END IF;
 UPDATE runnit_private.rival_crew_report_policy SET cleaned_at=cutoff WHERE singleton;
 RETURN removed;
END
$purge$;
REVOKE ALL ON FUNCTION runnit_private.purge_expired_rival_crew_reports() FROM PUBLIC,anon,authenticated,service_role;

-- Take the policy lock before participant locks. A fresh cleanup is necessary
-- but insufficient if a case has since expired or either endpoint is broken.
CREATE FUNCTION runnit_private.crew_reporting_window()
RETURNS smallint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $window$
DECLARE policy runnit_private.rival_crew_report_policy; checked_at timestamptz;
BEGIN
 SELECT * INTO policy FROM runnit_private.rival_crew_report_policy WHERE singleton FOR SHARE;
 checked_at:=clock_timestamp();
 IF policy.enabled IS NOT TRUE OR policy.approved_until IS NULL OR policy.approved_until<=checked_at
 OR policy.cleaned_at IS NULL OR policy.cleaned_at>checked_at OR policy.cleaned_at<=checked_at-interval '1 hour'
 OR EXISTS(SELECT FROM runnit_private.rival_crew_reports WHERE expires_at<=checked_at)
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('runnit_private.purge_expired_rival_crew_reports()')
    AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.provolatile='v'
    AND p.prorettype='bigint'::regtype AND 'search_path=pg_catalog'=ANY(p.proconfig)
    AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
    AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.report_rival_crew(uuid,uuid,uuid,text)')
    AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='v'
    AND p.prokind='f' AND NOT p.proretset AND p.prorettype='boolean'::regtype
    AND p.proargnames=ARRAY['p_user_id','p_crew_id','p_revision','p_reason']
    AND 'search_path=pg_catalog'=ANY(p.proconfig)
    AND has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
    AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 THEN RETURN NULL; END IF;
 RETURN policy.retention_days;
END
$window$;
REVOKE ALL ON FUNCTION runnit_private.crew_reporting_window() FROM PUBLIC,anon,authenticated,service_role;

-- Only the wrapper can execute the original roster logic. Always project
-- every returned group, including those unrelated to the requested mutation.
ALTER FUNCTION public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid) SET SCHEMA runnit_private;
REVOKE ALL ON FUNCTION runnit_private.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.rival_crews(p_user_id uuid,p_action text,p_crew_id uuid,p_revision uuid,
 p_title text,p_peer_id uuid,p_version uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $gated$
DECLARE denied constant jsonb:='{"ok":false}'; result jsonb; enabled boolean;
BEGIN
 IF auth.uid() IS DISTINCT FROM p_user_id OR runnit_session_private.has_live_session() IS DISTINCT FROM true
 OR current_setting('transaction_isolation')<>'read committed' THEN RETURN denied; END IF;
 enabled:=runnit_private.crew_reporting_window() IS NOT NULL;
 result:=runnit_private.rival_crews(p_user_id,p_action,p_crew_id,p_revision,p_title,p_peer_id,p_version);
 IF result->>'ok' IS DISTINCT FROM 'true' THEN RETURN denied; END IF;
 enabled:=enabled AND runnit_private.crew_reporting_window() IS NOT NULL;
 SELECT jsonb_build_object('ok',true,'crews',coalesce(jsonb_agg(
   CASE item->>'role' WHEN 'owner' THEN item
    WHEN 'member' THEN item||jsonb_build_object('can_report',enabled,
      'title',CASE WHEN enabled THEN item->>'title' ELSE 'Private Crew' END)
    ELSE item||jsonb_build_object('title','Private Crew') END ORDER BY ordinal),'[]'::jsonb))
  INTO result FROM jsonb_array_elements(result->'crews') WITH ORDINALITY AS listed(item,ordinal);
 IF NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
     AND s.user_id=p_user_id AND (s.not_after IS NULL OR s.not_after>clock_timestamp()))
 OR (enabled AND runnit_private.crew_reporting_window() IS NULL)
 THEN RAISE EXCEPTION 'Window closed' USING ERRCODE='P0216'; END IF;
 RETURN result;
EXCEPTION WHEN SQLSTATE 'P0216' THEN RETURN denied;
END
$gated$;
REVOKE ALL ON FUNCTION public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid) TO authenticated;

CREATE FUNCTION public.report_rival_crew(p_user_id uuid,p_crew_id uuid,p_revision uuid,p_reason text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $report$
DECLARE actor uuid:=auth.uid(); leader uuid; people uuid[]; account uuid; profiles integer;
 contact_version uuid; selected_title text; days_to_keep smallint; deadline timestamptz; created timestamptz;
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor OR p_crew_id IS NULL OR p_revision IS NULL
 OR p_reason IS NULL OR p_reason NOT IN ('spam','abuse','threat','other')
 OR current_setting('transaction_isolation')<>'read committed'
 OR runnit_session_private.has_live_session() IS DISTINCT FROM true
 THEN RETURN false; END IF;
 days_to_keep:=runnit_private.crew_reporting_window();
 IF days_to_keep IS NULL THEN RETURN false; END IF;
 -- Never lock a guessed crew. Consent and the exact roster are rechecked
 -- after waiting in the same global order as the original membership RPC.
 SELECT c.owner_id,ARRAY(SELECT r.user_id FROM runnit_private.rival_crew_roster r WHERE r.crew_id=c.id)
 INTO leader,people FROM runnit_private.rival_crews c
 JOIN runnit_private.rival_crew_guests g ON g.crew_id=c.id AND g.user_id=actor AND g.joined
 WHERE c.id=p_crew_id AND c.revision=p_revision;
 IF NOT FOUND OR leader=actor OR cardinality(people) NOT BETWEEN 2 AND 12 THEN RETURN false; END IF;
 FOR account IN SELECT id FROM unnest(people) participant(id) ORDER BY id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||account::text,0));
 END LOOP;
 PERFORM u.id FROM public.users u WHERE u.id=ANY(people) ORDER BY u.id FOR KEY SHARE;
 GET DIAGNOSTICS profiles=ROW_COUNT;
 IF profiles<>cardinality(people) THEN RETURN false; END IF;
 SELECT c.revision_lo INTO contact_version FROM runnit_private.rival_contacts c
 WHERE c.lo=least(actor,leader) AND c.hi=greatest(actor,leader) AND c.accepted
  AND NOT c.stopped_lo AND NOT c.stopped_hi AND c.revision_lo=c.revision_hi FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM runnit_private.rival_crews c
  WHERE c.id=p_crew_id AND c.revision=p_revision AND c.owner_id=leader FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT s.not_after INTO deadline FROM auth.sessions s
  WHERE s.id=(auth.jwt()->>'session_id')::uuid AND s.user_id=actor FOR SHARE;
 IF NOT FOUND OR deadline<=clock_timestamp() THEN RETURN false; END IF;
 -- Reuse the actual member view. The caller cannot supply a title, a
 -- different author, the roster, or a substitute contact revision.
 SELECT item->>'title' INTO selected_title FROM jsonb_array_elements(
  public.rival_crews(actor,'list',NULL,NULL,NULL,NULL,NULL)->'crews') listed(item)
 WHERE item->>'id'=p_crew_id::text AND item->>'revision'=p_revision::text
 AND item->>'role'='member' AND item->'can_report'='true'::jsonb;
 IF selected_title IS NULL THEN RETURN false; END IF;
 IF public.rival_contacts(actor,'block',leader,contact_version)->>'ok' IS DISTINCT FROM 'true'
 OR deadline<=clock_timestamp() THEN RAISE EXCEPTION 'Stop failed'; END IF;
 IF NOT EXISTS(SELECT FROM runnit_private.rival_contacts c WHERE c.lo=least(actor,leader)
    AND c.hi=greatest(actor,leader) AND NOT c.accepted
    AND (CASE WHEN actor=c.lo THEN c.stopped_lo ELSE c.stopped_hi END))
 OR EXISTS(SELECT FROM runnit_private.rival_crew_roster a JOIN runnit_private.rival_crew_roster b USING(crew_id)
    WHERE a.user_id=actor AND b.user_id=leader)
 OR EXISTS(SELECT FROM runnit_private.rival_messages m WHERE m.lo=least(actor,leader) AND m.hi=greatest(actor,leader))
 THEN RAISE EXCEPTION 'Incomplete stop'; END IF;
 created:=clock_timestamp();
 INSERT INTO runnit_private.rival_crew_reports(reporter_id,owner_id,crew_id,revision,reason,evidence,reported_at,expires_at)
 VALUES(actor,leader,p_crew_id,p_revision,p_reason,selected_title,created,created+days_to_keep*interval '24 hours');
 IF NOT FOUND OR runnit_private.crew_reporting_window() IS NULL
 OR NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
    AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>clock_timestamp()))
 THEN RAISE EXCEPTION 'Evidence unavailable'; END IF;
 RETURN true;
-- Roll back both the stop and its dependent purges on any failure. Suppress
-- private diagnostics. A replay cannot act on a later relationship.
EXCEPTION WHEN OTHERS THEN RETURN false;
END
$report$;
REVOKE ALL ON FUNCTION public.report_rival_crew(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.report_rival_crew(uuid,uuid,uuid,text) TO authenticated;
