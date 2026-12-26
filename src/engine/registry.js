// Model graph revisions, exact bytes and I/O dimensions. Use a distinct
// cache key when changing a graph. Legacy keys match the original export.
export const MB = 1024 * 1024;

const SDTURBO_BASE_URL =
  'https://huggingface.co/schmuell/sd-turbo-ort-web/resolve/ace89b7d2cd849f9a73914cdbb8a3ea60c853dd1';

export const SDTURBO = Object.freeze({
  id: 'sd-turbo',
  label: 'SD-Turbo',
  license: 'Stability AI Non-Commercial Research Community',
  licenseUrl:
    'https://huggingface.co/schmuell/sd-turbo-ort-web/blob/ace89b7d2cd849f9a73914cdbb8a3ea60c853dd1/LICENSE',
  modelUrl: SDTURBO_BASE_URL,
  baseUrl: SDTURBO_BASE_URL,
  tokenizerRepo: 'openai/clip-vit-large-patch14',

  files: Object.freeze({
    textEncoder: Object.freeze({
      candidates: Object.freeze(['text_encoder/model.onnx']),
      approxBytes: 681393168,
      required: true,
    }),
    unet: Object.freeze({
      candidates: Object.freeze(['unet/model.onnx']),
      approxBytes: 1733430199,
      required: true,
    }),
    vaeDecoder: Object.freeze({
      candidates: Object.freeze(['vae_decoder/model.onnx']),
      approxBytes: 99094314,
      required: true,
    }),
  }),

  pipeline: Object.freeze({
    imageSize: 512,
    latentSize: 64,
    latentChannels: 4,
    maxTokens: 77,
    hiddenSize: 1024,
    vaeScaleFactor: 0.18215,
    timestep: 999, // single-step native regime
    trainSteps: 1000,
    betaStart: 0.00085,
    betaEnd: 0.012,
  }),
});

/**
 * RIFE v4.9 (optical-flow frame interpolation between two keyframes).
 * edgetools/rife chosen because it targets onnxruntime-web (WASM/WebGPU) —
 * most RIFE ONNX exports are CUDA/DirectML desktop-only.
 * I/O: planar RGB (CHW), 0..1, dims a multiple of 32 (512 already satisfies this).
 */
export const RIFE = Object.freeze({
  id: 'rife',
  label: 'RIFE v4.9',
  license: 'MIT',
  licenseUrl: 'https://huggingface.co/edgetools/rife/blob/main/LICENSE',
  modelUrl: 'https://huggingface.co/edgetools/rife',
  baseUrl: 'https://huggingface.co/edgetools/rife/resolve/321b593c5f36c26f5b08fa2838dcf5eece382fa0',
  files: Object.freeze({
    model: Object.freeze({
      candidates: Object.freeze(['rife49.onnx']),
      approxBytes: 21458882,
      required: true,
    }),
  }),

  imageSize: 512,
});

export function rifeFileList() {
  const base = RIFE.baseUrl.replace(/\/+$/, '');
  return Object.entries(RIFE.files).map(([name, spec]) => {
    const urls = spec.candidates.map((p) => `${base}/${p.replace(/^\//, '')}`);
    return {
      name,
      url: urls[0],
      urls,
      key: `${RIFE.id}/${name}`,
      approxBytes: spec.approxBytes,
      required: spec.required,
    };
  });
}

export function rifeDownloadBytes() {
  return rifeFileList().reduce((sum, f) => sum + f.approxBytes, 0);
}

export function clampDuration(seconds) {
  const s = Number(seconds);
  return Number.isFinite(s) ? Math.max(1, Math.min(3, Math.round(s))) : 2;
}

export function sdTurboFileList(lite = false) {
  const base = SDTURBO.baseUrl.replace(/\/+$/, '');
  return Object.entries(SDTURBO.files).map(([name, spec]) => {
    if (lite && name === 'textEncoder') {
      const url =
        'https://huggingface.co/vikasghodke/quietchip-sd-turbo-q4f16-onnx/resolve/726978b5ac72213564926ca3b9c19a159ad7d252/text_encoder/model.onnx';
      return {
        name,
        url,
        urls: [url],
        key: 'sd-turbo/text-q4-726978b5',
        approxBytes: 265603152,
        required: true,
      };
    }
    const urls = spec.candidates.map((p) => `${base}/${p.replace(/^\//, '')}`);
    return {
      name,
      url: urls[0],
      urls,
      key: `${SDTURBO.id}/${name}`,
      approxBytes: spec.approxBytes,
      required: spec.required,
    };
  });
}

export function totalDownloadBytes(lite = false) {
  return sdTurboFileList(lite).reduce((sum, f) => sum + f.approxBytes, 0);
}
