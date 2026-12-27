-- Isolated candidate only, after private_courses.sql and rival_contacts.sql.
-- Install atomically. There is no copy of a path, activity or sensor trace.
LOCK TABLE public.private_courses,runnit_private.rival_contacts IN ACCESS SHARE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR to_regprocedure('runnit_private.lock_course_owner(uuid)') IS NULL
 OR to_regprocedure('public.rival_contacts(uuid,text,uuid,uuid)') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='shared_courses')
 THEN RAISE EXCEPTION 'Reviewed private course, contact and session contracts required'; END IF;
END
$guard$;

-- Retire links permanently. A withdrawn link cannot be replayed or claimed
-- by another account. On erasure only the unlinked hash of a random ID remains.
CREATE TABLE runnit_private.shared_course_keys (
 digest bytea PRIMARY KEY CHECK (octet_length(digest)=32),
 owner_id uuid REFERENCES public.users(id) ON DELETE SET NULL
);
CREATE INDEX shared_course_keys_owner_idx ON runnit_private.shared_course_keys(owner_id)
 WHERE owner_id IS NOT NULL;
CREATE TABLE runnit_private.shared_courses (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL,
 course_id uuid NOT NULL,
 published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY (owner_id,course_id) REFERENCES public.private_courses(user_id,id) ON DELETE CASCADE,
 UNIQUE (owner_id,course_id),
 CHECK (id<>owner_id AND id<>course_id)
);
CREATE INDEX shared_courses_recent_idx ON runnit_private.shared_courses(published_at DESC,id);

-- Report the immutable version, so changing its public link cannot undo
-- the reporter's choice. Only a reference is held for internal review.
-- Removing the source or either account removes the report.
CREATE TABLE runnit_private.shared_course_reports (
 reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL,
 course_id uuid NOT NULL,
 reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (reporter_id,owner_id,course_id),
 FOREIGN KEY (owner_id,course_id) REFERENCES public.private_courses(user_id,id) ON DELETE CASCADE,
 CHECK (reporter_id<>owner_id)
);
CREATE INDEX shared_course_reports_version_idx ON runnit_private.shared_course_reports(owner_id,course_id);
ALTER TABLE runnit_private.shared_course_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.shared_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE runnit_private.shared_course_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.shared_course_keys,runnit_private.shared_courses,runnit_private.shared_course_reports
 FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE
    (schemaname='runnit_private' AND tablename IN ('shared_course_keys','shared_courses','shared_course_reports','course_keys','rival_contacts'))
    OR (schemaname='public' AND tablename='private_courses'))
 THEN RAISE EXCEPTION 'Course and moderation data must stay out of publications'; END IF;
END
$privacy$;

CREATE FUNCTION public.shared_courses(p_action text,p_id uuid DEFAULT NULL,p_course uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $shared$
DECLARE
 actor uuid:=auth.uid();
 denied constant jsonb:='{"ok":false,"items":[]}';
 entries jsonb:='[]';
 key_hash bytea:=sha256(uuid_send(p_id));
 target runnit_private.shared_courses;
BEGIN
 IF actor IS NULL OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 OR p_action IS NULL OR p_action NOT IN ('mine','publish','withdraw','list','get','report')
 OR (p_action='publish')<>(p_course IS NOT NULL)
 OR (p_action IN ('mine','list'))<>(p_id IS NULL)
 OR (p_id IS NOT NULL AND p_id::text !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$')
 THEN RETURN denied; END IF;

 IF p_action IN ('publish','withdraw','mine') THEN
  -- Share the same owner lock as private deletion and version creation.
  PERFORM runnit_private.lock_course_owner(actor);
 ELSE
  -- Contact changes in either direction acquire this same actor lock.
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||actor::text,0));
 END IF;

 IF p_action='publish' THEN
  IF p_id=actor OR EXISTS(SELECT FROM runnit_private.course_keys k WHERE k.user_id=actor AND k.id=p_id)
  OR NOT EXISTS(SELECT FROM public.private_courses c WHERE c.user_id=actor AND c.id=p_course)
  THEN RETURN denied; END IF;
  SELECT * INTO target FROM runnit_private.shared_courses s WHERE s.owner_id=actor AND s.course_id=p_course;
  IF FOUND THEN
   IF target.id<>p_id THEN RETURN denied; END IF;
  ELSE
   -- Atomic across accounts. A consumed key can never create another share.
   INSERT INTO runnit_private.shared_course_keys(digest,owner_id) VALUES(key_hash,actor)
    ON CONFLICT DO NOTHING;
   IF NOT FOUND THEN RETURN denied; END IF;
   INSERT INTO runnit_private.shared_courses(id,owner_id,course_id) VALUES(p_id,actor,p_course);
  END IF;
  entries:=jsonb_build_array(jsonb_build_object('id',p_id,'course_id',p_course));
 ELSIF p_action='withdraw' THEN
  IF NOT EXISTS(SELECT FROM runnit_private.shared_course_keys k WHERE k.digest=key_hash AND k.owner_id=actor)
  THEN RETURN denied; END IF;
  DELETE FROM runnit_private.shared_courses WHERE owner_id=actor AND id=p_id;
 ELSIF p_action='mine' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'course_id',s.course_id,'name',p.name)
   ORDER BY s.published_at DESC,s.id),'[]'::jsonb) INTO entries
  FROM runnit_private.shared_courses s JOIN public.private_courses p
   ON p.user_id=s.owner_id AND p.id=s.course_id WHERE s.owner_id=actor;
 ELSIF p_action='report' THEN
  -- A withdrawal cannot race this check and create a new report later.
  SELECT s.* INTO target FROM runnit_private.shared_courses s
  WHERE s.id=p_id AND s.owner_id<>actor
   AND NOT EXISTS(SELECT FROM runnit_private.rival_contacts c
     WHERE c.lo=least(actor,s.owner_id) AND c.hi=greatest(actor,s.owner_id) AND (c.stopped_lo OR c.stopped_hi))
  FOR KEY SHARE OF s;
  IF NOT FOUND THEN RETURN denied; END IF;
  INSERT INTO runnit_private.shared_course_reports(reporter_id,owner_id,course_id)
   VALUES(actor,target.owner_id,target.course_id) ON CONFLICT DO NOTHING;
 ELSE
  -- Apply visibility before the limit. Fetch only immutable planned geometry.
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',p.name,'points',p.points,'meters',p.meters)
   ORDER BY v.published_at DESC,v.id),'[]'::jsonb) INTO entries
  FROM (
   SELECT s.* FROM runnit_private.shared_courses s
   WHERE (p_action='list' OR s.id=p_id)
    AND NOT EXISTS(SELECT FROM runnit_private.rival_contacts c
      WHERE c.lo=least(actor,s.owner_id) AND c.hi=greatest(actor,s.owner_id) AND (c.stopped_lo OR c.stopped_hi))
    AND NOT EXISTS(SELECT FROM runnit_private.shared_course_reports r
      WHERE r.reporter_id=actor AND r.owner_id=s.owner_id AND r.course_id=s.course_id)
   ORDER BY s.published_at DESC,s.id LIMIT 50
  ) v JOIN public.private_courses p ON p.user_id=v.owner_id AND p.id=v.course_id;
  IF p_action='get' AND entries='[]'::jsonb THEN RETURN denied; END IF;
 END IF;

 -- Fresh read after lock waits. Raise to roll back any in-flight mutation.
 IF NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
    AND s.user_id=actor AND (s.not_after IS NULL OR s.not_after>clock_timestamp()))
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('ok',true,'items',entries);
END
$shared$;
REVOKE ALL ON FUNCTION public.shared_courses(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.shared_courses(text,uuid,uuid) TO authenticated;
