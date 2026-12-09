-- Disposable release rehearsal only; not a production migration.
DO $guard$
BEGIN
 IF current_database() <> 'runnit_schema_test' OR current_user <> 'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='runnit_rehearsal_fixture') THEN
  RAISE EXCEPTION 'Disposable CI fixture required';
 END IF;
 -- Do not duplicate an existing valid, nonpartial btree with the same leading keys.
 IF EXISTS (
  SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
  JOIN pg_am am ON am.oid=c.relam
  JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attname='user_id'
  JOIN pg_attribute d ON d.attrelid=i.indrelid AND d.attname='created_at'
  WHERE i.indrelid='public.duel_results'::regclass
   AND i.indisvalid AND i.indpred IS NULL AND am.amname='btree'
   AND i.indkey[0]=a.attnum AND i.indkey[1]=d.attnum
 ) THEN
  RAISE EXCEPTION 'Equivalent owner/date index already present; review rather than duplicate';
 END IF;
END
$guard$;
CREATE INDEX duel_results_owner_recent_idx ON public.duel_results (user_id,created_at DESC);
