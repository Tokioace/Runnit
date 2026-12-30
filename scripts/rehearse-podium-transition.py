"""Generate a rollback-only test for the five absent ranking prerequisites.

The fresh disposable fixture already has all five functions. Hide the names
inside its guarded transaction, add only the five candidate definitions, then
run the existing podium and erasure assertions. This simulates missing names,
not the beta server's existing ranking implementation. Never connect or commit.
"""
from pathlib import Path
import re

SQL = Path(__file__).resolve().parents[1] / 'db/release-candidates'
HELPERS = ('beta_time_plausible', 'beta_eligible_pairs', 'beta_eligible_performances',
           'beta_record_scores', 'validate_ranking_scope')


def read(name):
    return (SQL / (name + '.sql')).read_text(encoding='utf-8')


def generate():
    before, after = read('test_runner_podium').split(r'\ir runner_podium.sql')
    if ('runnit_schema_test' not in before or 'runnit_rehearsal_fixture' not in before
            or 'BEGIN ISOLATION LEVEL READ COMMITTED;' not in before
            or before.strip().splitlines()[-1] != '$guard$;' or after.count('ROLLBACK;') != 1):
        raise ValueError('Expected the guarded disposable podium fixture')
    preflight = read('runner_podium_preflight')
    signatures, hide, add = [], [], []
    for name in HELPERS:
        source = read('regional_elo' if name == 'validate_ranking_scope' else 'beta_ranking_guard')
        function = 'runnit_private.' + name
        declaration = 'CREATE OR REPLACE FUNCTION ' + function + '('
        revoke = 'REVOKE ALL ON FUNCTION ' + function
        _, definition = source.split(declaration)
        body, tail = definition.split(revoke)
        types, _ = tail.split(' FROM PUBLIC,anon,authenticated;', 1)
        if (not re.fullmatch(r'\([a-z,]*\)', types)
                or re.search(r'(?im)^\s*(CREATE|ALTER|DROP|REVOKE|GRANT)\b', body)):
            raise ValueError('Unexpected helper boundary for ' + name)
        signature = function + types
        signatures.append("'" + signature + "'")
        hide.append(f'ALTER FUNCTION {signature} RENAME TO fixture_{name};')
        add.append('CREATE FUNCTION ' + function + '(' + body + revoke + types
                   + ' FROM PUBLIC,anon,authenticated,service_role;')

    query = preflight.strip()
    if query.count(';') != 1 or not query.endswith(';'):
        raise ValueError('Expected one catalog query')

    def check(expected):
        return f"""DO $catalog$
DECLARE result record;
BEGIN
 {query[:-1]} INTO result;
 IF result.missing_functions IS DISTINCT FROM ARRAY[{','.join(sorted(expected))}]::text[]
 OR result.failed_checks IS DISTINCT FROM ARRAY[]::text[]
 THEN RAISE EXCEPTION 'Unexpected prerequisites %',result; END IF;
END
$catalog$;"""

    script = '\n'.join([before, check([]), hide[0], check(signatures[:1]),
                        *hide[1:], check(signatures), *add, check([]),
                        read('runner_podium'), after, check([])])
    if re.search(r'(?im)^\s*(?:\\(?:i|ir)\b|COMMIT\b|END\s+TRANSACTION\b|BEGIN\s*;)', script):
        raise ValueError('Expected one self-contained transaction')
    return script


if __name__ == '__main__':
    print(generate())
