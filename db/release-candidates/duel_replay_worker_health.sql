-- Operator read only, after installation. No traces, identifiers or job logs.
WITH moment AS (SELECT statement_timestamp() AS checked_at),
observed AS (
 SELECT EXISTS (SELECT FROM cron.job WHERE jobname='runnit-replay-expiry'
                AND database=current_database() AND username='postgres' AND active
                AND schedule='* * * * *' AND command='SELECT runnit_private.cleanup_duel_replays(100);') AS scheduled,
        EXISTS (SELECT FROM runnit_private.duel_replay_sweep
                WHERE singleton AND last_ok BETWEEN checked_at-interval '2 minutes' AND checked_at) AS recent,
        (SELECT count(*) FROM runnit_private.duel_replays WHERE expires_at<=checked_at) AS overdue
 FROM moment
)
SELECT scheduled,recent,overdue,scheduled AND recent AND overdue=0 AS caught_up FROM observed;
