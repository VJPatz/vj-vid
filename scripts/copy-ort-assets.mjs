// WebGPU entry point with SIMD and numThreads=1. Fail the build if it goes missing.
import { mkdir, copyFile } from 'node:fs/promises';
const base = new URL('../', import.meta.url);
const name = 'ort-wasm-simd.jsep.wasm';
await mkdir(new URL('public/ort/', base), { recursive: true });
await copyFile(
  new URL('node_modules/onnxruntime-web/dist/' + name, base),
  new URL('public/ort/' + name, base),
);
