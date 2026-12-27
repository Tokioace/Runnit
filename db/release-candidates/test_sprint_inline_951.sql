-- Isolated restore probe only. Verbatim Git source from
-- 26f8e91fb0ccf81095501cf7af7ef8f83ef7a227, db/release-candidates/
-- session_access_guard.sql, beta_ranking_guard.sql, regional_records.sql,
-- beta_elo.sql and regional_elo.sql.
-- Keep the existing RPC signatures, owners and grants. The unmodified input
-- probe and upgrade must both match all nine original SHA-256 values.
DO $historical$
DECLARE item record; ddl text;
BEGIN
 IF current_database()<>'runnit_951_source' OR current_user<>'postgres'
 OR current_setting('test.seed_951',true) IS DISTINCT FROM current_database()
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM public.duels)<>1
 THEN RAISE EXCEPTION 'Isolated 951 source required'; END IF;
 FOR item IN SELECT * FROM (VALUES
 ('public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',$submit_duel_result$
DECLARE
  v_duel public.duels;
  v_result public.duel_results;
  v_actor uuid := auth.uid();
  v_elapsed_ms numeric;
  v_diagnostics jsonb := '{}'::jsonb;
BEGIN
  IF NOT runnit_session_private.has_live_session() THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
  -- The row lock serializes both finish submissions, eliminating a race
  -- where each phone inserts but neither observes the other's transaction.
  SELECT * INTO v_duel FROM public.duels
  WHERE id = p_duel_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Duel not found' USING ERRCODE='P0002';
  END IF;
  IF v_actor IS DISTINCT FROM v_duel.host_user_id
     AND v_actor IS DISTINCT FROM v_duel.challenger_user_id THEN
    RAISE EXCEPTION 'Not a duel participant' USING ERRCODE='42501';
  END IF;

  -- A retry after losing connection should never duplicate or overwrite
  -- a participant's original result, even when the duel is now completed.
  SELECT * INTO v_result FROM public.duel_results
   WHERE duel_id=p_duel_id AND user_id=v_actor;
  IF FOUND THEN RETURN v_result; END IF;

  IF v_duel.status IS DISTINCT FROM 'matched'
     OR v_duel.start_at IS NULL
     OR v_duel.start_at > statement_timestamp()
     OR v_duel.challenger_user_id IS NULL THEN
    RAISE EXCEPTION 'Duel has not started or is no longer active'
      USING ERRCODE='23514';
  END IF;
  -- Server-owned target and clock. These intentionally generous bounds reject
  -- impossible claims; they do not verify athletic authenticity.
  IF v_duel.target_distance_m IS NULL
     OR v_duel.target_distance_m NOT IN (50,75,100) THEN
    RAISE EXCEPTION 'Invalid race distance' USING ERRCODE='23514';
  END IF;
  v_elapsed_ms := EXTRACT(EPOCH FROM (statement_timestamp() - v_duel.start_at)) * 1000;
  IF p_time_ms IS NULL
     OR p_time_ms < CEIL(v_duel.target_distance_m * 1000.0 / 15)
     OR p_time_ms > v_elapsed_ms + 2000 THEN
    RAISE EXCEPTION 'Invalid race time' USING ERRCODE='23514';
  END IF;

  -- Ignore invalid optional sensor data rather than punishing a runner for
  -- sensor dropout. PostgreSQL NaN and infinities fail these finite bounds.
  IF p_steps_count IS NOT NULL AND p_steps_count NOT BETWEEN 0 AND 10000 THEN
    p_steps_count := NULL;
  END IF;
  IF p_step_length_m_avg IS NOT NULL AND p_step_length_m_avg NOT BETWEEN 0 AND 10 THEN
    p_step_length_m_avg := NULL;
  END IF;
  IF p_steps_count IS NULL OR p_steps_count = 0 THEN
    p_step_length_m_avg := NULL;
  END IF;
  IF p_max_speed_mps IS NOT NULL AND p_max_speed_mps NOT BETWEEN 0 AND 15 THEN
    p_max_speed_mps := NULL;
  END IF;
  IF p_max_accel_mps2 IS NOT NULL AND p_max_accel_mps2 NOT BETWEEN 0 AND 60 THEN
    p_max_accel_mps2 := NULL;
  END IF;
  IF p_distance_m IS NOT NULL AND p_distance_m NOT BETWEEN 0 AND 1000 THEN
    p_distance_m := NULL;
  END IF;

  -- Store only small, typed, aggregate diagnostic fields, never arbitrary
  -- client JSON, location traces, tokens or client-declared verification.
  IF jsonb_typeof(p_metrics_json) = 'object' THEN
    SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      INTO v_diagnostics
    FROM jsonb_each(p_metrics_json) AS e
    WHERE (
      e.key = 'avgAccuracyM' AND jsonb_typeof(e.value) = 'number'
      AND e.value BETWEEN '0'::jsonb AND '1000'::jsonb
    ) OR (
      e.key IN ('samplesUsed','rejectedSamples','staleFixes')
      AND jsonb_typeof(e.value) = 'number'
      AND e.value BETWEEN '0'::jsonb AND '100000'::jsonb
    ) OR (
      e.key = 'motionCoverage' AND jsonb_typeof(e.value) = 'number'
      AND e.value BETWEEN '0'::jsonb AND '1'::jsonb
    ) OR (
      e.key IN ('motionSamples','motionGapCount') AND jsonb_typeof(e.value) = 'number'
      AND e.value BETWEEN '0'::jsonb AND '30000'::jsonb
    ) OR (
      e.key = 'sprintCadenceSpm' AND jsonb_typeof(e.value) = 'number'
      AND e.value BETWEEN '140'::jsonb AND '300'::jsonb
    ) OR (
      e.key = 'motionEvidence' AND e.value IN ('"consistent"'::jsonb, '"uncertain"'::jsonb, '"incomplete"'::jsonb)
    ) OR (
      e.key = 'usedPrestartFix' AND jsonb_typeof(e.value) = 'boolean'
    ) OR (
      e.key = 'measurement' AND e.value = '"gps-displacement-v1"'::jsonb
    );
  END IF;
  v_diagnostics := v_diagnostics || '{"verification":"unverified"}'::jsonb;

  INSERT INTO public.duel_results (
    duel_id, user_id, time_ms, steps_count, step_length_m_avg,
    max_speed_mps, max_accel_mps2, distance_m, metrics_json
  ) VALUES (
    p_duel_id, v_actor, p_time_ms, p_steps_count, p_step_length_m_avg,
    p_max_speed_mps, p_max_accel_mps2, p_distance_m, v_diagnostics
  ) RETURNING * INTO v_result;

  IF EXISTS (
    SELECT 1 FROM public.duel_results
    WHERE duel_id=p_duel_id AND user_id=v_duel.host_user_id
  ) AND EXISTS (
    SELECT 1 FROM public.duel_results
    WHERE duel_id=p_duel_id AND user_id=v_duel.challenger_user_id
  ) THEN
    UPDATE public.duels
       SET status='completed'
     WHERE id=p_duel_id AND status='matched';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Duel completion not confirmed'
        USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN v_result;
END;
$submit_duel_result$),
 ('public.list_beta_duel_leaderboard(integer,integer)',$list_beta_duel_leaderboard$
BEGIN
  IF p_target_distance_m IS NOT NULL
      AND p_target_distance_m NOT IN (50,75,100) THEN
    RAISE EXCEPTION 'Invalid ranking distance' USING ERRCODE='22023';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  WITH paired AS (
    SELECT d.id
    FROM public.duels AS d
    JOIN public.duel_results AS host_r
      ON host_r.duel_id=d.id AND host_r.user_id=d.host_user_id
    JOIN public.duel_results AS guest_r
      ON guest_r.duel_id=d.id AND guest_r.user_id=d.challenger_user_id
    WHERE d.status='completed'
      AND d.host_user_id IS NOT NULL AND d.challenger_user_id IS NOT NULL
      AND d.host_user_id<>d.challenger_user_id
      AND d.target_distance_m IN (50,75,100)
      AND d.start_at IS NOT NULL
      AND host_r.created_at >= d.start_at
      AND guest_r.created_at >= d.start_at
      AND host_r.time_ms >= CEIL(d.target_distance_m * 1000.0 / 15)
      AND guest_r.time_ms >= CEIL(d.target_distance_m * 1000.0 / 15)
      AND host_r.time_ms <= EXTRACT(EPOCH FROM (host_r.created_at - d.start_at)) * 1000 + 2000
      AND guest_r.time_ms <= EXTRACT(EPOCH FROM (guest_r.created_at - d.start_at)) * 1000 + 2000
      AND (p_target_distance_m IS NULL OR d.target_distance_m=p_target_distance_m)
      AND (SELECT count(*) FROM public.duel_results all_r WHERE all_r.duel_id=d.id)=2
  ),
  performances AS (
    SELECT own.user_id,own.duel_id,own.time_ms,
           CASE WHEN own.time_ms<other.time_ms THEN 1 ELSE 0 END AS win
    FROM paired p
    JOIN public.duel_results own ON own.duel_id=p.id
    JOIN public.duel_results other ON other.duel_id=p.id AND other.user_id<>own.user_id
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
$list_beta_duel_leaderboard$),
 ('public.list_beta_runnit_records(text,integer,integer)',$list_beta_runnit_records$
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

  RETURN QUERY
  WITH race_rows AS (
    SELECT d.id AS duel_id,
           d.created_at AS played_at,
           d.target_distance_m AS race_distance,
           own.user_id AS player_id,
           own.time_ms,
           own.max_speed_mps,
           own.max_accel_mps2,
           CASE WHEN own.time_ms < rival.time_ms THEN 1 ELSE 0 END AS win
    FROM public.duels d
    JOIN public.duel_results own
      ON own.duel_id = d.id
      AND own.user_id IN (d.host_user_id, d.challenger_user_id)
    JOIN public.duel_results rival
      ON rival.duel_id = d.id AND rival.user_id <> own.user_id
      AND rival.user_id IN (d.host_user_id, d.challenger_user_id)
    WHERE d.status = 'completed'
      AND d.host_user_id IS NOT NULL
      AND d.challenger_user_id IS NOT NULL
      AND d.host_user_id <> d.challenger_user_id
      AND d.target_distance_m IN (50,75,100)
      AND d.start_at IS NOT NULL
      AND own.created_at >= d.start_at
      AND rival.created_at >= d.start_at
      AND own.time_ms >= CEIL(d.target_distance_m * 1000.0 / 15)
      AND rival.time_ms >= CEIL(d.target_distance_m * 1000.0 / 15)
      AND own.time_ms <= EXTRACT(EPOCH FROM (own.created_at - d.start_at)) * 1000 + 2000
      AND rival.time_ms <= EXTRACT(EPOCH FROM (rival.created_at - d.start_at)) * 1000 + 2000
      AND (SELECT COUNT(*) FROM public.duel_results total
           WHERE total.duel_id = d.id) = 2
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
  ),
  visible AS (
    SELECT s.player_id, s.races, s.wins,
           COALESCE(st.best_streak, 0) AS best_streak,
           COALESCE(NULLIF(BTRIM(u.username), ''), 'Runner')::text AS nickname,
           CASE p_metric
             WHEN 'times' THEN s.fastest
             WHEN 'speed' THEN s.speed
             WHEN 'acceleration' THEN s.acceleration
             WHEN 'wins' THEN s.wins::double precision
             WHEN 'streak' THEN COALESCE(st.best_streak, 0)::double precision
             WHEN 'duels' THEN s.races::double precision
           END AS score
    FROM scores s
    JOIN public.users u ON u.id = s.player_id
    LEFT JOIN streaks st ON st.player_id = s.player_id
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
$list_beta_runnit_records$),
 ('public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)',$list_beta_runnit_regional_records$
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
  WITH race_rows AS (
    SELECT d.id AS duel_id,
           d.created_at AS played_at,
           d.target_distance_m AS race_distance,
           own.user_id AS player_id,
           own.time_ms,
           own.max_speed_mps,
           own.max_accel_mps2,
           CASE WHEN own.time_ms < rival.time_ms THEN 1 ELSE 0 END AS win
    FROM public.duels d
    JOIN public.duel_results own
      ON own.duel_id = d.id
      AND own.user_id IN (d.host_user_id, d.challenger_user_id)
    JOIN public.duel_results rival
      ON rival.duel_id = d.id AND rival.user_id <> own.user_id
      AND rival.user_id IN (d.host_user_id, d.challenger_user_id)
    WHERE d.status = 'completed'
      AND d.host_user_id IS NOT NULL
      AND d.challenger_user_id IS NOT NULL
      AND d.host_user_id <> d.challenger_user_id
      AND d.target_distance_m IN (50,75,100)
      AND d.start_at IS NOT NULL
      AND own.created_at >= d.start_at
      AND rival.created_at >= d.start_at
      AND own.time_ms >= CEIL(d.target_distance_m * 1000.0 / 15)
      AND rival.time_ms >= CEIL(d.target_distance_m * 1000.0 / 15)
      AND own.time_ms <= EXTRACT(EPOCH FROM (own.created_at - d.start_at)) * 1000 + 2000
      AND rival.time_ms <= EXTRACT(EPOCH FROM (rival.created_at - d.start_at)) * 1000 + 2000
      AND (SELECT COUNT(*) FROM public.duel_results total
           WHERE total.duel_id = d.id) = 2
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
  ),
  visible AS (
    SELECT s.player_id, s.races, s.wins,
           COALESCE(st.best_streak, 0) AS best_streak,
           COALESCE(NULLIF(BTRIM(u.username), ''), 'Runner')::text AS nickname,
           CASE p_metric
             WHEN 'times' THEN s.fastest
             WHEN 'speed' THEN s.speed
             WHEN 'acceleration' THEN s.acceleration
             WHEN 'wins' THEN s.wins::double precision
             WHEN 'streak' THEN COALESCE(st.best_streak, 0)::double precision
             WHEN 'duels' THEN s.races::double precision
           END AS score
    FROM scores s
    JOIN public.users u ON u.id = s.player_id
    LEFT JOIN streaks st ON st.player_id = s.player_id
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
$list_beta_runnit_regional_records$),
 ('public.list_beta_runnit_elo(integer)',$list_beta_runnit_elo$
DECLARE
  game record;
  ratings jsonb := '{}'::jsonb;
  counts jsonb := '{}'::jsonb;
  wins jsonb := '{}'::jsonb;
  upsets jsonb := '{}'::jsonb;
  h text; g text;
  rh integer; rg integer; delta integer; actual double precision;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;
  FOR game IN
    SELECT d.host_user_id AS host_id,d.challenger_user_id AS guest_id,a.time_ms AS host_time,b.time_ms AS guest_time
    FROM public.duels d
    JOIN public.duel_results a ON a.duel_id=d.id AND a.user_id=d.host_user_id
    JOIN public.duel_results b ON b.duel_id=d.id AND b.user_id=d.challenger_user_id
    JOIN public.users uh ON uh.id=d.host_user_id
    JOIN public.users ug ON ug.id=d.challenger_user_id
    WHERE d.status='completed' AND d.host_user_id<>d.challenger_user_id
      AND d.target_distance_m IN (50,75,100) AND d.start_at IS NOT NULL
      AND a.created_at>=d.start_at AND b.created_at>=d.start_at
      AND a.time_ms>=ceil(d.target_distance_m*1000.0/15)
      AND b.time_ms>=ceil(d.target_distance_m*1000.0/15)
      AND a.time_ms<=extract(epoch from (a.created_at-d.start_at))*1000+2000
      AND b.time_ms<=extract(epoch from (b.created_at-d.start_at))*1000+2000
      AND (SELECT count(*) FROM public.duel_results x WHERE x.duel_id=d.id)=2
    ORDER BY greatest(a.created_at,b.created_at),d.id
  LOOP
    h:=game.host_id::text; g:=game.guest_id::text;
    rh:=coalesce((ratings->>h)::integer,1000); rg:=coalesce((ratings->>g)::integer,1000);
    actual:=CASE WHEN game.host_time<game.guest_time THEN 1 WHEN game.host_time>game.guest_time THEN 0 ELSE 0.5 END;
    delta:=round(32*(actual-1.0/(1.0+power(10.0::double precision,(rg::double precision-rh)/400.0))))::integer;
    ratings:=ratings||jsonb_build_object(h,rh+delta,g,rg-delta);
    counts:=counts||jsonb_build_object(h,coalesce((counts->>h)::integer,0)+1,g,coalesce((counts->>g)::integer,0)+1);
    wins:=wins||jsonb_build_object(h,coalesce((wins->>h)::integer,0)+CASE WHEN actual=1 THEN 1 ELSE 0 END,g,coalesce((wins->>g)::integer,0)+CASE WHEN actual=0 THEN 1 ELSE 0 END);
    upsets:=upsets||jsonb_build_object(h,coalesce((upsets->>h)::integer,0)+CASE WHEN actual=1 AND rh<rg THEN 1 ELSE 0 END,g,coalesce((upsets->>g)::integer,0)+CASE WHEN actual=0 AND rg<rh THEN 1 ELSE 0 END);
  END LOOP;
  RETURN QUERY WITH ranked AS (
    SELECT row_number() OVER (ORDER BY (r.value)::integer DESC,(counts->>r.key)::integer DESC,u.id) AS pos,
      u.id AS player_id,coalesce(nullif(btrim(u.username),''),'Runner') AS nickname,
      r.value::integer AS points,(counts->>r.key)::integer AS played,(wins->>r.key)::integer AS won,(upsets->>r.key)::integer AS upset
    FROM jsonb_each_text(ratings) r JOIN public.users u ON u.id=r.key::uuid
    WHERE u.leaderboard_opt_in IS TRUE
  )
  SELECT pos,player_id,nickname,points,played,won,upset FROM ranked
  WHERE pos<=p_limit OR player_id=auth.uid()
  ORDER BY pos;
END
$list_beta_runnit_elo$),
 ('public.list_beta_runnit_regional_elo(integer,text,text,text)',$list_beta_runnit_regional_elo$
DECLARE
  game record;
  ratings jsonb := '{}'::jsonb;
  counts jsonb := '{}'::jsonb;
  wins jsonb := '{}'::jsonb;
  upsets jsonb := '{}'::jsonb;
  h text; g text;
  rh integer; rg integer; delta integer; actual double precision;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;
  IF p_scope IS NULL OR p_scope NOT IN ('global','country','city')
    OR (p_scope='global' AND (p_country IS NOT NULL OR p_city IS NOT NULL))
    OR (p_scope<>'global' AND (p_country IS NULL OR p_country !~ '^[A-Z]{2}$'))
    OR (p_scope='country' AND p_city IS NOT NULL)
    OR (p_scope='city' AND (p_city IS NULL OR p_city !~ '^osm:[NWR]:[0-9]{1,18}$')) THEN
    RAISE EXCEPTION 'Invalid ranking region' USING ERRCODE='22023';
  END IF;
  FOR game IN
    SELECT d.host_user_id AS host_id,d.challenger_user_id AS guest_id,a.time_ms AS host_time,b.time_ms AS guest_time
    FROM public.duels d
    JOIN public.duel_results a ON a.duel_id=d.id AND a.user_id=d.host_user_id
    JOIN public.duel_results b ON b.duel_id=d.id AND b.user_id=d.challenger_user_id
    JOIN public.users uh ON uh.id=d.host_user_id
    JOIN public.users ug ON ug.id=d.challenger_user_id
    WHERE d.status='completed' AND d.host_user_id<>d.challenger_user_id
      AND d.target_distance_m IN (50,75,100) AND d.start_at IS NOT NULL
      AND a.created_at>=d.start_at AND b.created_at>=d.start_at
      AND a.time_ms>=ceil(d.target_distance_m*1000.0/15)
      AND b.time_ms>=ceil(d.target_distance_m*1000.0/15)
      AND a.time_ms<=extract(epoch from (a.created_at-d.start_at))*1000+2000
      AND b.time_ms<=extract(epoch from (b.created_at-d.start_at))*1000+2000
      AND (SELECT count(*) FROM public.duel_results x WHERE x.duel_id=d.id)=2
    ORDER BY greatest(a.created_at,b.created_at),d.id
  LOOP
    h:=game.host_id::text; g:=game.guest_id::text;
    rh:=coalesce((ratings->>h)::integer,1000); rg:=coalesce((ratings->>g)::integer,1000);
    actual:=CASE WHEN game.host_time<game.guest_time THEN 1 WHEN game.host_time>game.guest_time THEN 0 ELSE 0.5 END;
    delta:=round(32*(actual-1.0/(1.0+power(10.0::double precision,(rg::double precision-rh)/400.0))))::integer;
    ratings:=ratings||jsonb_build_object(h,rh+delta,g,rg-delta);
    counts:=counts||jsonb_build_object(h,coalesce((counts->>h)::integer,0)+1,g,coalesce((counts->>g)::integer,0)+1);
    wins:=wins||jsonb_build_object(h,coalesce((wins->>h)::integer,0)+CASE WHEN actual=1 THEN 1 ELSE 0 END,g,coalesce((wins->>g)::integer,0)+CASE WHEN actual=0 THEN 1 ELSE 0 END);
    upsets:=upsets||jsonb_build_object(h,coalesce((upsets->>h)::integer,0)+CASE WHEN actual=1 AND rh<rg THEN 1 ELSE 0 END,g,coalesce((upsets->>g)::integer,0)+CASE WHEN actual=0 AND rg<rh THEN 1 ELSE 0 END);
  END LOOP;
  RETURN QUERY WITH ranked AS (
    SELECT row_number() OVER (ORDER BY (r.value)::integer DESC,(counts->>r.key)::integer DESC,u.id) AS pos,
      u.id AS player_id,coalesce(nullif(btrim(u.username),''),'Runner') AS nickname,
      r.value::integer AS points,(counts->>r.key)::integer AS played,(wins->>r.key)::integer AS won,(upsets->>r.key)::integer AS upset
    FROM jsonb_each_text(ratings) r JOIN public.users u ON u.id=r.key::uuid
    LEFT JOIN public.runner_ranking_regions region ON region.user_id=u.id
    WHERE u.leaderboard_opt_in IS TRUE
      AND (p_scope='global' OR (region.country_code=p_country AND (p_scope='country' OR region.city_id=p_city)))
  )
  SELECT pos,player_id,nickname,points,played,won,upset FROM ranked
  WHERE pos<=p_limit OR player_id=auth.uid()
  ORDER BY pos;
END
$list_beta_runnit_regional_elo$)
 ) AS archive(signature,body) LOOP
   SELECT replace(pg_get_functiondef(p.oid),p.prosrc,item.body) INTO STRICT ddl
   FROM pg_proc p WHERE p.oid=item.signature::regprocedure;
   EXECUTE ddl;
 END LOOP;
 -- The source template installs the fresh-install batch reader. The
 -- pre-upgrade account recovers its pairs via the single-result RPC only.
 DROP FUNCTION public.get_duel_history_pairs(uuid[]);
 -- The 951 Elo routines above each evaluate the pair directly.
 DROP FUNCTION IF EXISTS runnit_private.replay_beta_elo();
END
$historical$;
