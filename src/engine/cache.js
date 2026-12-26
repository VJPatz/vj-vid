import { verifyBytes } from './integrity.js';
/**
 * Weight cache — on-demand downloads + persistent cache.
 * Backends: OPFS (resumable) > Cache API (resume-on-restart only) > memory (session-only).
 * A `.meta` sidecar tracks completion + pinned URL/length so a stale partial is discarded, not spliced.
 */

import { CODES, SMError, throwIfAborted } from '../core/errors.js';
import { logger } from '../core/log.js';

const DIR = 'vj_vid-weights';
const CACHE = 'vj_vid-weights-v1';
const META = '.meta.json';

export const BACKEND = Object.freeze({ OPFS: 'opfs', CACHE: 'cache', MEMORY: 'memory' });

export class WeightCache {
  constructor(backend, handles = {}) {
    this.backend = backend;
    this._dir = handles.dir ?? null;
    this._cache = handles.cache ?? null;
    this._mem = new Map();
    this._log = logger.child('cache');
  }

  get canResume() {
    return this.backend === BACKEND.OPFS;
  }
  get persistent() {
    return this.backend !== BACKEND.MEMORY;
  }

  static async open() {
    try {
      if (navigator.storage?.getDirectory) {
        const root = await navigator.storage.getDirectory();
        const dir = await root.getDirectoryHandle(DIR, { create: true });
        const probe = await dir.getFileHandle('.probe', { create: true });
        const w = await probe.createWritable();
        await w.write(new Uint8Array([1]));
        await w.close();
        await dir.removeEntry('.probe').catch(() => {});
        return new WeightCache(BACKEND.OPFS, { dir });
      }
    } catch (err) {
      logger.child('cache').warn('OPFS unavailable', { error: String(err?.message ?? err) });
    }
    try {
      if (typeof caches !== 'undefined')
        return new WeightCache(BACKEND.CACHE, { cache: await caches.open(CACHE) });
    } catch (err) {
      logger.child('cache').warn('Cache API unavailable', { error: String(err?.message ?? err) });
    }
    logger.child('cache').warn('no persistent storage — weights re-download each session');
    return new WeightCache(BACKEND.MEMORY);
  }

  async has(key) {
    return Boolean((await this._readMeta(key))?.complete);
  }

  /** True only if every given key is already fully cached. */
  async hasAll(keys) {
    for (const key of keys) {
      if (!(await this.has(key))) return false;
    }
    return true;
  }

  async get(key) {
    const meta = await this._readMeta(key);
    if (!meta?.complete) return null;
    const bytes = await this._readData(key);
    if (!bytes) return null;
    if (typeof meta.totalBytes === 'number' && meta.totalBytes > 0 && bytes.byteLength !== meta.totalBytes) {
      this._log.warn('cached size mismatch — discarding', { key });
      await this.delete(key);
      return null;
    }
    return bytes;
  }

  /** Read the pinned file, resuming a partial transfer where supported. */
  async fetchWithCache({ urls, key, approxBytes = 0, onProgress = null, signal = null }) {
    throwIfAborted(signal);
    const verify = async (data) => {
      try {
        verifyBytes(key, data, onProgress);
      } catch (error) {
        await this.delete(key);
        throw error;
      }
    };
    const meta = await this._readMeta(key);
    if (meta?.complete && meta.totalBytes !== approxBytes) await this.delete(key);
    if (meta?.complete) onProgress?.({ key, phase: 'reading', fraction: 0, loaded: 0, total: approxBytes });
    const cached = await this.get(key);
    if (cached && (!approxBytes || cached.byteLength === approxBytes)) {
      await verify(cached);
      onProgress?.({
        key,
        phase: 'cached',
        loaded: cached.byteLength,
        total: cached.byteLength,
        fraction: 1,
      });
      return cached;
    }

    const [url] = urls;
    const total = approxBytes;
    if (!total) throw Error('Model size missing from registry.');
    const bytes = await this._download({ url, key, total, onProgress, signal });
    if ((total && bytes.length !== total) || looksLikeHtml(bytes)) {
      await this.delete(key);
      throw new SMError(CODES.E_SIZE_MISMATCH, 'Unexpected model content. Try again.');
    }
    await verify(bytes);
    await this._writeMeta(key, {
      complete: true,
      totalBytes: bytes.byteLength,

      url,
      at: Date.now(),
    });
    onProgress?.({ key, phase: 'complete', loaded: bytes.byteLength, total: bytes.byteLength, fraction: 1 });
    return bytes;
  }

  async delete(key) {
    try {
      if (this.backend === BACKEND.OPFS) {
        await this._dir.removeEntry(enc(key)).catch(() => {});
        await this._dir.removeEntry(enc(key) + META).catch(() => {});
      } else if (this.backend === BACKEND.CACHE) {
        await this._cache.delete(cacheUrl(key));
        await this._cache.delete(cacheUrl(key + META));
      } else {
        this._mem.delete(key);
        this._mem.delete(key + META);
      }
      return true;
    } catch {
      return false;
    }
  }

  async list() {
    const out = [];
    try {
      if (this.backend === BACKEND.OPFS) {
        for await (const [name, handle] of this._dir.entries()) {
          if (name.endsWith(META) || name.startsWith('.')) continue;
          const file = await handle.getFile();
          const meta = await this._readMeta(dec(name));
          out.push({ key: dec(name), bytes: file.size, complete: Boolean(meta?.complete) });
        }
      } else if (this.backend === BACKEND.CACHE) {
        for (const req of await this._cache.keys()) {
          const key = dec(decodeURIComponent(new URL(req.url).pathname.replace(/^\//, '')));
          if (key.endsWith(META)) continue;
          const meta = await this._readMeta(key);
          out.push({ key, bytes: meta?.totalBytes || 0, complete: Boolean(meta?.complete) });
        }
      } else {
        for (const [key, val] of this._mem) {
          if (key.endsWith(META)) continue;
          out.push({ key, bytes: val.byteLength ?? 0, complete: true });
        }
      }
    } catch (err) {
      this._log.warn('list failed', { error: String(err?.message ?? err) });
    }
    return out.sort((a, b) => (a.key < b.key ? -1 : 1));
  }

  async totalBytes() {
    return (await this.list()).reduce((s, e) => s + e.bytes, 0);
  }

  async clear() {
    let n = 0;
    for (const e of await this.list()) if (await this.delete(e.key)) n += 1;
    return n;
  }

  async quota() {
    try {
      const est = await navigator.storage?.estimate?.();
      return est ? { usage: est.usage ?? null, quota: est.quota ?? null } : null;
    } catch {
      return null;
    }
  }

  async requestPersistence() {
    try {
      if (await navigator.storage?.persisted?.()) return true;
      return Boolean(await navigator.storage?.persist?.());
    } catch {
      return false;
    }
  }

  /* ---------------------------------------------------------------- */

  // Stream a single request to disk. A new job can resume a partial file
  // against the same pinned revision. Range ignored means restart from zero.
  async _download({ url, key, total, onProgress, signal }) {
    const started = Date.now();
    const handle = this.canResume ? await this._dir.getFileHandle(enc(key), { create: true }) : null;
    const direct = typeof handle?.createSyncAccessHandle === 'function';
    const meta = await this._readMeta(key);
    let offset =
      direct && !meta?.complete && meta?.url === url && meta.totalBytes === total
        ? (await handle.getFile()).size
        : 0;
    if (offset >= total) offset = 0;
    const request = (start) =>
      fetch(url, { headers: start ? { Range: 'bytes=' + start + '-' } : {}, signal: signal ?? undefined });
    let res;
    try {
      res = await request(offset);
      // Some CORS configurations hide Content-Range. Restart instead of
      // appending unverifiable bytes or leaving a permanently stuck partial.
      if (
        offset &&
        ([400, 403, 416].includes(res.status) || (res.status === 206 && !res.headers.get('content-range')))
      ) {
        await res.body?.cancel();
        offset = 0;
        res = await request(0);
      }
    } catch {
      throw Error('Model download failed. Check your connection and try again.');
    }
    if (res.status === 200) offset = 0;
    else if (res.status === 206) {
      const range = res.headers.get('content-range');
      if (range !== 'bytes ' + offset + '-' + (total - 1) + '/' + total) {
        await res.body?.cancel();
        throw Error('Unexpected byte range from model host.');
      }
    } else throw Error('Model host returned HTTP ' + res.status + '. Try again later.');
    const length = Number(res.headers.get('content-length'));
    if (
      (length && length !== total - offset) ||
      !res.body ||
      res.headers.get('content-type')?.includes('text/html')
    ) {
      await res.body?.cancel();
      throw Error('Unexpected model response. Please retry.');
    }
    const reader = res.body.getReader();
    const writer = direct ? await handle.createSyncAccessHandle() : null;
    let buffer;
    try {
      if (writer) {
        writer.truncate(offset);
        await this._writeMeta(key, { complete: false, url, totalBytes: total });
      } else buffer = new Uint8Array(total);
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > total) throw Error('Invalid download size.');
        if (writer) {
          if (writer.write(value, { at: offset }) !== value.length)
            throw Error('Unable to write model. Check available browser storage.');
        } else buffer.set(value, offset);
        offset += value.length;
        emit(onProgress, { key, phase: 'downloading', loaded: offset, total, started });
      }
      if (offset !== total) throw Error('Incomplete download. Retry to continue.');
      writer?.flush();
    } catch (e) {
      await reader.cancel().catch(() => {});
      throw e;
    } finally {
      writer?.close();
    }
    if (writer) {
      const bytes = await this._readData(key);
      if (!bytes) throw Error('Unable to load cached weights. Close other heavy apps and try again.');
      return bytes;
    }
    await this._writeData(key, buffer);
    return buffer;
  }

  async _readData(key) {
    if (this.backend === BACKEND.OPFS) {
      try {
        const h = await this._dir.getFileHandle(enc(key));
        const file = await h.getFile();
        const info = await this._readMeta(key);
        if (info && file.size !== info.totalBytes) return null;
        const bytes = new Uint8Array(file.size);
        const block = 4 * 1024 * 1024;
        for (let i = 0; i < file.size; i += block) {
          const chunk = await file.slice(i, i + block).arrayBuffer();
          bytes.set(new Uint8Array(chunk), i);
        }
        return bytes;
      } catch {
        return null;
      }
    }
    if (this.backend === BACKEND.CACHE) {
      const res = await this._cache.match(cacheUrl(key));
      return res ? new Uint8Array(await res.arrayBuffer()) : null;
    }
    return this._mem.get(key) ?? null;
  }

  async _writeData(key, bytes) {
    if (this.backend === BACKEND.OPFS) {
      const h = await this._dir.getFileHandle(enc(key), { create: true });
      const w = await h.createWritable();
      await w.write(bytes);
      await w.close();
      return;
    }
    if (this.backend === BACKEND.CACHE) {
      await this._cache.put(
        cacheUrl(key),
        new Response(bytes, {
          headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes.byteLength) },
        }),
      );
      return;
    }
    this._mem.set(key, bytes);
  }

  async _readMeta(key) {
    try {
      if (this.backend === BACKEND.OPFS) {
        const h = await this._dir.getFileHandle(enc(key) + META);
        return JSON.parse(await (await h.getFile()).text());
      }
      if (this.backend === BACKEND.CACHE) {
        const res = await this._cache.match(cacheUrl(key + META));
        return res ? await res.json() : null;
      }
      return this._mem.get(key + META) ?? null;
    } catch {
      return null;
    }
  }

  async _writeMeta(key, meta) {
    try {
      if (this.backend === BACKEND.OPFS) {
        const h = await this._dir.getFileHandle(enc(key) + META, { create: true });
        const w = await h.createWritable();
        await w.write(new TextEncoder().encode(JSON.stringify(meta)));
        await w.close();
        return;
      }
      if (this.backend === BACKEND.CACHE) {
        await this._cache.put(
          cacheUrl(key + META),
          new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }),
        );
        return;
      }
      this._mem.set(key + META, meta);
    } catch (err) {
      this._log.warn('could not persist meta', { key, error: String(err?.message ?? err) });
    }
  }
}

function emit(onProgress, { key, phase, loaded, total, started }) {
  if (!onProgress) return;
  const elapsed = Math.max(1, Date.now() - started) / 1000;
  const bps = loaded / elapsed;
  const remaining = Math.max(0, (total || 0) - loaded);
  onProgress({
    key,
    phase,
    loaded,
    total: total || null,
    fraction: total > 0 ? Math.min(1, loaded / total) : null,
    bytesPerSecond: bps,
    etaSeconds: bps > 0 && total > 0 ? remaining / bps : null,
  });
}

function looksLikeHtml(bytes) {
  if (bytes.byteLength < 14) return false;
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 64)).trim().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

const enc = (k) => String(k).replace(/[/\\]/g, '__');
const dec = (n) => String(n).replace(/__/g, '/');
const cacheUrl = (k) => `https://vj-vid.local/${encodeURIComponent(k)}`;
