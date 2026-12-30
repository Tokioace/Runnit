import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { choices } from '../src/street/motion/settings.ts'

// Offline contract checks only. The disposable PostGIS assertions live in
// test_runner_podium.sql and require their own isolated schema rehearsal.
const read=name=>readFileSync(new URL('../db/release-candidates/'+name,import.meta.url),'utf8')
const sql=read('runner_podium.sql')
const owner=sql.split('AS $owner$')[1].split('$owner$;')[0]
const page=sql.split('AS $page$')[1].split('$page$;')[0]

test('the frozen podium array matches every current Creator slot',()=>{
  const sizes=sql.match(/sizes constant integer\[\]:=ARRAY\[([\d,]+)\]/)[1].split(',').map(Number)
  const slots=['model','face','skin','hair','tint','build','top','legs','shoes','accessory','accent','fabric']
  assert.deepEqual(sizes,slots.map(k=>choices[k].length))
  assert.match(sql,/jsonb_array_length\(outfit\)<>cardinality\(sizes\)/)
  assert.match(sql,/jsonb_typeof\(outfit->\(slot-1\)\) IS DISTINCT FROM 'number'/)
  assert.match(sql,/CHECK \(runnit_private\.valid_podium_look\(look\)\)/)
})

test('only an explicit share can publish an outfit and opt-out deletes it',()=>{
  assert.match(owner,/auth\.uid\(\)[\s\S]*p_user_id IS DISTINCT FROM actor/)
  assert.match(owner,/has_live_session\(\) IS NOT TRUE/)
  assert.match(owner,/FROM public\.users u WHERE u\.id=actor FOR UPDATE/)
  assert.match(owner,/IF p_action='share' THEN\s+IF visible IS NOT TRUE[\s\S]*INSERT INTO runnit_private\.podium_looks/)
  assert.match(sql,/REFERENCES public\.users\(id\) ON DELETE CASCADE/)
  assert.match(sql,/AFTER UPDATE OF leaderboard_opt_in ON public\.users\s+FOR EACH ROW WHEN \(NEW\.leaderboard_opt_in IS NOT TRUE\)/)
  assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.runnit_podium_look\(uuid,text,jsonb\) TO authenticated;/)
  assert.doesNotMatch(sql,/GRANT (?:SELECT|INSERT|ALL|UPDATE|DELETE)|duel_replays|runner_art/i)
})

test('paging uses the regional eligibility source and exposes only the ranked projection',()=>{
  assert.match(page,/p_distance_m NOT IN \(50,60,100\)/)
  assert.match(page,/runnit_private\.validate_ranking_scope\(p_scope,p_country,p_city\)/)
  assert.match(page,/runnit_private\.beta_record_scores\(p_distance_m\)/)
  assert.match(page,/u\.leaderboard_opt_in IS TRUE AND s\.fastest IS NOT NULL/)
  assert.match(page,/LEFT JOIN runnit_private\.podium_looks p ON r\.rank_position<=3 AND p\.user_id=r\.user_id/)
  assert.match(page,/FILTER \(WHERE v\.rank_position>p_offset AND v\.rank_position<=p_offset::bigint\+100\)/)
  assert.doesNotMatch(page,/auth\.uid|duel_results|ghost_runs|SELECT u\.\*/)
  assert.match(read('test_runner_podium.sql'),/current_database\(\)<>'runnit_schema_test'[\s\S]*ROLLBACK;\s*DO \$rolled_back\$[\s\S]*Podium fixture rollback incomplete/)
})
