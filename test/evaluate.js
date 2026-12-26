import { landscape } from '../src/ui/sample.js';
import { Pipeline } from '../src/engine/pipeline.js';
import { dissolve } from '../src/engine/transition.js';

// Whole-frame RGB error in 8-bit levels. Exclude alpha from the metric.
function mae(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) for (let j = 0; j < 3; j++) sum += Math.abs(a[i + j] - b[i + j]);
  return +(sum / (a.length * 0.75)).toFixed(3);
}
function lighting(t) {
  const frame = landscape(0, 256);
  for (let i = 0; i < frame.data.length; i++) if (i % 4 !== 3) frame.data[i] *= 0.5 + 0.5 * t;
  return frame;
}
const run = document.querySelector('#run'),
  results = document.querySelector('#results');
run.onclick = async () => {
  run.disabled = true;
  const rows = [];
  const engine = new Pipeline();
  engine.on('status', ({ label }) => (results.textContent = label));
  try {
    for (const [scene, draw] of [
      ['small', (t) => landscape(t, 256, 16)],
      ['example', (t) => landscape(t, 256, 56)],
      ['large', (t) => landscape(t, 256, 190)],
      ['light', lighting],
    ]) {
      const frames = [draw(0), draw(1)];
      const { frame, backend, ms } = await engine.run({
        mode: 'preview',
        profile: 'draft',
        method: 'rife',
        frames,
      });
      const truth = draw(0.5).data;
      rows.push({
        scene,
        backend,
        ms,
        rife: mae(frame.data, truth),
        dissolve: mae(dissolve(frames[0].data, frames[1].data, 0.5), truth),
      });
    }
    results.textContent = JSON.stringify(rows, null, 2);
  } catch (e) {
    results.textContent = 'Error ' + e.message;
  } finally {
    run.disabled = false;
  }
};
