import { WeightCache } from './cache.js';
import { Rife } from './rife.js';
import { missingBytes, gpuReady } from './capability.js';
import { checkEncoder, encodeVideo, profiles } from './video.js';
import { renderer, dissolve } from './transition.js';

const status = (label, progress) => postMessage({ label, progress });
function transfer(label, from, to) {
  let last = -Infinity;
  return ({ phase, loaded, total, fraction }) => {
    if (performance.now() - last < 120 && loaded > 0 && loaded < total) return;
    last = performance.now();
    const action =
      {
        reading: 'Reading cached',
        cached: 'Loaded cached',
        downloading: 'Downloading',
        verifying: 'Verifying',
        complete: 'Saved',
        preparing: 'Preparing',
      }[phase] ?? 'Loading';
    const portion =
      phase === 'downloading' ? fraction * 0.8 : phase === 'verifying' ? 0.8 + 0.2 * fraction : fraction;
    postMessage({ label: action + ' ' + label, progress: from + (to - from) * portion, loaded, total });
  };
}
async function run(job) {
  globalThis.vjBase = job.base;
  const { mode, method, profile, seconds, frames, middle } = job;
  const still = mode === 'image' || mode === 'develop';
  if (still && import.meta.env.MODE === 'pages') throw Error('Image generation is disabled in this build.');
  if (still && !(await gpuReady()))
    throw Error('Image generation requires WebGPU. Enable hardware acceleration or use Transition.');
  const codec = mode === 'export' ? await checkEncoder(profile) : null;
  const { size, fps } = profiles[profile];
  const processFrames = async (predict, runtime) => {
    if (mode === 'preview') {
      status('Predicting middle frame', 0.42);
      const frame = new ImageData(await predict(frames[0].data, frames[1].data, 0.5), size, size);
      return { frame, backend: runtime?.provider };
    }
    const blob = await encodeVideo({
      render: renderer(frames, middle, predict),
      seconds,
      profile,
      codec,
      onProgress: (i, n) => status('Rendering frame ' + i + ' of ' + n, 0.15 + (0.85 * i) / n),
    });
    return { blob, size, fps, seconds, backend: runtime?.provider ?? 'Dissolve' };
  };
  if (!still && method === 'dissolve') return processFrames(dissolve);
  const cache = await WeightCache.open(),
    quota = await cache.quota();
  const missing = missingBytes(still ? 'image' : 'rife', job.lite, await cache.list());
  if (cache.persistent && quota?.quota && quota.quota - quota.usage < missing)
    throw Error('Insufficient browser storage. Free space and retry.');
  if (still) {
    if (import.meta.env.MODE !== 'pages') {
      const { generateStill } = await import('./still.js');
      return generateStill(cache, job, status, transfer);
    }
  }
  const rife = new Rife(cache);
  await rife.fetchAll({ onProgress: transfer('RIFE', 0, 0.12) });
  status('Preparing RIFE', 0.13);
  return rife.with((session, runtime) =>
    processFrames((a, b, t) => rife.interpolate(session, a, b, t, size, size), runtime),
  );
}
self.onmessage = async ({ data }) => {
  const start = performance.now();
  try {
    const result = await run(data);
    result.ms = Math.round(performance.now() - start);
    postMessage({ result }, result.frame ? [result.frame.data.buffer] : []);
  } catch (e) {
    const message =
      e.name === 'QuotaExceededError'
        ? 'Browser storage is full. Free some disk space and retry.'
        : [e.message || String(e), e.action].filter(Boolean).join(' ');
    postMessage({ error: message });
  }
};
