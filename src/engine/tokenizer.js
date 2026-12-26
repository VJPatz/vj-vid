import { verifyBytes } from './integrity.js';
import { Tokenizer } from '@huggingface/tokenizers';
import { SDTURBO } from './registry.js';
const base =
  'https://huggingface.co/' + SDTURBO.tokenizerRepo + '/resolve/32bd64288804d66eefd0ccbe215aa642df71cc41/';
export const tokenizerCache = 'vj_vid-clip-v2';
async function getJson(name) {
  const url = base + name + '.json';
  let cache, hit;
  try {
    cache = await caches.open(tokenizerCache);
    hit = await cache.match(url);
  } catch {}
  if (hit) {
    try {
      const bytes = new Uint8Array(await hit.arrayBuffer());
      verifyBytes(name, bytes);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      await cache.delete(url);
    }
  }
  const response = await fetch(url);
  if (!response.ok) throw Error('Tokenizer unavailable. Check your connection and try again.');
  const raw = new Uint8Array(await response.arrayBuffer());
  verifyBytes(name, raw);
  const json = JSON.parse(new TextDecoder().decode(raw));
  try {
    await cache?.put(url, new Response(raw));
  } catch {}
  return json;
}
export async function encodePrompts(prompts) {
  const tokenizer = new Tokenizer(...(await Promise.all(['tokenizer', 'tokenizer_config'].map(getJson))));
  return prompts.map((text) => {
    const { ids } = tokenizer.encode(text.trim().replace(/\s+/g, ' '));
    if (ids[0] !== 49406 || ids.at(-1) !== 49407) throw Error('Unexpected CLIP token format.');
    if (ids.length > 77)
      throw Error('Prompt is too long for SD-Turbo. Shorten it by about ' + (ids.length - 77) + ' tokens.');
    return {
      inputIds: ids.concat(Array(77 - ids.length).fill(0)),
      attentionMask: Array.from({ length: 77 }, (_, i) => Number(i < ids.length)),
    };
  });
}
