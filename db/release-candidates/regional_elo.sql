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
-- Shared scope validation for regional Elo and records; no data access.
CREATE OR REPLACE FUNCTION runnit_private.validate_ranking_scope(p_scope text,p_country text,p_city text)
RETURNS void LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = 'pg_catalog'
AS $scope$
BEGIN
  IF p_scope IS NULL OR p_scope NOT IN ('global','country','city')
    OR (p_scope='global' AND (p_country IS NOT NULL OR p_city IS NOT NULL))
    OR (p_scope<>'global' AND (p_country IS NULL OR p_country !~ '^[A-Z]{2}(p_limit integer DEFAULT 10,p_scope text DEFAULT 'global',p_country text DEFAULT NULL,p_city text DEFAULT NULL)
RETURNS TABLE(rank_position bigint,user_id uuid,username text,rating integer,races_count integer,wins_count integer,upset_wins integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'pg_catalog'
AS $fn$
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;
  PERFORM runnit_private.validate_ranking_scope(p_scope,p_country,p_city);
  RETURN QUERY WITH ranked AS (
    SELECT row_number() OVER (ORDER BY r.points DESC,r.played DESC,u.id) AS pos,
      u.id AS player_id,coalesce(nullif(btrim(u.username),''),'Runner') AS nickname,
      r.points,r.played,r.won,r.upset
    FROM runnit_private.replay_beta_elo() r JOIN public.users u ON u.id=r.player_id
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
    OR (p_scope='city' AND (p_city IS NULL OR p_city !~ '^osm:[NWR]:[0-9]{1,18}(p_limit integer DEFAULT 10,p_scope text DEFAULT 'global',p_country text DEFAULT NULL,p_city text DEFAULT NULL)
RETURNS TABLE(rank_position bigint,user_id uuid,username text,rating integer,races_count integer,wins_count integer,upset_wins integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'pg_catalog'
AS $fn$
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;
  PERFORM runnit_private.validate_ranking_scope(p_scope,p_country,p_city);
  RETURN QUERY WITH ranked AS (
    SELECT row_number() OVER (ORDER BY r.points DESC,r.played DESC,u.id) AS pos,
      u.id AS player_id,coalesce(nullif(btrim(u.username),''),'Runner') AS nickname,
      r.points,r.played,r.won,r.upset
    FROM runnit_private.replay_beta_elo() r JOIN public.users u ON u.id=r.player_id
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
)) THEN
    RAISE EXCEPTION 'Invalid ranking region' USING ERRCODE='22023';
  END IF;
END;
$scope$;
REVOKE ALL ON FUNCTION runnit_private.validate_ranking_scope(text,text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.list_beta_runnit_regional_elo(p_limit integer DEFAULT 10,p_scope text DEFAULT 'global',p_country text DEFAULT NULL,p_city text DEFAULT NULL)
RETURNS TABLE(rank_position bigint,user_id uuid,username text,rating integer,races_count integer,wins_count integer,upset_wins integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'pg_catalog'
AS $fn$
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;
  PERFORM runnit_private.validate_ranking_scope(p_scope,p_country,p_city);
  RETURN QUERY WITH ranked AS (
    SELECT row_number() OVER (ORDER BY r.points DESC,r.played DESC,u.id) AS pos,
      u.id AS player_id,coalesce(nullif(btrim(u.username),''),'Runner') AS nickname,
      r.points,r.played,r.won,r.upset
    FROM runnit_private.replay_beta_elo() r JOIN public.users u ON u.id=r.player_id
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
