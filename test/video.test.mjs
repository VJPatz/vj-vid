import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderer, sampleTime, dissolve } from '../src/engine/transition.js';
import { mulberry32, gaussianNoise } from '../src/core/rng.js';

test('all exports preserve sources and the reviewed frame with increasing sample times', () => {
  for (const fps of [8, 12])
    for (const duration of [1, 2, 3]) {
      const total = duration * fps;
      const times = Array.from({ length: total }, (_, i) => sampleTime(i, total));
      assert.deepEqual(
        times.filter((t) => [0, 0.5, 1].includes(t)),
        [0, 0.5, 1],
      );
      assert.ok(times.every((t, i) => !i || t > times[i - 1]));
      const render = renderer([{ data: 'A' }, { data: 'B' }], { data: 'approved' }, (a, b, t) => {
        assert.deepEqual([a, b], ['A', 'B']);
        return t;
      });
      const frames = times.map((_, i) => render(i, total));
      assert.equal(frames[0], 'A');
      assert.equal(frames.at(-1), 'B');
      assert.equal(frames[total / 2], 'approved');
    }
});
test('dissolve midpoint is a symmetric channel average', () => {
  const a = [0, 240, 30, 255],
    b = [200, 0, 40, 255];
  assert.deepEqual([...dissolve(a, b, 0.5)], [100, 120, 35, 255]);
  assert.deepEqual(dissolve(a, b, 0.25), dissolve(b, a, 0.75));
});
test('rng is deterministic and seed-stable', () => {
  const r1 = mulberry32(123);
  const r2 = mulberry32(123);
  for (let i = 0; i < 100; i += 1) assert.equal(r1(), r2());

  const g1 = gaussianNoise(1000, 5);
  const g2 = gaussianNoise(1000, 5);
  assert.deepEqual(g1, g2);
});

import { pairType } from '../src/engine/transition.js';
test('pair check separates duplicates and exposure changes from displaced content', () => {
  const a = Uint8ClampedArray.from([20, 40, 60, 255, 80, 100, 120, 255, 200, 220, 240, 255]);
  assert.equal(pairType(a, a), 'same');
  assert.equal(
    pairType(
      a,
      a.map((v, i) => (i % 4 === 3 ? v : v / 2)),
    ),
    'lighting',
  );
  assert.equal(pairType(a, Uint8ClampedArray.from([...a.slice(4), ...a.slice(0, 4)])), 'unknown');
});

test('five keyframes survive at their nearest timestamps with 19 adjacent predictions', () => {
  const frames = Array.from({ length: 5 }, (_, data) => ({ data }));
  let calls = 0;
  const render = renderer(frames, null, (a, b, t) => {
    calls++;
    assert.equal(b, a + 1);
    assert.ok(t > 0 && t < 1);
    return a + t;
  });
  const result = Array.from({ length: 24 }, (_, i) => render(i, 24));
  assert.deepEqual(
    [0, 6, 12, 17, 23].map((i) => result[i]),
    [0, 1, 2, 3, 4],
  );
  assert.equal(calls, 19);
});
