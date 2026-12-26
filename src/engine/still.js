import { SDTurbo } from './sdturbo.js';
import { encodePrompts } from './tokenizer.js';
import { epsilonToSample, scaledLinearAlphasCumprod } from './scheduler.js';
import { correlatedNoise, mix } from './motion.js';
import { gaussianNoise } from '../core/rng.js';

export async function generateStill(cache, job, status, transfer) {
  const model = new SDTurbo(cache, job.lite);
  const stages = {
    textEncoder: transfer('text encoder', 0, 0.17),
    unet: transfer('image network', 0.22, 0.68),
    vaeDecoder: transfer('image decoder', 0.8, 0.94),
  };
  model.onProgress = (p) => stages[p.file](p);
  status('Reading prompt', 0);
  const anchor = job.anchor;
  let hidden = anchor?.hidden;
  if (!anchor || job.end) {
    const [ids] = await encodePrompts([job.end || job.prompt]);
    hidden = await model.withTextEncoder((session) => {
      status('Encoding prompt', 0.19);
      return model.encodeText(session, ids);
    });
  }
  const base = gaussianNoise(4 * 64 * 64, job.noise);
  const variation = anchor && gaussianNoise(base.length, job.variation);
  const count = anchor ? 4 : 1;
  const alpha = scaledLinearAlphasCumprod()[999];
  const latents = await model.withUnet(async (session) => {
    const outputs = [];
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      status(anchor ? 'Developing frame ' + (i + 1) + ' of 5' : 'Generating still', 0.68 + 0.1 * t);
      const sample = anchor ? correlatedNoise(base, variation, t) : base;
      const conditioning = job.end
        ? { dims: hidden.dims, data: mix(anchor.hidden.data, hidden.data, t) }
        : hidden;
      const eps = await model.runUnet(session, { sample, timestep: 999, hidden: conditioning });
      const latent = epsilonToSample(sample, eps, alpha);
      outputs.push(anchor ? mix(latent, anchor.latent, 0.23 * (job.end ? 1 - t : 1)) : latent);
    }
    return outputs;
  });
  return model.withVaeDecoder(async (session) => {
    const frames = [];
    for (const latent of latents) {
      status('Decoding ' + (frames.length + 1) + ' of ' + count, 0.94 + (0.06 * frames.length) / count);
      frames.push(new ImageData(await model.decode(session, latent), 512, 512));
    }
    return anchor ? { frames } : { frame: frames[0], anchor: { hidden, latent: latents[0] } };
  });
}
