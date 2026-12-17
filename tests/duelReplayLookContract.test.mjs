import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { choices } from '../src/street/motion/settings.ts';

const read = name => readFileSync(new URL('../db/release-candidates/' + name, import.meta.url), 'utf8');

test('private duel replay accepts exactly the published Creator index ranges', () => {
  const keys = ['model','face','skin','hair','tint','build','top','legs','shoes','accessory','accent','fabric'];
  const sizes = keys.map(key => choices[key].length);
  const validator = read('duel_replay.sql').split('$validate$')[1];
  const bounds = /sizes constant integer\[\]:=ARRAY(\[[0-9,]+\]);/.exec(validator);
  assert.deepEqual(JSON.parse(bounds[1]), sizes);
  const example = /SET LOCAL test\.look='([^']+)';/.exec(read('test_duel_replay.sql'));
  assert.deepEqual(JSON.parse(example[1]), sizes.map(count => count - 1));
});
