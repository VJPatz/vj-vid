// Graph types follow the pinned SD-Turbo export. Fetch one file per phase.
// WASM and GPU arenas can retain allocations until the worker terminates.
import { createSession, releaseSession, loadOrt } from './ort.js';
import { SDTURBO, sdTurboFileList } from './registry.js';
import { nchwToRgba, scaleLatentsForDecode } from './scheduler.js';

const P = SDTURBO.pipeline;

export class SDTurbo {
  constructor(cache, lite = false) {
    this.lite = lite;
    this.cache = cache;
    this.onProgress = null;
  }

  async _with(name, label, fn, { preferWebgpu = true, freeDimensionOverrides = null } = {}) {
    const f = sdTurboFileList(this.lite).find((file) => file.name === name);
    let bytes = await this.cache.fetchWithCache({
      ...f,
      onProgress: (p) => this.onProgress?.({ ...p, file: name }),
    });
    if (!this.cache.persistent) await this.cache.delete(f.key);
    this.onProgress?.({ file: name, phase: 'preparing', fraction: 1 });
    const { session } = await createSession({ bytes, label, preferWebgpu, freeDimensionOverrides });
    bytes = null;
    try {
      return await fn(session);
    } finally {
      await releaseSession(session, label);
    }
  }

  // Text encoder pinned to WASM — its fused Attention kernel rejects some
  // mask shapes at run time, past where ort.js's fallback can catch it, and
  // it's one pass per prompt so the WebGPU speedup isn't worth the risk.
  // freeDimensionOverrides pin each graph's symbolic dims (required for this
  // repo's exports to select the right kernel variant).
  withTextEncoder(fn) {
    return this._with('textEncoder', 'text_encoder', fn, {
      preferWebgpu: false,
      freeDimensionOverrides: { batch_size: 1 },
    });
  }
  withUnet(fn) {
    return this._with('unet', 'unet', fn, {
      freeDimensionOverrides: {
        batch_size: 1,
        num_channels: P.latentChannels,
        height: P.latentSize,
        width: P.latentSize,
        sequence_length: P.maxTokens,
      },
    });
  }
  withVaeDecoder(fn) {
    return this._with('vaeDecoder', 'vae_decoder', fn, {
      freeDimensionOverrides: {
        batch_size: 1,
        num_channels_latent: P.latentChannels,
        height_latent: P.latentSize,
        width_latent: P.latentSize,
      },
    });
  }
  /* ------------------------------- ops ------------------------------- */

  async encodeText(session, { inputIds, attentionMask }) {
    const ort = await loadOrt();
    const tensor = (values) => new ort.Tensor('int32', Int32Array.from(values), [1, inputIds.length]);
    const feeds = { input_ids: tensor(inputIds) };
    if (session.inputNames.includes('attention_mask')) feeds.attention_mask = tensor(attentionMask);
    const out = await session.run(feeds);
    const t = out.last_hidden_state;
    if (!t || t.dims.join(',') !== '1,77,1024' || !t.data.every(Number.isFinite))
      throw Error('Invalid text encoder output.');
    return { data: t.data, dims: t.dims };
  }

  async runUnet(session, { sample, timestep, hidden }) {
    const ort = await loadOrt();
    const out = await session.run({
      sample: new ort.Tensor('float32', sample, [1, 4, 64, 64]),
      timestep: new ort.Tensor('int64', BigInt64Array.of(BigInt(timestep)), [1]),
      encoder_hidden_states: new ort.Tensor('float32', hidden.data, hidden.dims),
    });
    if (!out.out_sample.data.every(Number.isFinite)) throw Error('Invalid UNet output.');
    return out.out_sample.data;
  }

  /** Decode a latent -> RGBA8 (width=height=imageSize). Applies 1/scaling_factor. */
  async decode(session, latent) {
    const ort = await loadOrt();
    const scaled = scaleLatentsForDecode(latent, P.vaeScaleFactor);
    const inName = session.inputNames.find((n) => /latent|sample/i.test(n)) ?? session.inputNames[0];
    const out = await session.run({
      [inName]: new ort.Tensor('float32', scaled, [1, P.latentChannels, P.latentSize, P.latentSize]),
    });
    const key = session.outputNames.find((n) => /sample|image/i.test(n)) ?? session.outputNames[0];
    if (!out[key].data.every(Number.isFinite))
      throw Error('Image decode failed. Try again with more free GPU memory.');
    return nchwToRgba(out[key].data, P.imageSize, P.imageSize);
  }
}
