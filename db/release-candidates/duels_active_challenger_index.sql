-- Disposable release rehearsal only; not a production migration.
DO $guard$
BEGIN
 IF current_database() <> 'runnit_schema_test' OR current_user <> 'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='runnit_rehearsal_fixture') THEN
  RAISE EXCEPTION 'Disposable CI fixture required';
 END IF;
 -- Review any existing valid btree with this leading key rather than duplicating it.
 IF EXISTS (
  SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
  JOIN pg_am am ON am.oid=c.relam
  JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attname='challenger_user_id'
  WHERE i.indrelid='public.duels'::regclass
   AND i.indisvalid AND am.amname='btree' AND i.indkey[0]=a.attnum
 ) THEN
  RAISE EXCEPTION 'Existing challenger index requires review rather than duplication';
 END IF;
END
$guard$;
CREATE INDEX duels_active_challenger_idx ON public.duels(challenger_user_id)
 WHERE challenger_user_id IS NOT NULL AND status IN ('open','matched');
