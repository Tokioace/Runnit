import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { setImmediate } from 'node:timers/promises';
import * as lifetime from '../src/lib/measurementLifetime.ts';
import * as validation from '../src/lib/accountDeletionRequest.ts';

const source = readFileSync(new URL('../src/components/profile/AccountDeletionPanel.tsx',import.meta.url),'utf8');

test('deletion panel retires old read and submit continuations',()=>{
 assert.match(source,/lifetime\.open\(\);\s*const controller = new AbortController\(\);\s*requestController\.current = controller;\s*const current = lifetime\.capture\(\);/);
 assert.match(source,/if \(current\(\)\) setRequest\(value\)/);
 assert.match(source,/if \(pendingRef.current \|\| !isDeletionConfirmation\(confirmation\)\) return;/);
 assert.match(source,/await requestAccountDeletion\(userId, confirmation, session, controller\.signal\);\s*if \(current\(\)\)/);
 assert.match(source,/lifetime\.close\(\);\s*controller\.abort\(\);/);
});

// Exercise the real panel callbacks and rendered markup with local hook
// scheduling. No DOM, account login or network is involved.
const load = new Function('exports','require',ts.transpileModule(source,{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
}).outputText);

function mount(t, read, session = new AbortController().signal) {
  const slots = [];
  let index = 0, writes = 0;
  const ref = initial => slots[index++] ??= {current:initial};
  const hooks = {
    useRef:ref,
    useState(initial) {
      const slot = ref(typeof initial==='function' ? initial() : initial);
      return [slot.current,value=>{slot.current=typeof value==='function'?value(slot.current):value;}];
    },
    useEffect(run,deps) {
      const slot = ref();
      if (!slot.deps || deps.some((value,i)=>value!==slot.deps[i])) {
        slot.cleanup?.(); slot.deps=deps; slot.cleanup=run();
      }
    },
  };
  t.after(()=>slots.forEach(slot=>slot.cleanup?.()));
  const db = {
    readAccountDeletionRequest:read,
    async requestAccountDeletion(){ writes++; throw Error('unconfirmed'); },
  };
  const exports = {};
  load(exports, name=>({
    react:hooks,'react/jsx-runtime':jsx,'../../lib/measurementLifetime':lifetime,
    '../../lib/accountDeletionRequest':validation,'../../db/accountDeletionRequest':db,
  })[name]);
  function render() {
    index=0;
    return exports.default({userId:'owner',session});
  }
  function find(type,node=render()) {
    if (node?.type===type) return node.props;
    for (const child of [node?.props?.children].flat()) {
      if (!child) continue;
      const found=find(type,child);
      if (found) return found;
    }
  }
  return {render,find,html:()=>renderToStaticMarkup(render()),writes:()=>writes};
}

test('uncertain submission replaces the form with a read-only retry and clears the typed confirmation',async t=>{
  const replies = [null, Error('offline'), null];
  const view = mount(t,async owner=>{
    assert.equal(owner,'owner');
    const result = replies.shift();
    if (result instanceof Error) throw result;
    return result;
  });
  view.render();
  await setImmediate();
  view.find('button').onClick();
  view.find('input').onChange({target:{value:'LÖSCHEN'}});
  const form=view.find('form');
  for(let i=0;i<2;i++) form.onSubmit({preventDefault(){}});
  await setImmediate();
  for(let i=0;i<2;i++) {
    const html = view.html();
    assert.match(html,/Eingang deiner Löschanfrage ist unklar/);
    assert.match(html,/Status prüfen/);
    assert.doesNotMatch(html,/<form|LÖSCHEN|Löschung beantragen/);
    view.find('button').onClick();
    view.render();
    await setImmediate();
  }
  assert.match(view.html(),/keine Löschanfrage/);
  view.find('button').onClick();
  assert.equal(view.find('input').value,'');
  assert.match(view.html(),/type="submit" disabled/);
  assert.equal(view.writes(),1);
  assert.equal(replies.length,0);
});

test('retiring the login aborts the panel and invalidates a previously confirmed form synchronously',async t=>{
  const login = new AbortController();
  let panel;
  const view = mount(t,async (owner,session,signal)=>{
    assert.equal(session,login.signal);
    panel=signal;
    return null;
  },login.signal);
  view.render();
  await setImmediate();
  view.find('button').onClick();
  view.find('input').onChange({target:{value:'LÖSCHEN'}});
  const form=view.find('form');
  login.abort();
  assert.equal(panel.aborted,true);
  form.onSubmit({preventDefault(){}});
  assert.equal(view.writes(),0);
  assert.equal(view.html(),'');
});
