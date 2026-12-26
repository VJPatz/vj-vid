// LFS SHA-256 identifiers for the exact model revisions in registry.js.
// Check cache hits too, including entries written by older versions.
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
const expected = Object.freeze({
  'sd-turbo/textEncoder': '5d1f5bd3286abf26313a9e87db6fd32e47d8b1b2a84ffdf470884c3fe89497c4',
  'sd-turbo/text-q4-726978b5': '06e31a65d24ce7d1d58380287a914e6008635968b68e51c77f40025f0a7e974a',
  'sd-turbo/unet': '7468133d9f7babec9cf6636e160188fe25aad206792c0abdaa722edc676963c4',
  'sd-turbo/vaeDecoder': 'b37a85f91a982811957abd6cfb617499742309f7b8e253240da3132e533a7605',
  'rife/model': '76e4cef9ab42fa7dd4e8f6e4aba47462051e3faa969e4bca6479784fbab0ac6f',
  tokenizer: 'a83e0809aa4c3af7208b2df632a7a69668c6d48775b3c3fe4e1b1199d1f8b8f4',
  tokenizer_config: 'deef455e52fa5e8151e339add0582e4235f066009601360999d3a9cda83b1129',
});
export function verifyBytes(key, data, onProgress) {
  if (!Object.hasOwn(expected, key)) throw Error('No checksum registered for ' + key);
  const hash = sha256.create(),
    block = 4 * 1024 * 1024;
  for (let offset = 0; offset < data.length; offset += block) {
    hash.update(data.subarray(offset, offset + block));
    onProgress?.({
      key,
      phase: 'verifying',
      fraction: Math.min(data.length, offset + block) / data.length,
      loaded: Math.min(data.length, offset + block),
      total: data.length,
    });
  }
  if (bytesToHex(hash.digest()) !== expected[key])
    throw Error('Integrity check failed for ' + key + '. Retry to download a clean copy.');
}
