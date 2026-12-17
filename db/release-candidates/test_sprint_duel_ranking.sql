-- CI only. Run after the restored 951 pair finishes the new 60 m duel.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL test.race = :'race';
SET LOCAL request.headers = '{"x-client-info":"runnit/sprint-60-v1"}';
DO $ranking$
DECLARE
 a constant uuid := '00000000-0000-4000-8000-000000000071';
 b constant uuid := '00000000-0000-4000-8000-000000000072';
 login_a constant text := '10000000-0000-4000-8000-000000000071';
 login_b constant text := '10000000-0000-4000-8000-000000000072';
 sprint constant uuid := current_setting('test.race')::uuid;
 archive constant uuid := '30000000-0000-4000-8000-000000000075';
 viewer record;
 race record;
 region record;
 expected_elo jsonb;
 expected_local jsonb;
 elo jsonb;
 local_records jsonb;
 expected_board jsonb;
 expected_records jsonb;
 board jsonb;
 records jsonb;
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duels)<>2
 OR (SELECT count(*) FROM public.duel_results)<>4 OR (SELECT count(*) FROM public.ghost_run_sessions)<>2
 OR (SELECT count(*) FROM public.users WHERE id IN (a,b) AND leaderboard_opt_in IS FALSE)<>2
 OR (SELECT count(*) FROM (VALUES (sprint,60,9001,9002),(archive,75,12581,12582)) v(id,m,ms_a,ms_b)
     JOIN public.duels d ON d.id=v.id AND d.target_distance_m=v.m AND d.status='completed'
     JOIN public.duel_results ra ON ra.duel_id=d.id AND ra.user_id=a AND ra.time_ms=v.ms_a
     JOIN public.duel_results rb ON rb.duel_id=d.id AND rb.user_id=b AND rb.time_ms=v.ms_b)<>2
 THEN RAISE EXCEPTION 'Expected two private runners and the completed restored 951 fixtures'; END IF;

 -- Use the normal account policy, not owner writes. Two fictional cities
 -- in the same country make a wrong city filter distinguishable from the
 -- correct country filter. No device coordinates or real locations.
 FOR viewer IN SELECT * FROM (VALUES
   (a,login_a,'osm:N:71','Slot A'),(b,login_b,'osm:N:72','Slot B')
 ) v(actor,login,city_id,city_name) LOOP
  SET LOCAL ROLE authenticated;
  PERFORM set_config('test.actor',viewer.actor::text,true);
  PERFORM set_config('test.session',viewer.login,true);
  INSERT INTO public.runner_ranking_regions(user_id,country_code,city_id,city_name)
   VALUES(auth.uid(),'ZZ',viewer.city_id,viewer.city_name);
 END LOOP;

 -- Neither, A only, both, B only (now first), neither. Each change must
 -- go through the runner's own session and the regular account policy.
 FOR phase IN 0..4 LOOP
  IF phase>0 THEN
   SET LOCAL ROLE authenticated;
   PERFORM set_config('test.actor', (CASE WHEN phase IN (1,3) THEN a ELSE b END)::text,true);
   PERFORM set_config('test.session',CASE WHEN phase IN (1,3) THEN login_a ELSE login_b END,true);
   IF current_user<>'authenticated' OR runnit_session_private.has_live_session() IS NOT TRUE
   THEN RAISE EXCEPTION 'Missing account session in phase %',phase; END IF;
   UPDATE public.users SET leaderboard_opt_in=(phase<=2)
    WHERE id=auth.uid() AND leaderboard_opt_in=(phase>2);
   IF NOT FOUND THEN RAISE EXCEPTION 'Account consent change failed in phase %',phase; END IF;
  END IF;

  FOR viewer IN SELECT * FROM (VALUES
    (a,login_a,phase IN (1,2)),(b,login_b,phase IN (2,3)),(NULL::uuid,'',false)
  ) v(actor,login,visible) LOOP
   PERFORM set_config('test.actor',COALESCE(viewer.actor::text,''),true);
   PERFORM set_config('test.session',viewer.login,true);
   IF viewer.actor IS NULL THEN
    SET LOCAL ROLE anon;
    IF auth.uid() IS NOT NULL OR current_user<>'anon' THEN RAISE EXCEPTION 'Expected guest'; END IF;
   ELSE
    SET LOCAL ROLE authenticated;
    IF auth.uid() IS DISTINCT FROM viewer.actor OR runnit_session_private.has_live_session() IS NOT TRUE
    OR runnit_session_private.supports_sprint_60() IS NOT TRUE
    OR NOT EXISTS(SELECT FROM public.users WHERE id=auth.uid() AND leaderboard_opt_in=viewer.visible)
    OR (SELECT count(*) FROM public.duel_results WHERE user_id=auth.uid() AND duel_id IN (sprint,archive))<>2
    OR (SELECT count(*) FROM public.runner_ranking_regions)<>1
    OR NOT EXISTS(SELECT FROM public.runner_ranking_regions WHERE user_id=viewer.actor)
    THEN RAISE EXCEPTION 'Own profile, region or history unavailable in phase %',phase; END IF;
   END IF;

   FOR race IN SELECT * FROM (VALUES (60,9001,9002),(75,12581,12582)) d(m,ms_a,ms_b) LOOP
    -- The board counts only this distance. Records filter the fastest
    -- time by distance but count all eligible duels and wins.
    SELECT jsonb_agg(jsonb_build_array(pos,runner,nickname,ms,1,win) ORDER BY pos),
           jsonb_agg(jsonb_build_array(pos,runner,nickname,ms,2,2*win) ORDER BY pos)
      INTO expected_board,expected_records
      FROM (SELECT row_number() OVER (ORDER BY ms) AS pos,* FROM (VALUES
       (a,'SlotA',race.ms_a,1,phase IN (1,2)),(b,'SlotB',race.ms_b,0,phase IN (2,3))
      ) v(runner,nickname,ms,win,visible) WHERE visible) ranked;
    SELECT jsonb_agg(jsonb_build_array(rank_position,user_id,username,best_time_ms,races_count,wins_count)
                     ORDER BY rank_position) INTO board FROM public.list_beta_duel_leaderboard(race.m,100);
    SELECT jsonb_agg(jsonb_build_array(rank_position,user_id,username,metric_value,races_count,wins_count)
                     ORDER BY rank_position) INTO records FROM public.list_beta_runnit_records('times',race.m,100);
    IF board IS DISTINCT FROM expected_board OR records IS DISTINCT FROM expected_records
    THEN RAISE EXCEPTION 'Incorrect % m ranking in phase % for % (board %, records %)',
      race.m,phase,COALESCE(viewer.actor::text,'guest'),board,records; END IF;
   END LOOP;

   -- Both one-millisecond wins count once for Elo (1000 + 16 + 15).
   -- Include the account's own position below the one-row cutoff. A guest
   -- or the winner must never receive the second row via this exception.
   FOR region IN SELECT * FROM (VALUES
     ('global',NULL::text,NULL::text,true,true),
     ('country','ZZ',NULL,true,true),
     ('city','ZZ','osm:N:71',true,false),
     ('city','ZZ','osm:N:72',false,true),
     ('city','YY','osm:N:71',false,false)
   ) s(scope_name,country,city,allow_a,allow_b) LOOP
    WITH visible AS (
      SELECT row_number() OVER (ORDER BY ms) AS pos,* FROM (VALUES
        (a,'SlotA',9001,1031,2,region.allow_a AND phase IN (1,2)),
        (b,'SlotB',9002,969,0,region.allow_b AND phase IN (2,3))
      ) row_data(runner,nickname,ms,points,wins,show_row) WHERE show_row
    )
    SELECT jsonb_agg(jsonb_build_array(pos,runner,nickname,points,2,wins,0) ORDER BY pos)
             FILTER (WHERE pos=1 OR runner=viewer.actor),
           jsonb_agg(jsonb_build_array(pos,runner,nickname,ms,2,wins) ORDER BY pos)
      INTO expected_elo,expected_local FROM visible;
    SELECT jsonb_agg(jsonb_build_array(rank_position,user_id,username,rating,races_count,wins_count,upset_wins)
                     ORDER BY rank_position) INTO elo
      FROM public.list_beta_runnit_regional_elo(1,region.scope_name,region.country,region.city);
    SELECT jsonb_agg(jsonb_build_array(rank_position,user_id,username,metric_value,races_count,wins_count)
                     ORDER BY rank_position) INTO local_records
      FROM public.list_beta_runnit_regional_records('times',60,100,region.scope_name,region.country,region.city);
    IF elo IS DISTINCT FROM expected_elo OR local_records IS DISTINCT FROM expected_local
    THEN RAISE EXCEPTION 'Regional 60 m or Elo mismatch in phase % for scope % and viewer %',
      phase,region.scope_name,COALESCE(viewer.actor::text,'guest'); END IF;
    IF region.scope_name='global' THEN
     SELECT jsonb_agg(jsonb_build_array(rank_position,user_id,username,rating,races_count,wins_count,upset_wins)
                      ORDER BY rank_position) INTO elo FROM public.list_beta_runnit_elo(1);
     IF elo IS DISTINCT FROM expected_elo THEN RAISE EXCEPTION 'Global Elo mismatch in phase %',phase; END IF;
    END IF;
   END LOOP;
  END LOOP;
 END LOOP;
END
$ranking$;
ROLLBACK;
\echo [sprint-regions] global and regional Elo, own rank and 60 m visibility verified for two sessions and guest
