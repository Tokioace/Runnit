-- Optional release candidate only. No migration or backfill. Run as one
-- reviewed READ COMMITTED transaction after beta_ranking_guard.sql,
-- regional_elo.sql, session_access_guard.sql and account_erasure_guard.sql.
SET LOCAL lock_timeout='5s';
LOCK TABLE public.users IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('runnit_private.beta_time_plausible(integer,integer,timestamptz,timestamptz)') IS NULL
 OR to_regprocedure('runnit_private.beta_eligible_pairs()') IS NULL
 OR to_regprocedure('runnit_private.beta_eligible_performances()') IS NULL
 OR to_regprocedure('runnit_private.beta_record_scores(integer)') IS NULL
 OR to_regprocedure('runnit_private.validate_ranking_scope(text,text,text)') IS NULL
 OR to_regclass('public.runner_ranking_regions') IS NULL
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.users'::regclass
   AND confrelid='auth.users'::regclass AND conname='runnit_profile_auth_identity_fk'
   AND contype='f' AND confdeltype='c' AND convalidated)
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
           AND proname IN ('list_runnit_sprint_page','list_runnit_record_page','runnit_podium_look'))
 THEN RAISE EXCEPTION 'Reviewed ranking and session contracts required'; END IF;
END
$guard$;

-- Frozen Creator slots: model, face, skin, hair, tint, build, top, legs,
-- shoes, accessory, accent, fabric. A consent snapshot contains indices only.
CREATE FUNCTION runnit_private.valid_podium_look(outfit jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $validate$
DECLARE sizes constant integer[]:=ARRAY[2,9,6,10,6,3,9,8,7,8,6,6];
BEGIN
 IF jsonb_typeof(outfit) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(outfit)<>cardinality(sizes) THEN RETURN false; END IF;
 FOR slot IN 1..cardinality(sizes) LOOP
  IF jsonb_typeof(outfit->(slot-1)) IS DISTINCT FROM 'number'
  OR (outfit->>(slot-1)) !~ '^[0-9]$' THEN RETURN false; END IF;
  IF (outfit->>(slot-1))::integer>=sizes[slot] THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END
$validate$;
REVOKE ALL ON FUNCTION runnit_private.valid_podium_look(jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Only an explicit share inserts a row. Never derive one from a profile,
-- a private duel, a membership or the leaderboard visibility preference.
CREATE TABLE runnit_private.podium_looks (
 user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
 look jsonb NOT NULL CHECK (runnit_private.valid_podium_look(look))
);
ALTER TABLE runnit_private.podium_looks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.podium_looks FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename='podium_looks')
 THEN RAISE EXCEPTION 'Podium consent must not be published'; END IF;
END
$privacy$;

-- Re-enabling rankings cannot restore an old snapshot.
CREATE FUNCTION runnit_private.withdraw_podium_look()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='pg_catalog'
AS $withdraw$
BEGIN
 DELETE FROM runnit_private.podium_looks WHERE user_id=OLD.id;
 RETURN NEW;
END
$withdraw$;
REVOKE ALL ON FUNCTION runnit_private.withdraw_podium_look() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER runnit_withdraw_podium_look AFTER UPDATE OF leaderboard_opt_in ON public.users
 FOR EACH ROW WHEN (NEW.leaderboard_opt_in IS NOT TRUE)
 EXECUTE FUNCTION runnit_private.withdraw_podium_look();

CREATE FUNCTION public.runnit_podium_look(p_user_id uuid,p_action text,p_look jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $owner$
DECLARE actor uuid:=auth.uid(); visible boolean; snapshot jsonb;
BEGIN
 IF actor IS NULL OR p_user_id IS DISTINCT FROM actor
 OR runnit_session_private.has_live_session() IS NOT TRUE
 OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('read','share','remove')
 OR (p_action='share')<>(p_look IS NOT NULL)
 THEN RAISE EXCEPTION 'Invalid podium action' USING ERRCODE='22023'; END IF;

 -- Serialize sharing and withdrawal on the same row as an opt-out or erasure.
 SELECT u.leaderboard_opt_in INTO visible FROM public.users u WHERE u.id=actor FOR UPDATE;
 IF NOT FOUND OR runnit_session_private.has_live_session() IS NOT TRUE
 THEN RAISE EXCEPTION 'Login required' USING ERRCODE='42501'; END IF;
 IF p_action='share' THEN
  IF visible IS NOT TRUE THEN RAISE EXCEPTION 'Ranking consent required' USING ERRCODE='42501'; END IF;
  IF NOT runnit_private.valid_podium_look(p_look)
  THEN RAISE EXCEPTION 'Invalid podium look' USING ERRCODE='22023'; END IF;
  INSERT INTO runnit_private.podium_looks(user_id,look) VALUES(actor,p_look)
   ON CONFLICT (user_id) DO UPDATE SET look=EXCLUDED.look RETURNING look INTO snapshot;
 ELSIF p_action='remove' THEN
  DELETE FROM runnit_private.podium_looks WHERE user_id=actor;
 ELSIF visible IS TRUE THEN
  SELECT p.look INTO snapshot FROM runnit_private.podium_looks p WHERE p.user_id=actor;
 END IF;
 RETURN jsonb_build_object('look',snapshot);
END
$owner$;
REVOKE ALL ON FUNCTION public.runnit_podium_look(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.runnit_podium_look(uuid,text,jsonb) TO authenticated;

-- Five-argument calls keep their 100-row window. Advertise the larger
-- window for clients that can validate it on long boards. Offsets remain
-- multiples of 100, including after a small first page.
-- The regional 'times' formula, with a contiguous window and no own-row
-- exception. Count, revision and page all use the same statement snapshot.
CREATE FUNCTION public.list_runnit_sprint_page(
 p_distance_m integer,p_scope text,p_country text,p_city text,p_offset integer,p_limit integer DEFAULT 100
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='pg_catalog'
AS $page$
BEGIN
 IF p_distance_m IS NULL OR p_distance_m NOT IN (50,60,100)
 OR p_offset IS NULL OR p_offset<0 OR p_offset%100<>0
 OR p_limit IS NULL OR p_limit NOT IN (100,1000)
 THEN RAISE EXCEPTION 'Invalid sprint page' USING ERRCODE='22023'; END IF;
 PERFORM runnit_private.validate_ranking_scope(p_scope,p_country,p_city);
 RETURN (
  WITH visible AS (
   SELECT s.player_id, s.races, s.wins, s.fastest,
          COALESCE(NULLIF(BTRIM(u.username),''),'Runner')::text AS nickname
   FROM runnit_private.beta_record_scores(p_distance_m) s
   JOIN public.users u ON u.id=s.player_id
   LEFT JOIN public.runner_ranking_regions region ON region.user_id=u.id
   WHERE u.leaderboard_opt_in IS TRUE AND s.fastest IS NOT NULL
    AND (p_scope='global' OR (region.country_code=p_country AND (p_scope='country' OR region.city_id=p_city)))
  ), ranked AS (
   SELECT row_number() OVER (ORDER BY v.fastest ASC NULLS LAST,
            v.races DESC,v.nickname ASC,v.player_id ASC) AS rank_position,
          v.player_id AS user_id,v.nickname AS username,v.fastest AS metric_value,
          v.races AS races_count,v.wins AS wins_count
   FROM visible v
  ), published AS (
   SELECT r.*,p.look FROM ranked r
   LEFT JOIN runnit_private.podium_looks p ON r.rank_position<=3 AND p.user_id=r.user_id
  )
  -- A change marker for pagination only. Hash only the public projection,
  -- including the three visible looks, never hidden consent or account data.
  SELECT jsonb_build_object(
   'total',count(*)::integer,'max_page_size',1000,
   'revision',md5(coalesce(string_agg(md5(to_jsonb(v)::text),'' ORDER BY v.rank_position),'')),
   'rows',coalesce(jsonb_agg(to_jsonb(v) ORDER BY v.rank_position)
    FILTER (WHERE v.rank_position>p_offset AND v.rank_position<=p_offset::bigint+p_limit),'[]'::jsonb)
  ) FROM published v
 );
END
$page$;
REVOKE ALL ON FUNCTION public.list_runnit_sprint_page(integer,text,text,text,integer,integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.list_runnit_sprint_page(integer,text,text,text,integer,integer) TO anon,authenticated;

-- Only fastest depends on the distance argument of beta_record_scores.
-- Match regional records at 50 m without restricting the races to 50 m.
-- The public projection and its revision never include a podium look.
CREATE FUNCTION public.list_runnit_record_page(
 p_metric text,p_scope text,p_country text,p_city text,p_offset integer,p_limit integer DEFAULT 100
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='pg_catalog'
AS $records$
BEGIN
 IF p_metric IS NULL OR p_metric NOT IN ('speed','acceleration','wins','streak','duels')
 OR p_offset IS NULL OR p_offset<0 OR p_offset%100<>0
 OR p_limit IS NULL OR p_limit NOT IN (100,1000)
 THEN RAISE EXCEPTION 'Invalid record page' USING ERRCODE='22023'; END IF;
 PERFORM runnit_private.validate_ranking_scope(p_scope,p_country,p_city);
 RETURN (
  WITH visible AS (
   SELECT s.player_id,s.races,s.wins,
          COALESCE(NULLIF(BTRIM(u.username),''),'Runner')::text AS nickname,
          CASE p_metric
           WHEN 'speed' THEN s.speed
           WHEN 'acceleration' THEN s.acceleration
           WHEN 'wins' THEN s.wins::double precision
           WHEN 'streak' THEN s.best_streak::double precision
           WHEN 'duels' THEN s.races::double precision
          END AS score
   FROM runnit_private.beta_record_scores(50) s
   JOIN public.users u ON u.id=s.player_id
   LEFT JOIN public.runner_ranking_regions region ON region.user_id=u.id
   WHERE u.leaderboard_opt_in IS TRUE
    AND (p_scope='global' OR (region.country_code=p_country AND (p_scope='country' OR region.city_id=p_city)))
  ), ranked AS (
   SELECT row_number() OVER (ORDER BY v.score DESC NULLS LAST,
            v.races DESC,v.nickname ASC,v.player_id ASC) AS rank_position,
          v.player_id AS user_id,v.nickname AS username,v.score AS metric_value,
          v.races AS races_count,v.wins AS wins_count
   FROM visible v WHERE v.score IS NOT NULL
  )
  SELECT jsonb_build_object(
   'total',count(*)::integer,'max_page_size',1000,
   'revision',md5(coalesce(string_agg(md5(to_jsonb(v)::text),'' ORDER BY v.rank_position),'')),
   'rows',coalesce(jsonb_agg(to_jsonb(v) ORDER BY v.rank_position)
    FILTER (WHERE v.rank_position>p_offset AND v.rank_position<=p_offset::bigint+p_limit),'[]'::jsonb)
  ) FROM ranked v
 );
END
$records$;
REVOKE ALL ON FUNCTION public.list_runnit_record_page(text,text,text,text,integer,integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.list_runnit_record_page(text,text,text,text,integer,integer) TO anon,authenticated;
