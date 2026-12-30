"""Print the internal 1500 -> personal services delta. No connection or commit.

Supply the SQL as one migration in READ COMMITTED on RUNNIT-BETA only.
Keep all old inbox cursors. No test accounts, data import or backfill.
"""
from pathlib import Path
import runpy

here = Path(__file__).resolve().parent
rank = runpy.run_path(str(here / 'rehearse-podium-transition.py'))
inbox = runpy.run_path(str(here / 'rehearse-inbox-transition.py'))
read = rank['read']
definition = inbox['definition']
build = runpy.run_path(str(here / 'build-street-capability.py'))['candidate']


def delta():
    result = ["""SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='25s';
DO $before$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 OR public.runnit_replay_capability() IS DISTINCT FROM 'runnit/replay-v2'
 OR public.runnit_sprint_capability() IS DISTINCT FROM 'runnit/sprint-60-v1'
 OR to_regclass('runnit_private.chat_receipts') IS NOT NULL
 OR to_regclass('runnit_private.podium_looks') IS NOT NULL
 THEN RAISE EXCEPTION 'Unexpected starting schema'; END IF;
END
$before$;"""]
    for name in rank['HELPERS']:
        source = read('regional_elo' if name == 'validate_ranking_scope' else 'beta_ranking_guard')
        function = 'runnit_private.' + name
        declaration = 'CREATE OR REPLACE FUNCTION ' + function + '('
        revoke = 'REVOKE ALL ON FUNCTION ' + function
        _, tail = source.split(declaration)
        body, tail = tail.split(revoke)
        types, _ = tail.split(' FROM PUBLIC,anon,authenticated;', 1)
        result.append('CREATE FUNCTION ' + function + '(' + body + revoke + types
                      + ' FROM PUBLIC,anon,authenticated,service_role;')
    result.extend([read('runner_podium'), read('rival_chat_receipts'),
                   definition(read('rival_inbox'), 'rival_inbox', 'inbox'),
                   definition(build(read('street_contract_preflight')), 'runnit_street_capability', 'street'),
                   read('personal_services_check')])
    return '\n'.join(result)


if __name__ == '__main__':
    print(delta())
