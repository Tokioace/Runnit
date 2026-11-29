-- Staged candidate only; do not apply to production without separate approval.
-- Beta Elo replay: deterministic ordering, paired plausible results, private opt-in.
-- Read-only replay is suitable for a small beta, not a high-volume production ladder.
CREATE SCHEMA IF NOT EXISTS runnit_private;
REVOKE ALL ON SCHEMA runnit_private FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION runnit_private.replay_beta_elo()
RETURNS TABLE(player_id uuid,points integer,played integer,won integer,upset integer)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = 'pg_catalog'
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
  RETURN QUERY SELECT r.key::uuid,r.value::integer,(counts->>r.key)::integer,(wins->>r.key)::integer,(upsets->>r.key)::integer
  FROM jsonb_each_text(ratings) r;
END
$fn$;
REVOKE ALL ON FUNCTION runnit_private.replay_beta_elo() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.list_beta_runnit_elo(p_limit integer DEFAULT 10)
RETURNS TABLE(rank_position bigint,user_id uuid,username text,rating integer,races_count integer,wins_count integer,upset_wins integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'pg_catalog'
AS $fn$
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ranking limit' USING ERRCODE='22023';
  END IF;
  RETURN QUERY WITH ranked AS (
    SELECT row_number() OVER (ORDER BY r.points DESC,r.played DESC,u.id) AS pos,
      u.id AS player_id,coalesce(nullif(btrim(u.username),''),'Runner') AS nickname,
      r.points,r.played,r.won,r.upset
    FROM runnit_private.replay_beta_elo() r JOIN public.users u ON u.id=r.player_id
    WHERE u.leaderboard_opt_in IS TRUE
  )
  SELECT pos,player_id,nickname,points,played,won,upset FROM ranked
  WHERE pos<=p_limit OR player_id=auth.uid()
  ORDER BY pos;
END
$fn$;
REVOKE ALL ON FUNCTION public.list_beta_runnit_elo(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_beta_runnit_elo(integer) TO anon,authenticated;
