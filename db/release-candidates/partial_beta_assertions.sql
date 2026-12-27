-- Preserve existing object identity and rows; only reviewed ACLs/functions
-- and additive constraints/indexes/RPCs may differ, plus the single reviewed
-- replacement of the historic Ghost target constraint to admit 60 m.
DO $partial_preserved$
DECLARE before_catalog jsonb; after_catalog jsonb;
BEGIN
 SELECT catalog INTO STRICT before_catalog FROM partial_catalog_before;
 SELECT catalog INTO STRICT after_catalog FROM release_catalog_snapshot;
 IF (SELECT evidence FROM partial_beta_rows) IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 OR (SELECT jsonb_agg(r->'oid' ORDER BY r->'oid') FROM jsonb_array_elements(before_catalog->'relations') r)
    IS DISTINCT FROM
    (SELECT jsonb_agg(r->'oid' ORDER BY r->'oid') FROM jsonb_array_elements(after_catalog->'relations') r)
 OR NOT ((after_catalog->'policies') @> (before_catalog->'policies'))
 OR jsonb_array_length(after_catalog->'policies') <> jsonb_array_length(before_catalog->'policies')+4
 OR (SELECT count(*) FROM pg_policy p WHERE p.polname='runnit_compatible_read'
   AND p.polrelid IN ('public.ghost_run_sessions'::regclass,'public.duels'::regclass)
   AND p.polcmd='r' AND NOT p.polpermissive
   AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
   AND regexp_replace(pg_get_expr(p.polqual,p.polrelid),'[[:space:]]','','g')
     = CASE WHEN p.polrelid='public.duels'::regclass
       THEN '((target_distance_mISDISTINCTFROM60)OR(status<>ALL(ARRAY[''open''::text,''matched''::text]))OR(SELECTrunnit_session_private.supports_sprint_60()ASsupports_sprint_60))'
       ELSE '((target_distance_mISDISTINCTFROM60)OR(SELECTrunnit_session_private.supports_sprint_60()ASsupports_sprint_60))' END) <> 2
 OR (SELECT count(*) FROM pg_policy p WHERE p.polname='runnit_active_distance'
   AND p.polrelid IN ('public.ghost_run_sessions'::regclass,'public.duels'::regclass)
   AND p.polcmd='a' AND NOT p.polpermissive
   AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
   AND regexp_replace(pg_get_expr(p.polwithcheck,p.polrelid),'[[:space:]]','','g')
     = CASE WHEN p.polrelid='public.duels'::regclass
       THEN '((target_distance_m=ANY(ARRAY[50,60,100]))AND((target_distance_m<>60)ORrunnit_session_private.supports_sprint_60())ANDrunnit_session_private.can_enter_duel())'
       ELSE '(target_distance_m=ANY(ARRAY[50,60,100]))' END) <> 2
 OR (before_catalog->'triggers') IS DISTINCT FROM (after_catalog->'triggers')
 OR NOT ((after_catalog->'constraints') @> (SELECT jsonb_agg(c)
   FROM jsonb_array_elements(before_catalog->'constraints') c
   WHERE NOT (c->>'conname'='ghost_run_sessions_target_distance_m_check'
     AND (c->>'conrelid')::oid='public.ghost_run_sessions'::regclass)))
 OR NOT EXISTS(SELECT 1 FROM pg_constraint c
   WHERE c.conrelid='public.ghost_run_sessions'::regclass
   AND c.conname='ghost_run_sessions_target_distance_m_check' AND c.convalidated
   AND regexp_replace(pg_get_expr(c.conbin,c.conrelid),'[[:space:]]','','g')
     ='(target_distance_m=ANY(ARRAY[50,60,75,100]))')
 OR NOT ((after_catalog->'indexes') @> (before_catalog->'indexes'))
 THEN RAISE EXCEPTION 'Partial delta changed preserved objects or rows'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.ghost_run_sessions'::regclass
   AND conname='runnit_ghost_state_elapsed_check' AND NOT convalidated)
 OR to_regclass('public.duel_results_owner_recent_idx') IS NULL
 OR to_regclass('public.duels_active_challenger_idx') IS NULL
 THEN RAISE EXCEPTION 'Partial delta missing additive objects'; END IF;
END
$partial_preserved$;
-- Positive and negative checks using the existing canonical history RPC,
-- exact session identity, and real new-write constraint.
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','90000000-0000-4000-8000-000000000081',true);
SELECT set_config('test.session','90000000-0000-4000-8000-000000000082',true);
DO $partial_access$
BEGIN
 IF NOT runnit_session_private.has_live_session()
 OR (SELECT count(*) FROM public.archived_personal_duel_times)<>1
 OR EXISTS(SELECT 1 FROM public.get_duel_history_pairs(ARRAY[]::uuid[]))
 THEN RAISE EXCEPTION 'Partial delta valid session/read mismatch'; END IF;
 BEGIN
  INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
    steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
   VALUES('90000000-0000-4000-8000-000000000083',auth.uid(),50,'finished',NULL,50,25,10,0,100,0,'granted');
  RAISE EXCEPTION 'New inconsistent Ghost row accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END
$partial_access$;
SELECT set_config('test.session','90000000-0000-4000-8000-000000000084',true);
DO $partial_denied$
BEGIN
 IF EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Partial delta exposed private archive to stale session'; END IF;
 BEGIN
  PERFORM public.get_duel_history_pairs(ARRAY[]::uuid[]);
  RAISE EXCEPTION 'Partial delta accepted stale session';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END
$partial_denied$;
RESET ROLE;
