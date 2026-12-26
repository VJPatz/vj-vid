import { clampDuration } from './registry.js';

export const profiles = {
  draft: { size: 256, fps: 8, bitrate: 800000 },
  standard: { size: 512, fps: 12, bitrate: 2500000 },
};
export async function checkEncoder(profile) {
  if (globalThis.VideoEncoder && globalThis.VideoFrame) {
    const { canEncodeVideo } = await import('mediabunny');
    const { size, bitrate } = profiles[profile];
    for (const codec of ['avc', 'vp9', 'vp8']) {
      try {
        if (await canEncodeVideo(codec, { width: size, height: size, bitrate })) return codec;
      } catch {}
    }
  }
  throw Error('No compatible video encoder. Save the middle frame as PNG or use a browser with WebCodecs.');
}

export async function encodeVideo({ render, seconds, profile, codec, onProgress }) {
  const { size, fps, bitrate } = profiles[profile],
    total = clampDuration(seconds) * fps;
  const { Output, BufferTarget, Mp4OutputFormat, WebMOutputFormat, VideoSample, VideoSampleSource } =
    await import('mediabunny');
  const mp4 = codec === 'avc',
    target = new BufferTarget();
  const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const source = new VideoSampleSource({ codec, bitrate, keyFrameInterval: 1 });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  try {
    for (let i = 0; i < total; i++) {
      const data = await render(i, total);
      const sample = new VideoSample(data, {
        format: 'RGBA',
        codedWidth: size,
        codedHeight: size,
        timestamp: i / fps,
        duration: 1 / fps,
      });
      try {
        await source.add(sample);
      } finally {
        sample.close();
      }
      onProgress(i + 1, total);
    }
    await output.finalize();
    return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
}
