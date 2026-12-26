-- Synthetic PG17 recovery only. There are no token strings in this fixture.
\set ON_ERROR_STOP on
\if :rotate
BEGIN;
\else
BEGIN READ ONLY;
\endif
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duel_results)<>8
 OR (SELECT count(DISTINCT target_distance_m) FROM public.duels
     WHERE status='completed' AND target_distance_m IN (50,60,100))<>3
 THEN RAISE EXCEPTION 'Missing three-distance recovery fixture'; END IF;
END
$guard$;

SET LOCAL SESSION AUTHORIZATION supabase_auth_admin;
\if :rotate
DO $rotate$
DECLARE
 a constant uuid:='10000000-0000-4000-8000-000000000071';
BEGIN
 UPDATE auth.refresh_tokens SET revoked=true WHERE id=1 AND session_id=a AND NOT revoked;
 IF NOT FOUND THEN RAISE EXCEPTION 'Original fixture session unavailable'; END IF;
 INSERT INTO auth.refresh_tokens(session_id,user_id,revoked)
 SELECT id,user_id::text,false FROM auth.sessions WHERE id=a;
 UPDATE auth.refresh_tokens SET revoked=true WHERE id=1 AND session_id=a AND NOT revoked;
 IF FOUND THEN RAISE EXCEPTION 'Consumed fixture row reused'; END IF;
END
$rotate$;
\endif
DO $verify$
BEGIN
 IF NOT EXISTS (SELECT FROM auth.refresh_tokens_id_seq WHERE last_value=3 AND is_called)
 OR (SELECT count(*) FROM auth.refresh_tokens)<>3
 OR (SELECT count(*) FROM (VALUES
   (1,'10000000-0000-4000-8000-000000000071'::uuid,'00000000-0000-4000-8000-000000000071'::uuid,true),
   (2,'10000000-0000-4000-8000-000000000072'::uuid,'00000000-0000-4000-8000-000000000072'::uuid,false),
   (3,'10000000-0000-4000-8000-000000000071'::uuid,'00000000-0000-4000-8000-000000000071'::uuid,false)
 ) AS expected(id,sid,uid,revoked)
 JOIN auth.refresh_tokens r ON r.id=expected.id AND r.session_id=expected.sid AND r.revoked=expected.revoked
 JOIN auth.sessions s ON s.id=r.session_id AND s.user_id=expected.uid AND s.not_after IS NULL
   AND r.user_id=s.user_id::text
 JOIN auth.users u ON u.id=s.user_id
 JOIN auth.identities i ON i.user_id=u.id AND i.provider='email')<>3
 THEN RAISE EXCEPTION 'Incorrect recovered fixture session links'; END IF;
END
$verify$;
COMMIT;
