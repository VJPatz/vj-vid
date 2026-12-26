// A shared Gaussian field keeps nearby samples correlated with unit variance.
export function correlatedNoise(base, variation, t) {
  const angle = 0.34 * t;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  return base.map((value, i) => x * value + y * variation[i]);
}

export function mix(a, b, t) {
  return a.map((value, i) => value * (1 - t) + b[i] * t);
}
