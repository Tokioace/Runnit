import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { choices } from '../src/street/motion/settings.ts'

// Offline contract checks only. The disposable PostGIS assertions live in
// test_runner_podium.sql and require their own isolated schema rehearsal.
const read=name=>readFileSync(new URL('../db/release-candidates/'+name,import.meta.url),'utf8')
const sql=read('runner_podium.sql')
const owner=sql.split('AS $owner$')[1].split('$owner$;')[0]
const page=sql.split('AS $page$')[1].split('$page$;')[0]
const records=sql.split('AS $records$')[1].split('$records$;')[0]

test('podium preflight checks the guard and indirect ranking prerequisites without reading player tables',()=>{
  const query=read('runner_podium_preflight.sql').replace(/--[^\n]*/g,'')
  const required=[...sql.split('$guard$;')[0].matchAll(/to_regprocedure\('([^']+)'\)/g)].map(m=>m[1])
  assert.equal(required.length,6)
  for(const name of required)assert.ok(query.includes("('"+name+"')"),name)
  for(const name of ['beta_time_plausible','beta_eligible_pairs','beta_eligible_performances'])
    assert.ok(required.some(signature=>signature.startsWith('runnit_private.'+name+'(')))
  assert.doesNotMatch(query,/\b(?:insert|update|delete|alter|create|drop|call|execute|grant|revoke)\b/i)
  assert.doesNotMatch(query,/\b(?:from|join)\s+(?:auth|public|runnit_private)\./i)
  assert.equal(query.split(';').length,2)
})

test('the isolated rehearsal inserts only five private helpers before the original podium test',()=>{
  const generator=fileURLToPath(new URL('../scripts/rehearse-podium-transition.py',import.meta.url))
  const script=execFileSync('python3',['-I','-S','-B',generator],{encoding:'utf8'})
  const [fixture,assertions]=read('test_runner_podium.sql').split('\\ir runner_podium.sql')
  assert.ok(script.startsWith(fixture))
  assert.ok(script.includes(sql+'\n'+assertions))
  const stage=script.slice(fixture.length,script.indexOf(sql))
  assert.equal(stage.match(/^CREATE FUNCTION runnit_private\./gm)?.length,5)
  assert.equal(stage.match(/^ALTER FUNCTION runnit_private\..+ RENAME TO fixture_/gm)?.length,5)
  assert.doesNotMatch(stage,/\b(?:OR REPLACE|public\.list_beta|CREATE FUNCTION public\.)/i)
  assert.doesNotMatch(script,/^\s*(?:COMMIT|END TRANSACTION|\\ir?\s)/im)
  assert.equal(script.match(/^ROLLBACK;/gm)?.length,1)
})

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
  for(const body of [page,records]){
    assert.match(body,/p_limit IS NULL OR p_limit NOT IN \(100,1000\)/)
    assert.match(body,/'max_page_size',1000/)
  }
  assert.match(page,/p_distance_m NOT IN \(50,60,100\)/)
  assert.match(page,/runnit_private\.validate_ranking_scope\(p_scope,p_country,p_city\)/)
  assert.match(page,/runnit_private\.beta_record_scores\(p_distance_m\)/)
  assert.match(page,/u\.leaderboard_opt_in IS TRUE AND s\.fastest IS NOT NULL/)
  assert.match(page,/LEFT JOIN runnit_private\.podium_looks p ON r\.rank_position<=3 AND p\.user_id=r\.user_id/)
  assert.match(page,/FILTER \(WHERE v\.rank_position>p_offset AND v\.rank_position<=p_offset::bigint\+p_limit\)/)
  assert.doesNotMatch(page,/auth\.uid|duel_results|ghost_runs|SELECT u\.\*/)
  assert.match(read('test_runner_podium.sql'),/current_database\(\)<>'runnit_schema_test'[\s\S]*ROLLBACK;\s*DO \$rolled_back\$[\s\S]*Podium fixture rollback incomplete/)
})

test('record pages use only the five cross-distance regional scores and preserve their ordering',()=>{
  const regional=read('regional_records.sql')
  const metrics=['speed','acceleration','wins','streak','duels']
  const projection=source=>[...source.matchAll(/WHEN '([a-z]+)' THEN (s\.\w+(?:::double precision)?)/g)]
    .map(([,metric,score])=>[metric,score])
  assert.deepEqual(projection(records).map(([metric])=>metric),metrics)
  assert.deepEqual(projection(records),projection(regional).filter(([metric])=>metric!=='times'))
  assert.match(records,/p_metric IS NULL OR p_metric NOT IN \('speed','acceleration','wins','streak','duels'\)/)
  assert.match(records,/p_offset IS NULL OR p_offset<0 OR p_offset%100<>0/)
  assert.match(records,/runnit_private\.validate_ranking_scope\(p_scope,p_country,p_city\)/)
  assert.match(records,/runnit_private\.beta_record_scores\(50\)/)
  assert.match(records,/u\.leaderboard_opt_in IS TRUE/)
  assert.match(records,/WHERE v\.score IS NOT NULL/)
  assert.match(records,/ORDER BY v\.score DESC NULLS LAST,\s*v\.races DESC,v\.nickname ASC,v\.player_id ASC/)
  assert.doesNotMatch(records,/auth\.uid|podium_looks|\blook\b|fastest|duel_results|ghost_runs|p_distance_m/i)
  assert.equal(records.slice(records.indexOf('SELECT jsonb_build_object(')),
    page.slice(page.indexOf('SELECT jsonb_build_object(')).replace('FROM published v','FROM ranked v'))
})

test('record paging has the same read-only API and explicit grants as sprint paging',()=>{
  assert.match(sql,/CREATE FUNCTION public\.list_runnit_record_page\(\s*p_metric text,p_scope text,p_country text,p_city text,p_offset integer,p_limit integer DEFAULT 100\s*\)\s*RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='pg_catalog'/)
  assert.match(sql,/REVOKE ALL ON FUNCTION public\.list_runnit_record_page\(text,text,text,text,integer,integer\)\s*FROM PUBLIC,anon,authenticated,service_role;/)
  assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.list_runnit_record_page\(text,text,text,text,integer,integer\) TO anon,authenticated;/)
  assert.doesNotMatch(records,/\b(?:INSERT|UPDATE|DELETE|MERGE|EXECUTE|TRUNCATE)\b/i)
  const rehearsal=read('test_runner_podium.sql')
  assert.match(rehearsal,/FOREACH place IN ARRAY ARRAY\[100,101,280\]/)
  assert.match(rehearsal,/public\.list_beta_duel_leaderboard\(NULL,100\)/)
  assert.match(rehearsal,/ROLLBACK;[\s\S]*to_regprocedure\('public\.list_runnit_record_page\(text,text,text,text,integer,integer\)'\) IS NOT NULL/)
})
