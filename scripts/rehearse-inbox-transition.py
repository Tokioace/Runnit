"""Print a rollback-only integration test for an empty disposable PostGIS fixture.

Run after test_rival_duel_start_race.sh. Use the actual 1.1 (1500) inbox and
its matching Street check as the starting point. Exercise the optional chat
and ranking candidates in the same transaction. Never connect to a server.
The full Git object for the beta baseline must be available locally.
"""
from pathlib import Path
import re
import runpy
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / 'db/release-candidates'
BASE = 'c6266bfd4599af6e90890e361e9feb6d662bb557'


def previous(name):
    return subprocess.check_output(
        ['git', 'show', f'{BASE}:db/release-candidates/{name}.sql'], cwd=ROOT
    ).decode('utf-8')


def definition(text, name, delimiter):
    start = 'CREATE FUNCTION public.' + name + '('
    end = f'${delimiter}$;'
    if text.count(start) != 1 or text.count(end) != 1:
        raise ValueError(f'Unexpected function boundary for {name}')
    return 'CREATE OR REPLACE FUNCTION public.' + name + '(' + text.split(start)[1].split(end)[0] + end


def generate():
    build = runpy.run_path(str(ROOT / 'scripts/build-street-capability.py'))['candidate']
    legacy = previous('test_rival_inbox')
    header, data = legacy.split(r'\ir rival_inbox.sql')
    data, _ = data.split('DO $reject$')
    clock = previous('duel_server_clock').split('BEGIN;')[1].split('COMMIT;')[0]
    # The replay verifier is independent of inbox activity and must not change.
    old = build(previous('street_contract_preflight'), replay=previous('duel_replay_preflight'))
    new = build((SQL / 'street_contract_preflight.sql').read_text(encoding='utf-8'))
    fixture = (SQL / 'test_inbox_transition.sql').read_text(encoding='utf-8')
    parts = {
        'setup': '\n'.join([clock, *(previous(name) for name in (
            'private_courses', 'shared_courses', 'rival_inbox', 'rival_calendar', 'rival_crews',
            'rival_crew_reporting', 'rival_crew_messages')), old, data]),
        'inbox': definition((SQL / 'rival_inbox.sql').read_text(encoding='utf-8'), 'rival_inbox', 'inbox'),
        'check': definition(new, 'runnit_street_capability', 'street'),
        'extensions': '\n'.join((SQL / (name + '.sql')).read_text(encoding='utf-8')
                               for name in ('runner_podium', 'rival_chat_receipts')),
    }
    for key, value in parts.items():
        marker = '-- INSERT FIXTURE ' + key
        if fixture.count(marker) != 1:
            raise ValueError('Missing or repeated fixture boundary')
        fixture = fixture.replace(marker, value)
    # No nested transaction control, psql includes or persistent installer.
    if (header.count('BEGIN ISOLATION LEVEL READ COMMITTED;') != 1
            or 'runnit_rehearsal_fixture' not in header
            or 'runnit_schema_test' not in header
            or not fixture.rstrip().endswith('ROLLBACK;')
            or re.search(r'(?im)^\s*(?:\\|COMMIT\b|END\s+TRANSACTION\b|BEGIN\s*;|ROLLBACK\s*;)',
                         fixture.rstrip()[:-len('ROLLBACK;')])):
        raise ValueError('Expected a single disposable rehearsal')
    return header + fixture


if __name__ == '__main__':
    print(generate())
