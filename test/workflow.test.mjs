import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pipeline } from '../src/engine/pipeline.js';
import { validateImage } from '../src/engine/input.js';

test('overlapping jobs are rejected and phase failure releases the studio', async () => {
  const engine = new Pipeline();
  engine.phase = async () => {
    await assert.rejects(engine.run({ mode: 'image' }), /already running/);
    throw Error('test failure');
  };
  await assert.rejects(engine.run({ mode: 'image' }), /test failure/);
  assert.equal(engine.running, false);
});
test('raster header checks reject bogus types, excessive dimensions and oversized files', async () => {
  const png = (w, h) => {
    const b = new DataView(new ArrayBuffer(32));
    [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, w, h].forEach((v, i) => b.setUint32(i * 4, v));
    return new Blob([b], { type: 'image/png' });
  };
  await validateImage(png(4000, 4000));
  await assert.rejects(validateImage(png(4001, 4000)), /megapixels/);
  await assert.rejects(validateImage(png(8193, 1)), /megapixels/);
  await assert.rejects(validateImage(new Blob(['<svg/>'], { type: 'image/png' })), /dimensions/);
  await assert.rejects(validateImage({ size: 30e6 }), /20 MiB/);
});
