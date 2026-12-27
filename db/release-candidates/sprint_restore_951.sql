-- Private psql entry point. Keep both reads on the same connection.
-- The 951 input contract checks READ COMMITTED. The inventory opens
-- its own REPEATABLE READ transaction. Keep writes paused across both.
BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '60s';
\ir sprint_slot_input_preflight.sql
ROLLBACK;
\ir sprint_restore_inventory.sql
