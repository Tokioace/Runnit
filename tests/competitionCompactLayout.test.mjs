import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const styles = read('src/styles/accountRankings.css');
const shared = read('src/street/social/social.css');
const screen = read('src/screens/LeaderboardScreen.tsx');

test('results use content-sized rows inside a scrollable street panel', () => {
  assert.match(shared, /\.soc-results \{[^}]*overflow:auto;[^}]*align-content:start;/);
  assert.match(screen, /rows\.filter\(row=>row\.rank_position<=10\)\.slice\(0,10\)/);
  assert.match(screen, /className="soc-results" role="tabpanel" tabIndex=\{0\}/);
  assert.match(styles, /\.record-board \.soc-grow b \{[^}]*text-overflow:ellipsis/);
});

test('rival summaries show recorded races and skip empty rows', () => {
  assert.match(screen, /summarizeRivals\(history\.races\)/);
  assert.match(screen, /!!rivals.length&&<section/);
  assert.match(screen, /!!finished.length&&<section/);
  assert.match(screen, /!r.archivedPersonal&&r.outcome!=='pending'/);
});

test('new duel and archive have separate controls, only records offer historical distances', () => {
  assert.match(screen, /className="aero-cta" to="\/map"/);
  assert.match(screen, /RECORDED_DISTANCES\.map/);
  assert.match(screen, /d===75\?'Archiv'/);
  assert.doesNotMatch(screen, /\/map\?distance=/);
});

test('the existing Supabase data sources are shared with Street navigation', () => {
  assert.match(screen, /list_beta_duel_leaderboard/);
  assert.match(screen, /list_beta_runnit_records/);
  assert.doesNotMatch(screen, /<BottomNav/);
  assert.match(read('src/street/ui/Nav.tsx'), /aero-dock/);
});

test('single race and win use the correct singular German labels', () => {
  assert.match(screen, /function countLabel\(count:number,singular:string,plural:string\)/);
  assert.match(screen, /count===1\?singular:plural/);
  assert.match(screen, /countLabel\(history\.totals\.completedDuels,'Duell','Duelle'\)/);
  assert.match(screen, /countLabel\(history\.totals\.wins,'Sieg','Siege'\)/);
  assert.match(screen, /countLabel\(rival\.wins,'Sieg','Siege'\)/);
});
