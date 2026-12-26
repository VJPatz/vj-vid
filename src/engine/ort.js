/**
 * Shared ONNX Runtime Web loader — one module owns `ort.env` config.
 * wasmPaths -> /ort/ (self-hosted, see copy-ort-assets.mjs) to stay offline.
 * numThreads=1 (no COOP/COEP on a static host). UNet requires WebGPU. Other phases may fall back to WASM —
 * also retried at run() time, since some kernels fail there even after a clean
 * session create.
 */

import { CODES, SMError, asSMError } from '../core/errors.js';
import { logger } from '../core/log.js';

const BASE_HREF =
  typeof document !== 'undefined' && document.baseURI
    ? document.baseURI
    : typeof self !== 'undefined' && self.location
      ? self.location.href
      : 'http://localhost/';

let ortPromise = null;
let configured = false;

export function loadOrt() {
  if (!ortPromise) {
    ortPromise = (async () => {
      let ort;
      const ORT_WASM_PATH = new URL('./ort/', globalThis.vjBase || BASE_HREF).href;
      try {
        // Plain 'onnxruntime-web' doesn't register WebGPU in 1.17.1 — must
        // import this subpath, or WebGPU silently falls through to WASM.
        ort = await import('onnxruntime-web/webgpu');
      } catch (err) {
        throw asSMError(err, CODES.E_ORT_LOAD_FAILED, 'Could not load ONNX Runtime Web.', {
          action: 'Check your connection and reload the page.',
        });
      }
      if (!configured) {
        try {
          ort.env.wasm.wasmPaths = ORT_WASM_PATH;
          ort.env.wasm.numThreads = 1;
          ort.env.wasm.simd = true;
          ort.env.logLevel = 'error';
          configured = true;
        } catch (err) {
          logger
            .child('ort')
            .warn('could not fully configure ORT env', { error: String(err?.message ?? err) });
        }
      }

      return ort;
    })();
  }
  return ortPromise;
}

export function webgpuAvailable() {
  return typeof navigator !== 'undefined' && Boolean(navigator.gpu);
}

async function createRawSession(ort, bytes, provider, freeDimensionOverrides) {
  return ort.InferenceSession.create(bytes, {
    executionProviders: [provider],
    graphOptimizationLevel: 'all',
    executionMode: 'sequential', // lower peak memory, matters more than latency here
    ...(freeDimensionOverrides ? { freeDimensionOverrides } : {}),
  });
}

/**
 * Create an InferenceSession, preferring WebGPU.
 * `freeDimensionOverrides` pins symbolic dims at creation (batch/height/width/seq_len)
 * — required for this model repo's exports to pick the right kernel variant.
 * `.run()` transparently falls back to WASM (and stays there) if a WebGPU kernel
 * throws at run time, not just at creation.
 */
export async function createSession({ bytes, label, preferWebgpu = true, freeDimensionOverrides = null }) {
  const ort = await loadOrt();
  const attempts = [];
  if (preferWebgpu && webgpuAvailable()) attempts.push('webgpu');
  if (label !== 'unet') attempts.push('wasm');

  let raw = null;
  let provider = null;
  let lastError = null;
  for (const p of attempts) {
    try {
      raw = await createRawSession(ort, bytes, p, freeDimensionOverrides);
      provider = p;

      break;
    } catch (err) {
      lastError = err;
      logger
        .child('ort')
        .warn('session creation failed', { label, provider: p, error: String(err?.message ?? err) });
    }
  }
  if (!raw) {
    throw new SMError(CODES.E_ORT_SESSION_FAILED, `Could not create an inference session for "${label}".`, {
      cause: lastError,
      action: 'Close other GPU-heavy apps and retry. If this persists, clear the model cache in Settings.',
      detail: { label, attempted: attempts, error: String(lastError?.message ?? lastError) },
    });
  }

  // Only a recoverable GPU session may need the original graph for a CPU retry.
  if (label === 'unet' || provider !== 'webgpu') bytes = null;
  const state = { session: raw, provider };
  const wrapper = {
    get inputNames() {
      return state.session.inputNames;
    },
    get outputNames() {
      return state.session.outputNames;
    },
    async run(feeds, opts) {
      try {
        return await state.session.run(feeds, opts);
      } catch (err) {
        if (label === 'unet' || state.provider !== 'webgpu') throw err; // already on wasm, nothing left to fall back to
        logger.child('ort').warn('session.run failed on webgpu, retrying on wasm', {
          label,
          error: String(err?.message ?? err),
        });
        try {
          await state.session.release?.();
        } catch {
          /* best effort */
        }
        state.session = await createRawSession(ort, bytes, 'wasm', freeDimensionOverrides);
        bytes = null;
        state.provider = 'wasm';
        return await state.session.run(feeds, opts);
      }
    },
    async release() {
      return state.session.release?.();
    },
  };
  return {
    session: wrapper,
    get provider() {
      return state.provider;
    },
  };
}

export async function releaseSession(session, label = 'session') {
  if (!session) return;
  try {
    await session.release?.();
  } catch (err) {
    logger.child('ort').warn('session release failed', { label, error: String(err?.message ?? err) });
  }
}
