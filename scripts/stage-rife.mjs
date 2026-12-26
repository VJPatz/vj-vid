// Stage a verified copy on the same origin for the static Pages deployment.
// A local mirror may be supplied to build without access to the model host.
import { readFile, writeFile } from 'node:fs/promises';
import { rifeFileList } from '../src/engine/registry.js';
import { verifyBytes } from '../src/engine/integrity.js';
const [spec] = rifeFileList();
async function download() {
  const response = await fetch(spec.url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw Error('RIFE host returned HTTP ' + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
const bytes = process.env.RIFE_FILE ? await readFile(process.env.RIFE_FILE) : await download();
if (bytes.length !== spec.approxBytes) throw Error('Wrong RIFE model size');
verifyBytes(spec.key, bytes);
await writeFile(new URL('../dist/rife49.onnx', import.meta.url), bytes);
console.log('Staged verified RIFE 4.9 weights for Pages.');
