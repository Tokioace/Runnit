-- Staged additive schema change. Review and install on the intended backend
-- before deploying clients which select or insert this column.
-- The private diagnostic value is not verified acceleration or ranking evidence.
-- Keep existing rows and legacy inserts NULL; use the existing duel storage range.
ALTER TABLE public.ghost_run_sessions
  ADD COLUMN IF NOT EXISTS max_accel_mps2 double precision
  CHECK (max_accel_mps2 BETWEEN 0 AND 60);

-- Preserve the optional column write after the staged session guard has
-- narrowed table-level INSERT. The existing owner/session RLS still applies.
GRANT INSERT (max_accel_mps2) ON public.ghost_run_sessions TO authenticated;
