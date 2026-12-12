-- RELEASE CANDIDATE ONLY. Not an active migration.
-- Plausibility filters for existing opt-in Beta rankings, not verified records.
-- Both competitors must have plausible times. No result deletion or mutation.
-- Ignore client-supplied verification flags and motion diagnostics for eligibility.
-- Keep original RPC signatures and existing public opt-in access.

CREATE SCHEMA IF NOT EXISTS runnit_private;
REVOKE ALL ON SCHEMA runnit_private FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION runnit_private.beta_time_plausible(p_distance integer,p_time integer,p_start timestamptz,p_created timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = 'pg_catalog'
AS $time$
 SELECT p_created >= p_start
    AND p_time >= ceil(p_distance * 1000.0 / 15)
    AND p_time <= extract(epoch FROM (p_created - p_start)) * 1000 + 2000;
$time$;
REVOKE ALL ON FUNCTION runnit_private.beta_time_plausible(integer,integer,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;

-- Canonical paired-race eligibility for all Beta ranking consumers.
CREATE OR REPLACE FUNCTION runnit_private.beta_eligible_pairs()
RETURNS TABLE(duel_id uuid,host_id uuid,guest_id uuid,played_at timestamptz,race_distance integer,
 host_time integer,guest_time integer,host_created timestamptz,guest_created timestamptz,
 host_speed double precision,guest_speed double precision,host_accel double precision,guest_accel double precision)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = 'pg_catalog'
AS $eligible$
 SELECT d.id,d.host_user_id,d.challenger_user_id,d.created_at,d.target_distance_m,
 a.time_ms,b.time_ms,a.created_at,b.created_at,a.max_speed_mps,b.max_speed_mps,
 a.max_accel_mps2,b.max_accel_mps2 FROM public.duels d
 JOIN public.duel_results a ON a.duel_id=d.id AND a.user_id=d.host_user_id
 JOIN public.duel_results b ON b.duel_id=d.id AND b.user_id=d.challenger_user_id
 WHERE d.status='completed' AND d.host_user_id<>d.challenger_user_id
 AND d.target_distance_m IN (50,60,75,100) AND d.start_at IS NOT NULL
 AND runnit_private.beta_time_plausible(d.target_distance_m,a.time_ms,d.start_at,a.created_at)
 AND runnit_private.beta_time_plausible(d.target_distance_m,b.time_ms,d.start_at,b.created_at)
 AND (SELECT count(*) FROM public.duel_results x WHERE x.duel_id=d.id)=2;
$eligible$;
REVOKE ALL ON FUNCTION runnit_private.beta_eligible_pairs() FROM PUBLIC,anon,authenticated;

-- Retain the existing ID-only contract, now projected from the same pair source.
CREATE OR REPLACE FUNCTION runnit_private.beta_eligible_duels()
RETURNS TABLE(duel_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $ids$ SELECT p.duel_id FROM runnit_private.beta_eligible_pairs() p; $ids$;
-- Both record consumers reuse the same per-participant projection and win rule.
CREATE OR REPLACE FUNCTION runnit_private.beta_eligible_performances()
RETURNS TABLE(duel_id uuid,played_at timestamptz,race_distance integer,player_id uuid,
 time_ms integer,max_speed_mps double precision,max_accel_mps2 double precision,win integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $rows$
 SELECT p.duel_id,p.played_at,p.race_distance,r.player_id,r.time_ms,r.speed,r.accel,
 CASE WHEN r.time_ms<r.other_time THEN 1 ELSE 0 END
 FROM runnit_private.beta_eligible_pairs() p
 CROSS JOIN LATERAL (VALUES
 (p.host_id,p.host_time,p.guest_time,p.host_speed,p.host_accel),
 (p.guest_id,p.guest_time,p.host_time,p.guest_speed,p.guest_accel)
 ) r(player_id,time_ms,other_time,speed,accel);
$rows$;
REVOKE ALL ON FUNCTION runnit_private.beta_eligible_performances() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION runnit_private.beta_eligible_duels() FROM PUBLIC,anon,authenticated;

-- Make the voluntary public Beta ranking browseable in guest mode.
-- The function exposes ONLY players whose leaderboard_opt_in is TRUE.
CREATE OR REPLACE FUNCTION public.list_beta_duel_leaderboard(
  p_target_distance_m integer DEFAULT 50,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  rank_position bigint,
  user_id uuid,
  username text,
  best_time_ms integer,
  races_count integer,
  wins_count integer
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = 'pg_catalog'
AS $function$
BEGIN
  IF p_target_distance_m IS NOT NULL
      AND p_target_distance_m NOT IN (50,60,75,100) THEN
    RAISE EXCEPTION 'Invalid ranking distance' USING ERRCODE='22023';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  WITH performances AS (
    SELECT p.player_id AS user_id,p.duel_id,p.time_ms,p.win
    FROM runnit_private.beta_eligible_performances() p
    WHERE p_target_distance_m IS NULL OR p.race_distance=p_target_distance_m
  ),
  scores AS (
    SELECT u.id AS player_id, COALESCE(NULLIF(BTRIM(u.username),''),'Runner')::text AS name,
           MIN(p.time_ms)::integer AS fastest,
           COUNT(*)::integer AS race_total, SUM(p.win)::integer AS win_total
    FROM performances p JOIN public.users u ON u.id=p.user_id
    WHERE u.leaderboard_opt_in IS TRUE
    GROUP BY u.id,u.username
  )
  SELECT ROW_NUMBER() OVER (
      ORDER BY
        CASE WHEN p_target_distance_m IS NULL THEN s.win_total ELSE NULL END DESC NULLS LAST,
        CASE WHEN p_target_distance_m IS NOT NULL THEN s.fastest ELSE NULL END ASC NULLS LAST,
        s.race_total DESC, s.name ASC, s.player_id ASC
      )::bigint AS rank_position,
      s.player_id AS user_id, s.name AS username,
      CASE WHEN p_target_distance_m IS NULL THEN NULL ELSE s.fastest END AS best_time_ms,
      s.race_total AS races_count,s.win_total AS wins_count
  FROM scores s
  ORDER BY 1
  LIMIT p_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_beta_duel_leaderboard(integer,integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_beta_duel_leaderboard(integer,integer)
  TO authenticated, anon;


-- Historical LEGENDS visual concept, now calculated exclusively from paired,
-- completed real duels. Only explicitly opted-in players are visible.
-- No invented ratings, reaction times, records or regional data.
-- Shared private record aggregation; visibility and ranking remain in each RPC.
CREATE SCHEMA IF NOT EXISTS runnit_private;
REVOKE ALL ON SCHEMA runnit_private FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION runnit_private.beta_record_scores(p_distance_m integer)
RETURNS TABLE(player_id uuid,races integer,wins integer,fastest double precision,speed double precision,acceleration double precision,best_streak integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = 'pg_catalog'
AS $scores$
  WITH race_rows AS (
    SELECT * FROM runnit_private.beta_eligible_performances()
  ),
  grouped AS (
    SELECT r.player_id, r.win,
           SUM(CASE WHEN r.win = 0 THEN 1 ELSE 0 END) OVER (
             PARTITION BY r.player_id
             ORDER BY r.played_at, r.duel_id
             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
           ) AS broken_streaks
    FROM race_rows r
  ),
  streaks AS (
    SELECT player_id, MAX(run_length)::integer AS best_streak
    FROM (
      SELECT player_id, broken_streaks, COUNT(*) AS run_length
      FROM grouped WHERE win = 1
      GROUP BY player_id, broken_streaks
    ) measured
    GROUP BY player_id
  ),
  scores AS (
    SELECT r.player_id,
           COUNT(*)::integer AS races,
           SUM(r.win)::integer AS wins,
           MIN(r.time_ms) FILTER (WHERE r.race_distance = p_distance_m)::double precision AS fastest,
           MAX(r.max_speed_mps) FILTER (
              WHERE r.max_speed_mps > 0
                AND r.max_speed_mps <= 15
           ) AS speed,
           MAX(r.max_accel_mps2) FILTER (
              WHERE r.max_accel_mps2 > 0
                AND r.max_accel_mps2 <= 60
           ) AS acceleration
    FROM race_rows r
    GROUP BY r.player_id
  )
 SELECT s.player_id,s.races,s.wins,s.fastest,s.speed,s.acceleration,coalesce(st.best_streak,0)
 FROM scores s LEFT JOIN streaks st ON st.player_id=s.player_id;
$scores$;
REVOKE ALL ON FUNCTION runnit_private.beta_record_scores(integer) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.list_beta_runnit_records(
  p_metric text DEFAULT 'times',
  p_distance_m integer DEFAULT 50,
  p_limit integer DEFAULT 10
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
  IF p_distance_m IS NULL OR p_distance_m NOT IN (50, 60, 75, 100) THEN
    RAISE EXCEPTION 'Invalid distance' USING ERRCODE = '22023';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid limit' USING ERRCODE = '22023';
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
    WHERE u.leaderboard_opt_in IS TRUE
  )
  SELECT ROW_NUMBER() OVER (
           ORDER BY
             CASE WHEN p_metric = 'times' THEN v.score ELSE NULL END ASC NULLS LAST,
             CASE WHEN p_metric <> 'times' THEN v.score ELSE NULL END DESC NULLS LAST,
             v.races DESC, v.nickname ASC, v.player_id ASC
         )::bigint,
         v.player_id, v.nickname, v.score, v.races, v.wins
  FROM visible v
  WHERE v.score IS NOT NULL
  ORDER BY 1
  LIMIT p_limit;
END;
$func$;

REVOKE ALL ON FUNCTION public.list_beta_runnit_records(text,integer,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_beta_runnit_records(text,integer,integer)
  TO anon, authenticated;
