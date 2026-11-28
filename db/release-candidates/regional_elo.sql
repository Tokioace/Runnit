-- Staged only. Self-declared region, not verified residence. No coordinates.
CREATE TABLE public.runner_ranking_regions (
 user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
 country_code text NOT NULL CHECK(country_code ~ '^[A-Z]{2}$'),
 city_id text CHECK(city_id ~ '^osm:[NWR]:[0-9]{1,18}$'),
 city_name text CHECK(char_length(btrim(city_name)) BETWEEN 1 AND 160),
 CHECK ((city_id IS NULL) = (city_name IS NULL))
);
ALTER TABLE public.runner_ranking_regions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.runner_ranking_regions FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.runner_ranking_regions TO authenticated;
CREATE POLICY own_ranking_region ON public.runner_ranking_regions FOR ALL TO authenticated
 USING (user_id=(SELECT auth.uid())) WITH CHECK (user_id=(SELECT auth.uid()));
CREATE INDEX runner_ranking_regions_lookup ON public.runner_ranking_regions(country_code,city_id);
-- Staged candidate only; do not apply to production without separate approval.
-- Beta Elo replay: deterministic ordering, paired plausible results, private opt-in.
-- Read-only replay is suitable for a small beta, not a high-volume production ladder.
CREATE OR REPLACE FUNCTION public.list_beta_runnit_regional_elo(p_limit integer DEFAULT 10,p_scope text DEFAULT 'global',p_country text DEFAULT NULL,p_city text DEFAULT NULL)
RETURNS TABLE(rank_position bigint,user_id uuid,username text,rating integer,races_count integer,wins_count integer,upset_wins integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'pg_catalog'
AS $fn$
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
    OR (p_scope<>'global' AND (p_country IS NULL OR p_country !~ '^[A-Z]{2}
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
$fn$;
REVOKE ALL ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) TO anon,authenticated;
))
    OR (p_scope='country' AND p_city IS NOT NULL)
    OR (p_scope='city' AND (p_city IS NULL OR p_city !~ '^osm:[NWR]:[0-9]{1,18}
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
$fn$;
REVOKE ALL ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) TO anon,authenticated;
)) THEN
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
    WHERE u.leaderboard_opt_in IS TRUE
  )
  SELECT pos,player_id,nickname,points,played,won,upset FROM ranked
  WHERE pos<=p_limit OR player_id=auth.uid()
  ORDER BY pos;
END
$fn$;
REVOKE ALL ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) TO anon,authenticated;
