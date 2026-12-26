import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const coreWorkflows = [
  'quality.yml',
  'codeql.yml',
  'dependency-security.yml',
  'duel-sql-validation.yml',
];

test('every core workflow checks pull requests targeting develop and main', () => {
  for (const name of coreWorkflows) {
    const workflow = read('.github/workflows/' + name);
    const trigger = workflow.match(/^  pull_request:\n    branches: \[([^\n]+)\]/m);
    assert.ok(trigger, name + ': expected explicit pull request branches');
    const branches = trigger[1].split(',').map(value => value.trim());
    assert.ok(branches.includes('develop'), name + ': develop must be checked');
    assert.ok(branches.includes('main'), name + ': main release PR must be checked');
  }
});

test('main commits receive the strict dependency audit without an exception', () => {
  const workflow = read('.github/workflows/dependency-security.yml');
  assert.match(workflow, /^  push:\n    branches: \[develop, main, /m);
  assert.match(workflow, /npm audit --omit=dev --audit-level=high/);
  assert.match(workflow, /node scripts\/dependency-audit\.mjs/);
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/);
});

test('native simulator and connected test preview stay manual opt-ins', () => {
  const workflow = read('.github/workflows/ios-preview.yml');
  assert.match(workflow, /github.event_name == 'workflow_dispatch' && inputs.build_simulator/);
  assert.match(workflow, /github.event_name == 'workflow_dispatch' && inputs.test_backend/);
});

test('native preview preparation covers shared build inputs and both release target branches', () => {
  const workflow = read('.github/workflows/ios-preview.yml');
  const trigger = workflow.match(/^  pull_request:\n([\s\S]*?)(?=^  push:)/m);
  assert.ok(trigger, 'missing native preview PR trigger');
  assert.match(trigger[1], /^    branches: \[develop, main\]$/m);
  const paths = [...trigger[1].matchAll(/^      - '([^']+)'$/gm)].map(match => match[1]);
  for (const path of [
    'native/ios-preview/**', '.github/workflows/ios-preview.yml',
    'scripts/build-ios-preview.sh', 'scripts/build-native-preview-web.mjs', 'scripts/check-ios-backend.mjs', 'scripts/synthetic-test-target.mjs',
    'scripts/verify-ios-project.py', 'scripts/smoke-ios-preview.sh', 'scripts/install-ios-vault.py',
    'src/**', 'public/**', 'index.html', 'package.json', 'package-lock.json',
    'vite.config.*', 'tsconfig*.json', 'tailwind.config.*', 'postcss.config.*'
  ]) assert.ok(paths.includes(path), 'missing native build input: ' + path);
  assert.ok(paths.every(path => !path.startsWith('!')), 'native build inputs must not be excluded');
});


test('mandatory CodeQL check keeps its existing name and supported scanner', () => {
  const workflow = read('.github/workflows/codeql.yml');
  assert.match(workflow, /^    name: CodeQL JavaScript\/TypeScript scan$/m);
  assert.match(workflow, /uses: github\/codeql-action\/init@v4\s*$/m);
  assert.match(workflow, /uses: github\/codeql-action\/analyze@v4\s*$/m);
  assert.doesNotMatch(workflow, /github\/codeql-action\/[^\s]+@v3\b/);
  assert.match(workflow, /queries: security-and-quality/);
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/);
});


test('release workflows use commit-pinned Node 24 action revisions', () => {
  const expected = {
    'checkout': 'fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09',
    'setup-node': 'a0853c24544627f65ddf259abe73b1d18a591444',
    'upload-artifact': 'b7c566a772e6b6bfb58ed0dc250532a479d7789f',
    'download-artifact': '37930b1c2abaa49bbe596cd826c3c89aef350131',
  };
  const seen = new Set();
  for (const name of [...coreWorkflows, 'ios-preview.yml']) {
    const workflow = read('.github/workflows/' + name);
    for (const match of workflow.matchAll(/uses: actions\/(checkout|setup-node|upload-artifact|download-artifact)@([^\s]+)/g)) {
      assert.equal(match[2], expected[match[1]], name + ': unexpected action revision');
      seen.add(match[1]);
    }
    for (const version of workflow.matchAll(/node-version: '([^']+)'/g))
      assert.equal(version[1], '22', name + ': application Node version must remain unchanged');
  }
  assert.deepEqual([...seen].sort(), Object.keys(expected).sort());
});


test('all mandatory release checks also run on the actual integrated main commit', () => {
  for (const name of coreWorkflows) {
    const workflow = read('.github/workflows/' + name);
    const push = workflow.match(/^  push:\n([\s\S]*?)(?=^  \w|^\S)/m);
    assert.ok(push, name + ': missing push trigger');
    const branches = push[1].match(/^    branches: \[([^\n]+)\]/m);
    if (branches) {
      assert.ok(branches[1].split(',').map(value => value.trim()).includes('main'), name + ': main push missing');
    } else {
      assert.match(push[1], /^      - main$/m, name + ': main push missing');
    }
  }
});

test('branch pushes independently trigger all development validation checks', () => {
  const expected = ['develop', 'main', 'development/**', 'feature/**', 'fix/**', 'ci/**'];
  for (const name of [...coreWorkflows, 'ios-preview.yml']) {
    const source = read('.github/workflows/' + name);
    const trigger = source.match(/^  push:\n([\s\S]*?)(?=^  \w|^\S)/m);
    assert.ok(trigger, name + ': missing push trigger');
    const inline = trigger[1].match(/^    branches: \[([^\n]+)\]/m);
    const block = trigger[1].match(/^    branches:\n((?:      - [^\n]+\n?)+)/m);
    const branches = (inline ? inline[1].split(',') : (block?.[1] ?? '').trim().split('\n').map(line => line.trim().slice(2))).map(value => value.trim().replace(/^'|'$/g, ''));
    assert.deepEqual(branches.sort(), [...expected].sort(), name);
  }
  const native = read('.github/workflows/ios-preview.yml');
  const prPaths = native.match(/^  pull_request:\n[\s\S]*?^    paths:\n([\s\S]*?)(?=^  push:)/m);
  const pushPaths = native.match(/^  push:\n[\s\S]*?^    paths:\n([\s\S]*?)(?=^  workflow_dispatch:)/m);
  assert.ok(prPaths && pushPaths, 'native path filters required');
  assert.equal(pushPaths[1], prPaths[1]);
  const archive = native.split('  testflight_archive:')[1];
  assert.ok(archive, 'signed archive job required');
  const synthetic = '(inputs.test_backend && !inputs.internal_beta && !inputs.upload_testflight)';
  const beta = "(inputs.internal_beta && !inputs.test_backend && (!inputs.upload_testflight || github.run_attempt == '1'))";
  assert.equal(archive.match(/^    if: (.+)$/m)?.[1],
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/develop' && inputs.build_testflight && !inputs.build_simulator && " +
    `(${synthetic} || ${beta})`);
  assert.match(archive, /^    needs: prepare$/m);
  const prepare = native.split('  simulator:')[0];
  const gate = prepare.indexOf('run: node scripts/build-native-preview-web.mjs --validate-dispatch');
  assert.ok(gate > 0 && gate < prepare.indexOf('- run: npm ci'));
  assert.match(prepare.slice(0,gate), /RUNNIT_NATIVE_INTERNAL_BETA: \$\{\{ inputs.internal_beta \}\}/);
  const dispatch = read('scripts/build-native-preview-web.mjs');
  assert.match(dispatch, /if\(internalBeta&&\(!signed\|\|connected\|\|simulator\)\)throw Error/);
});
