// Both previews and exports work on the same normalized source pixels.
export function dissolve(a, b, t) {
  const out = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] * (1 - t) + b[i] * t;
  return out;
}

// Place the reviewed midpoint at the nearest frame, preserving both endpoints.
// Never feed an interpolated frame back into the model.
export function sampleTime(i, total) {
  const mid = Math.floor(total / 2);
  return i <= mid ? i / (2 * mid) : 0.5 + (i - mid) / (2 * (total - 1 - mid));
}
export function renderer(frames, middle, predict) {
  if (frames.length > 2) {
    // Round each keyframe to a video timestamp so every reviewed frame survives.
    return (i, total) => {
      const position = (j) => Math.round(j * (total - 1) / (frames.length - 1));
      let right = 1;
      while (position(right) < i) right++;
      const left = right - 1;
      if (i === position(left)) return frames[left].data;
      if (i === position(right)) return frames[right].data;
      const t = (i - position(left)) / (position(right) - position(left));
      return predict(frames[left].data, frames[right].data, t);
    };
  }
  const [a, b] = frames;
  return (i, total) => {
    const t = sampleTime(i, total);
    if (t === 0) return a.data;
    if (t === 1) return b.data;
    if (t === 0.5 && middle) return middle.data;
    return predict(a.data, b.data, t);
  };
}

// Conservative screen for a global exposure change. Fit B = gain*A + bias
// over RGB, then compare the residual energy with raw frame differences.
// The thresholds describe the pixel relationship, not model confidence.
export function pairType(a, b) {
  let x = 0,
    y = 0,
    xx = 0,
    yy = 0,
    xy = 0,
    delta = 0;
  const n = a.length * 0.75;
  for (let i = 0; i < a.length; i += 4)
    for (let j = i; j < i + 3; j++) {
      const u = a[j],
        v = b[j];
      x += u;
      y += v;
      xx += u * u;
      yy += v * v;
      xy += u * v;
      delta += (u - v) ** 2;
    }
  if (delta === 0) return 'same';
  const variance = xx - (x * x) / n,
    covariance = xy - (x * y) / n;
  if (variance <= 0 || covariance <= 0 || delta / n < 25) return 'unknown';
  const residual = Math.max(0, yy - (y * y) / n - (covariance * covariance) / variance);
  return residual / n <= 4 && residual / delta < 0.02 ? 'lighting' : 'unknown';
}
