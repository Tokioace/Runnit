import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jsx, jsxs } from 'react/jsx-runtime';
import ts from 'typescript';

const load = path => new Function('exports', 'require', ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.ReactJSX},
}).outputText);

// Model one lazy resolution per identity. The browser test aborts the actual
// built JS request during a two-account 60 m finish.
function fixture() {
  const component = {};
  let current, offline = true, requests = 0;
  const player = () => null;
  const hooks = {
    Suspense: 'suspense',
    useMemo: fn => fn(),
    useState(init) {
      current ??= init();
      return [current, update => { current = update(current); }];
    },
    lazy(importPlayer) {
      let result;
      return () => result ??= importPlayer().then(module => module.default);
    },
  };
  const panelModule = {};
  const resolveModule = name => {
    switch (name) {
      case 'react': return hooks;
      case 'react/jsx-runtime': return {jsx, jsxs};
      case '../../styles/accountReplay.css': return {};
      case '../../lib/raceTimeDisplay': return {preciseDuelFinish: () => false};
      case '../../lib/sprintGhost': return {decodeGhost: (_, run) => run};
      case '../../street/ui/ReplayPanel': return panelModule;
      case './SprintReplay':
        requests++;
        if (offline) throw new Error('asset unavailable');
        return {default:player};
      default: throw new Error(name);
    }
  };
  load('../src/street/ui/ReplayPanel.tsx')(panelModule, resolveModule);
  load('../src/components/race/AccountReplay.tsx')(component, resolveModule);
  const run = {timeMs:8500,points:[]};
  const render = extra => {
    const panel = component.default({mode:'duel',distance:60,userId:'a',run,ms:run.timeMs,...extra})?.props.children;
    if (!panel) return null;
    const element = panel.type(panel.props).props.children;
    return {element, key:panel.key, resolve:element.type};
  };
  return {render, player, requests:() => requests, reconnect:() => {offline = false;}, unmount:() => {current = undefined;}};
}

test('replay retry restores the paused run without restoring withdrawn peer data', async () => {
  const app = fixture();
  const ownTime = {current:2600};
  const first = app.render({ownTime,ghost:{timeMs:8300},rivalLook:{skin:1}});
  const error = await first.resolve();
  assert.equal(app.requests(),1);
  app.reconnect();
  const refreshed = app.render({ownTime});
  assert.equal(await refreshed.resolve(),error);
  assert.equal(app.requests(),1);
  const retry = error(refreshed.element.props).props.children[1];
  assert.equal(retry.props.children,'Replay erneut laden');
  retry.props.onClick();
  const next = app.render({ownTime});
  assert.equal(await next.resolve(),app.player);
  assert.equal(app.requests(),2);
  assert.equal(next.element.props.ownTime,ownTime);
  assert.equal(next.element.props.ghost,undefined);
  assert.equal(next.element.props.rivalLook,undefined);
  assert.equal(app.render({ownTime,rivalMs:8300}).resolve,next.resolve);
});

test('a failed attempt cannot poison a later account or bypass time validation', async () => {
  const app = fixture();
  const first = app.render();
  assert.notEqual(await first.resolve(),app.player);
  app.unmount();
  app.reconnect();
  assert.equal(app.render({userId:'b',ms:8100}),null);
  const second = app.render({userId:'b',mode:'solo',ghost:{timeMs:7800}});
  assert.notEqual(second.key,first.key);
  assert.equal(second.element.props.ghost,undefined);
  assert.equal(await second.resolve(),app.player);
  assert.equal(app.requests(),2);
});
