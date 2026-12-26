-- Additive candidate only. Install in one transaction after session_access_guard.
-- Planned paths are private. No publication, ranking, run or sensor records.
-- Keep only an opaque account-scoped key after deletion. A late retry must
-- never restore a deleted path. Account erasure removes even these keys.
CREATE TABLE runnit_private.course_keys (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  PRIMARY KEY (user_id,id)
);
ALTER TABLE runnit_private.course_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.course_keys FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.private_courses (
  user_id uuid NOT NULL,
  id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 64),
  points jsonb NOT NULL,
  meters double precision NOT NULL CHECK (meters BETWEEN 50 AND 50000),
  parent_id uuid CHECK (parent_id<>id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id,id),
  FOREIGN KEY (user_id,id) REFERENCES runnit_private.course_keys(user_id,id) ON DELETE CASCADE
);
CREATE INDEX private_courses_owner_recent_idx ON public.private_courses(user_id,created_at DESC,id);
ALTER TABLE public.private_courses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.private_courses FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.private_courses TO authenticated;
CREATE POLICY read_own_courses ON public.private_courses FOR SELECT TO authenticated
 USING (user_id=(SELECT auth.uid()) AND (SELECT runnit_session_private.has_live_session()));

-- Match footRoute.routeIssue and sprintGps.haversineMeters. Validate the
-- final geometry, not the smaller set of stops sent to the pedestrian router.
CREATE FUNCTION runnit_private.course_meters(path jsonb)
RETURNS double precision LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $length$
DECLARE
  point jsonb;
  lon double precision; lat double precision;
  prev_lon double precision; prev_lat double precision;
  h double precision; segment double precision;
  total double precision:=0;
BEGIN
  IF jsonb_typeof(path) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid course' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(path) NOT BETWEEN 2 AND 2048 OR octet_length(path::text)>262144 THEN
    RAISE EXCEPTION 'Invalid course size' USING ERRCODE='22023';
  END IF;
  FOR point IN SELECT value FROM jsonb_array_elements(path) LOOP
    IF jsonb_typeof(point)<>'array' THEN
      RAISE EXCEPTION 'Invalid point' USING ERRCODE='22023';
    END IF;
    IF jsonb_array_length(point)<>2 OR jsonb_typeof(point->0)<>'number' OR jsonb_typeof(point->1)<>'number'
       OR (point->0) NOT BETWEEN '-180'::jsonb AND '180'::jsonb
       OR (point->1) NOT BETWEEN '-85'::jsonb AND '85'::jsonb THEN
      RAISE EXCEPTION 'Invalid coordinate' USING ERRCODE='22023';
    END IF;
    lon:=(point->>0)::double precision;
    lat:=(point->>1)::double precision;
    IF prev_lon IS NOT NULL THEN
      h:=sin(radians(lat-prev_lat)/2)^2 +
         cos(radians(prev_lat))*cos(radians(lat))*sin(radians(lon-prev_lon)/2)^2;
      segment:=12742000*asin(least(1,sqrt(h)));
      IF segment<2 THEN RAISE EXCEPTION 'Points too close' USING ERRCODE='22023'; END IF;
      total:=total+segment;
    END IF;
    prev_lon:=lon;
    prev_lat:=lat;
  END LOOP;
  IF total NOT BETWEEN 50 AND 50000 THEN
    RAISE EXCEPTION 'Invalid course length' USING ERRCODE='22023';
  END IF;
  RETURN total;
END
$length$;
REVOKE ALL ON FUNCTION runnit_private.course_meters(jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- Serialize only this account's private course mutations. A parent has to
-- exist when creating its child. Removing that parent later must neither
-- erase the child nor change its lineage or prevent its exact readback.
CREATE FUNCTION runnit_private.lock_course_owner(p_user_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $owner$
BEGIN
  IF p_user_id IS NULL OR p_user_id IS DISTINCT FROM auth.uid()
     OR NOT runnit_session_private.has_live_session()
     OR current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:course:' || p_user_id::text,0));
  IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=(auth.jwt()->>'session_id')::uuid
                AND s.user_id=p_user_id AND (s.not_after IS NULL OR s.not_after>clock_timestamp())) THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
END
$owner$;
REVOKE ALL ON FUNCTION runnit_private.lock_course_owner(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.save_private_course(
  p_user_id uuid, p_id uuid, p_name text, p_points jsonb, p_parent_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $save$
DECLARE
  title text:=btrim(p_name);
  distance_m double precision;
BEGIN
  PERFORM runnit_private.lock_course_owner(p_user_id);
  IF p_id IS NULL OR p_id::text !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
     OR p_id IS NOT DISTINCT FROM p_parent_id OR title IS NULL OR title !~ '[^[:space:]]'
     OR char_length(p_name)>64 OR title ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Invalid course ID or title' USING ERRCODE='22023';
  END IF;
  distance_m:=runnit_private.course_meters(p_points);
  INSERT INTO runnit_private.course_keys(user_id,id) VALUES(p_user_id,p_id)
    ON CONFLICT (user_id,id) DO NOTHING;
  IF NOT FOUND THEN
    IF EXISTS(SELECT 1 FROM public.private_courses c
              WHERE c.user_id=p_user_id AND c.id=p_id AND c.name=title AND c.points=p_points
                AND c.parent_id IS NOT DISTINCT FROM p_parent_id) THEN
      RETURN p_id;
    END IF;
    RAISE EXCEPTION 'Course ID already used' USING ERRCODE='23505';
  END IF;
  IF p_parent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.private_courses c
      WHERE c.user_id=p_user_id AND c.id=p_parent_id) THEN
    RAISE EXCEPTION 'Parent unavailable' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.private_courses(user_id,id,name,points,meters,parent_id)
  VALUES(p_user_id,p_id,title,p_points,distance_m,p_parent_id);
  RETURN p_id;
END
$save$;
REVOKE ALL ON FUNCTION public.save_private_course(uuid,uuid,text,jsonb,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_private_course(uuid,uuid,text,jsonb,uuid) TO authenticated;

CREATE FUNCTION public.delete_private_course(p_user_id uuid, p_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $remove$
BEGIN
  PERFORM runnit_private.lock_course_owner(p_user_id);
  DELETE FROM public.private_courses WHERE user_id=p_user_id AND id=p_id;
  RETURN FOUND;
END
$remove$;
REVOKE ALL ON FUNCTION public.delete_private_course(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_private_course(uuid,uuid) TO authenticated;
