-- Staged only. Requires regional_elo.sql. Same eligibility and metrics as global records.
CREATE OR REPLACE FUNCTION public.list_beta_runnit_regional_records(
  p_metric text DEFAULT 'times',
  p_distance_m integer DEFAULT 50,
  p_limit integer DEFAULT 10,
  p_scope text DEFAULT 'global',
  p_country text DEFAULT NULL,
  p_city text DEFAULT NULL
)
RETURNS TABLE (
  rank_position bigint,
  user_id uuid,
  username text,
  metric_value double precision,
  races_count integer,
  wins_count integer
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = 'pg_catalog'
AS $func$
BEGIN
  IF p_metric IS NULL OR p_metric NOT IN
       ('times', 'speed', 'acceleration', 'wins', 'streak', 'duels') THEN
    RAISE EXCEPTION 'Invalid record metric' USING ERRCODE = '22023';
  END IF;
  IF p_distance_m IS NULL OR p_distance_m NOT IN (50, 75, 100) THEN
    RAISE EXCEPTION 'Invalid distance' USING ERRCODE = '22023';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid limit' USING ERRCODE = '22023';
  END IF;

  IF p_scope IS NULL OR p_scope NOT IN ('global','country','city')
    OR (p_scope='global' AND (p_country IS NOT NULL OR p_city IS NOT NULL))
    OR (p_scope<>'global' AND (p_country IS NULL OR p_country !~ '^[A-Z]{2}$'))
    OR (p_scope='country' AND p_city IS NOT NULL)
    OR (p_scope='city' AND (p_city IS NULL OR p_city !~ '^osm:[NWR]:[0-9]{1,18}$')) THEN
    RAISE EXCEPTION 'Invalid ranking region' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH visible AS (
    SELECT s.player_id, s.races, s.wins,
           s.best_streak AS best_streak,
           COALESCE(NULLIF(BTRIM(u.username), ''), 'Runner')::text AS nickname,
           CASE p_metric
             WHEN 'times' THEN s.fastest
             WHEN 'speed' THEN s.speed
             WHEN 'acceleration' THEN s.acceleration
             WHEN 'wins' THEN s.wins::double precision
             WHEN 'streak' THEN s.best_streak::double precision
             WHEN 'duels' THEN s.races::double precision
           END AS score
    FROM runnit_private.beta_record_scores(p_distance_m) s
    JOIN public.users u ON u.id = s.player_id
    LEFT JOIN public.runner_ranking_regions region ON region.user_id=u.id
    WHERE u.leaderboard_opt_in IS TRUE
      AND (p_scope='global' OR (region.country_code=p_country AND (p_scope='country' OR region.city_id=p_city)))
  )
  , ranked AS (
  SELECT ROW_NUMBER() OVER (
           ORDER BY
             CASE WHEN p_metric = 'times' THEN v.score ELSE NULL END ASC NULLS LAST,
             CASE WHEN p_metric <> 'times' THEN v.score ELSE NULL END DESC NULLS LAST,
             v.races DESC, v.nickname ASC, v.player_id ASC
         )::bigint AS pos,
         v.player_id, v.nickname, v.score, v.races, v.wins
  FROM visible v
  WHERE v.score IS NOT NULL
  )
  SELECT r.pos,r.player_id,r.nickname,r.score,r.races,r.wins FROM ranked r
  WHERE r.pos<=p_limit OR r.player_id=auth.uid()
  ORDER BY r.pos;
END;
$func$;

REVOKE ALL ON FUNCTION public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)
  TO anon, authenticated;
