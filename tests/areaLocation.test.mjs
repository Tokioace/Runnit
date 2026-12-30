import test from 'node:test';
import assert from 'node:assert/strict';
import { locateArea } from '../src/lib/areaLocation.ts';

const fix = (latitude = 48.123456, longitude = -9.123876, timestamp = Date.now()) =>
  ({ coords: { latitude, longitude }, timestamp });
const flush = () => new Promise(resolve => setImmediate(resolve));

function setup(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100_000 });
  const reads = [], calls = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { geolocation: {
      getCurrentPosition(success, failure, options) { reads.push({ success, failure, options }); },
    } },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
    else delete globalThis.navigator;
  });
  const provider = { async locate(...args) { calls.push(args); return null; } };
  const controller = new AbortController();
  const start = () => locateArea(provider, controller.signal);
  return { reads, calls, provider, controller, start };
}

test('one explicit area request forwards only rounded coordinates once, including a no-match result', async t => {
  const { reads, calls, start } = setup(t);
  assert.equal(reads.length, 0);
  const result = start();
  assert.equal(reads.length, 1);
  assert.deepEqual(reads[0].options, { enableHighAccuracy: false, maximumAge: 0, timeout: 10_000 });
  reads[0].success(fix());
  reads[0].success(fix(45, 10));
  assert.equal(await result, null);
  t.mock.timers.tick(60_000);
  assert.equal(reads.length, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 2), [48.123, -9.124]);
  assert.equal(calls[0][2].aborted, false);
});

test('a fresh fix returns a country-only match without inventing a city', async t => {
  const { reads, provider, start } = setup(t);
  const hit = { region: { countryCode: 'DE', countryName: 'Deutschland', cityId: null, cityName: null }, context: '' };
  provider.locate = async () => hit;
  const result = start();
  reads[0].success(fix(48, 9));
  assert.deepEqual(await result, hit);
});

test('invalid, future and stale fixes, denial and unsupported devices never contact the provider', async t => {
  const { reads, calls, start } = setup(t);
  for (const point of [fix(NaN), fix(91), fix(-90.0001), fix(0, Infinity), fix(0, -181),
    fix(0, 0, NaN), fix(0, 0, 100_001), fix(0, 0, 89_999), fix(0, 0, 0)]) {
    const result = start();
    reads.at(-1).success(point);
    await assert.rejects(result);
  }
  const denied = start();
  reads.at(-1).failure({ code: 1 });
  await assert.rejects(denied);
  delete navigator.geolocation;
  await assert.rejects(start());
  assert.equal(calls.length, 0);
});

test('cancellation before, during and immediately after the GPS callback blocks any lookup', async t => {
  const { reads, calls, controller, start, provider } = setup(t);
  const first = start();
  controller.abort();
  reads[0].success(fix());
  await assert.rejects(first, /aborted/);
  await assert.rejects(start(), /aborted/);
  assert.equal(reads.length, 1);
  const next = new AbortController();
  const second = locateArea(provider, next.signal);
  reads[1].success(fix());
  next.abort();
  await assert.rejects(second, /aborted/);
  assert.equal(calls.length, 0);
});

test('a late permission response cannot send coordinates even if OS timers were suspended', async t => {
  const { reads, calls, start } = setup(t);
  const pending = start();
  t.mock.timers.tick(15_000);
  await assert.rejects(pending, /deadline/);
  reads[0].success(fix());
  await flush();
  const delayed = start();
  t.mock.timers.setTime(Date.now() + 16_000);
  reads[1].success(fix());
  await assert.rejects(delayed);
  assert.equal(calls.length, 0);
});

for (const mode of ['abort', 'timeout']) {
  test('a stalled reverse lookup is retired on ' + mode, async t => {
    const { reads, provider, controller, start } = setup(t);
    let request, finish;
    provider.locate = (_lat, _lon, signal) => {
      request = signal;
      return new Promise(resolve => { finish = resolve; });
    };
    const pending = start();
    t.mock.timers.tick(8_000);
    reads[0].success(fix());
    await flush();
    assert.equal(request.aborted, false);
    if (mode === 'abort') controller.abort();
    else t.mock.timers.tick(7_000);
    await assert.rejects(pending, mode === 'abort' ? /aborted/ : /deadline/);
    assert.equal(request.aborted, true);
    finish({ region: {}, context: '' });
    await flush();
  });
}
