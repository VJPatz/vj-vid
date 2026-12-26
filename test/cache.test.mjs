import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WeightCache, BACKEND } from '../src/engine/cache.js';
import { missingBytes } from '../src/engine/capability.js';
import { sdTurboFileList } from '../src/engine/registry.js';

test('model estimates share the full UNet and VAE across profiles', () => {
  const full = sdTurboFileList().map((f) => ({ key: f.key, complete: true, bytes: f.approxBytes }));
  assert.equal(missingBytes('image', true, full), 265603152);
  assert.equal(missingBytes('rife', false, full), 21458882);
  assert.equal(missingBytes('image', true, []), 2098127665);
});
test('truncated body cannot be a cache hit', async (t) => {
  const cache = new WeightCache(BACKEND.MEMORY);
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(6)));
  await assert.rejects(cache.fetchWithCache({ urls: ['https://example.org/'], key: 'x', approxBytes: 10 }));
  assert.equal(await cache.has('x'), false);
});
for (const resume of [true, false])
  test('partial OPFS model with ' + (resume ? '206 continuation' : '200 restart'), async (t) => {
    const data = Uint8Array.of(3, 4, 0, 0);
    const file = {
      getFile: async () => ({ size: 2 }),
      createSyncAccessHandle: async () => ({
        truncate: (size) => data.fill(0, size),
        write: (v, { at }) => {
          data.set(v, at);
          return v.length;
        },
        flush() {},
        close() {},
      }),
    };
    const cache = new WeightCache(BACKEND.OPFS, { dir: { getFileHandle: async () => file } });
    cache._readMeta = async () => ({ complete: false, url: 'x', totalBytes: 4 });
    cache._readData = async () => data;
    cache._writeMeta = async () => {};
    t.mock.method(globalThis, 'fetch', async (_, opts) => {
      assert.equal(opts.headers.Range, 'bytes=2-');
      return resume
        ? new Response(Uint8Array.of(5, 6), { status: 206, headers: { 'content-range': 'bytes 2-3/4' } })
        : new Response(Uint8Array.of(1, 2, 5, 6));
    });
    const bytes = await cache._download({ url: 'x', key: 'test', total: 4 });
    assert.deepEqual([...bytes], resume ? [3, 4, 5, 6] : [1, 2, 5, 6]);
  });

test('same-size tampering evicts the cached bytes', async () => {
  const cache = new WeightCache(BACKEND.MEMORY),
    key = 'rife/model';
  await cache._writeData(key, new Uint8Array(4));
  await cache._writeMeta(key, { complete: true, totalBytes: 4 });
  await assert.rejects(cache.fetchWithCache({ key, urls: ['x'], approxBytes: 4 }), /Integrity check failed/);
  assert.equal(await cache.has(key), false);
  assert.equal(await cache._readData(key), null);
});
test('a continuation with an incorrect byte range cannot be appended', async (t) => {
  const file = {
    getFile: async () => ({ size: 2 }),
    createSyncAccessHandle() {
      throw Error('unexpected write');
    },
  };
  const cache = new WeightCache(BACKEND.OPFS, { dir: { getFileHandle: async () => file } });
  cache._readMeta = async () => ({ complete: false, url: 'x', totalBytes: 4 });
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(Uint8Array.of(1, 2), { status: 206, headers: { 'content-range': 'bytes 0-1/4' } }),
  );
  await assert.rejects(cache._download({ url: 'x', key: 'test', total: 4 }), /Unexpected byte range/);
});
