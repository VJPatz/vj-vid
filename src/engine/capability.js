import { sdTurboFileList, rifeFileList } from './registry.js';
export function neededFiles(mode, lite) {
  return mode === 'image' ? sdTurboFileList(lite) : mode === 'dissolve' ? [] : rifeFileList();
}
export function missingBytes(mode, lite, list) {
  return neededFiles(mode, lite).reduce(
    (sum, f) =>
      sum +
      (list.some((x) => x.complete && x.key === f.key && x.bytes === f.approxBytes) ? 0 : f.approxBytes),
    0,
  );
}
export async function gpuReady() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) return false;
    const device = await adapter.requestDevice();
    device.destroy();
    return true;
  } catch {
    return false;
  }
}
