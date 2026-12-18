import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const flow = readFileSync(new URL('../.github/workflows/ios-preview.yml', import.meta.url), 'utf8');
const [prepare, simulator, signed] = flow.split(/^  (?:simulator|testflight_archive):$/m);
const steps = job => job.split('\n      - ');
const script = step => step.split('run: |\n')[1].replace(/^          /gm, '');
const filename = 'runnit-ios-project.tar.gz';

// Run only the archive handoff commands, with a tiny local project and no credentials.
function run(commands, cwd, env) {
  const result = spawnSync('bash', ['-e', '-c', commands], {
    cwd, env: { PATH: process.env.PATH, ...env }, stdio: 'ignore', timeout: 5000,
  });
  assert.ifError(result.error);
  return result.status;
}

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'ios-artifact-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = join(root, 'runnit-ios-input');
  const output = join(root, 'runnit-ios-preview');
  const source = join(root, 'prepare');
  const env = { RUNNER_TEMP: source, GITHUB_OUTPUT: join(root, 'outputs') };
  mkdirSync(join(source, 'runnit-ios-preview'), { recursive: true });
  mkdirSync(input);
  const producer = script(steps(prepare).find(step => step.includes('id: project_bundle')));
  const pack = producer.slice(producer.indexOf('tar -czf '));
  function archive(contents) {
    writeFileSync(join(source, 'runnit-ios-preview', 'marker'), contents);
    assert.equal(run(pack, source, env), 0);
    return readFileSync(join(source, filename));
  }
  const original = archive('approved');
  const digest = createHash('sha256').update(original).digest('hex');
  assert.equal(readFileSync(env.GITHUB_OUTPUT, 'utf8'), 'sha256=' + digest + '\n');
  return { root, input, output, original, digest, replacement: archive('different') };
}

test('prepare publishes the ID of the uploaded project and the hash of the inner tarball', () => {
  assert.ok(prepare.includes('project_artifact_id: ${{ steps.project_upload.outputs.artifact-id }}'));
  assert.ok(prepare.includes('project_sha256: ${{ steps.project_bundle.outputs.sha256 }}'));
  const upload = steps(prepare).find(step => step.includes('id: project_upload'));
  assert.match(upload, /^uses: actions\/upload-artifact@/);
  assert.ok(upload.includes('path: ${{ runner.temp }}/' + filename));
});

for (const [label, job] of [['simulator', simulator], ['TestFlight', signed]]) {
  test(label + ' downloads one artifact by ID and verifies it before extraction', t => {
    const all = steps(job);
    const downloads = all.filter(step => step.startsWith('uses: actions/download-artifact@'));
    assert.equal(downloads.length, 1);
    const [download] = downloads;
    const i = all.indexOf(download);
    const guard = all[i-1], extract = all[i+1];
    assert.ok(guard.includes('PROJECT_ARTIFACT_ID: ${{ needs.prepare.outputs.project_artifact_id }}'));
    assert.ok(download.includes('artifact-ids: ${{ needs.prepare.outputs.project_artifact_id }}'));
    assert.ok(download.includes('merge-multiple: true'));
    assert.doesNotMatch(download, /\n\s+(?:name|pattern):/);
    assert.ok(download.includes('path: ${{ runner.temp }}/runnit-ios-input'));
    assert.ok(extract.includes('working-directory: ${{ runner.temp }}/runnit-ios-input'));
    assert.ok(extract.includes('PROJECT_SHA256: ${{ needs.prepare.outputs.project_sha256 }}'));
    assert.doesNotMatch(all.slice(0, i+1).join('\n'), /tar -x|--compile-only|npm ci|secrets\./);

    const { root, input, output, original, digest, replacement } = project(t);
    for (const id of ['', '0', '1,2', '12x', '1234567890']) {
      assert.equal(run(script(guard), root, { PROJECT_ARTIFACT_ID: id }) === 0, id === '1234567890');
    }
    const unpack = hash => run(script(extract), input, { RUNNER_TEMP: root, PROJECT_SHA256: hash });
    const file = join(input, filename);
    writeFileSync(file, replacement);
    assert.notEqual(unpack(digest), 0);
    assert.ok(!existsSync(output));
    rmSync(file);
    const other = join(input, 'other');
    writeFileSync(other, original);
    symlinkSync(other, file);
    assert.notEqual(unpack(digest), 0);
    rmSync(file);
    writeFileSync(file, original);
    for (const bad of ['', digest.slice(1), digest + '\n']) assert.notEqual(unpack(bad), 0);
    assert.ok(!existsSync(output));
    assert.equal(unpack(digest), 0);
    assert.equal(readFileSync(join(output, 'marker'), 'utf8'), 'approved');
    assert.ok(!existsSync(join(output, 'other')));
  });
}
