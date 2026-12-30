import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const styles = read('src/styles/accountRankings.css');
const shared = read('src/street/social/social.css');
const screen = read('src/screens/LeaderboardScreen.tsx');

test('results use content-sized rows inside a scrollable street panel', () => {
  assert.match(shared, /\.soc-results \{[^}]*overflow:auto;[^}]*align-content:start;/);
  assert.match(screen, /rows\.filter\(row=>row\.rank_position<=limit\)/);
  const panel=read('src/screens/RankingPanel.tsx');
  assert.match(screen, /<RankingPanel panel=\{contentRef\}[^>]*role="tabpanel" tabIndex=\{0\} id="competition-panel"/);
  assert.match(panel, /<div \{\.\.\.props\} id=\{id\} ref=\{panel\} className="soc-results"/);
  assert.match(panel, /role="scrollbar" aria-controls=\{id\}/);
  assert.match(styles, /\.record-board \.soc-grow b \{[^}]*text-overflow:ellipsis/);
});

test('compact public and private ranking notes wrap inside the scrolling results in either orientation', () => {
  const compact = new Set();
  postcss.parse(styles).walkRules(/\.soc-results > \.soc-note$/, rule => {
    if (rule.parent.params?.replaceAll(' ', '') !== '(max-height:690px)') return;
    rule.walkDecls('padding', decl => {
      if (parseFloat(decl.value) <= 4) {
        for (const selector of rule.selector.match(/\.account-\w+/g) ?? []) compact.add(selector);
      }
    });
  });
  assert.deepEqual(compact, new Set(['.account-rankings', '.account-records']));
  assert.match(screen, /<p className="soc-note">\{historyScope\}<\/p>/);
  assert.match(screen, /<p className="soc-note">\{fieldLimit!==undefined&&rows\.length>=fieldLimit&&<>Top \{fieldLimit\} · <\/>\}Öffentliche Rangliste .*Noch nicht manipulationssicher/);
});

test('rival summaries show recorded races and skip empty rows', () => {
  assert.match(screen, /summarizeRivals\(history\.races\)/);
  assert.match(screen, /!!rivals.length&&<section/);
  assert.match(screen, /!!finished.length&&<section/);
  assert.match(screen, /!r.archivedPersonal&&r.outcome!=='pending'/);
});

test('duels and records offer only current sprints', () => {
  assert.match(screen, /className="aero-cta" to=\{destinations\.duel\}/);
  assert.match(screen, /SPRINT_DISTANCES\.map/);
  assert.doesNotMatch(screen, /Archiv|RECORDED_DISTANCES/);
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
