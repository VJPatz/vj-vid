import { mulberry32 } from '../core/rng.js';

// A deterministic illustrated scene. The evaluation can render the hidden
// middle instant independently, without using either interpolation method.
export function landscape(t, size = 512, travel = 56) {
  const canvas = new OffscreenCanvas(size, size);
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.scale(size / 512, size / 512);
  const rng = mulberry32(332);
  function gradient(y, h, colors) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  function fill(color, path) {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  }
  function oval(x, y, w, h, color) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = gradient(0, 352, ['#425586', '#9485a6', '#eb9995', '#ffc486', '#ffe7b1']);
  c.fillRect(0, 0, 512, 512);
  oval(335, 198, 61, 61, '#ffedb9');
  for (let j = 0; j < 24; j++) {
    const x = rng() * 640 - 110,
      y = rng() * 228 + 28,
      w = 12 + rng() * 130;
    oval(x, y, w, rng() * 1.3 + 0.3, '#ffdbb14a');
    oval(x + w * 0.6, y - 4, w * 0.26, 0.7, '#ffdbc450');
  }
  // Ridge silhouettes with fine, repeatable changes in elevation.
  function ridge(points, color) {
    let path = 'M0 355';
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        [u, v] = points[i];
      for (let a = x; a < u; a += 1.5) {
        const b = y + ((v - y) * (a - x)) / (u - x) + 1.5 * Math.sin(a * 0.24) + rng() * 2;
        path += 'L' + a + ' ' + b;
      }
    }
    fill(color, path + 'L512 355Z');
  }
  ridge(
    [
      [0, 203],
      [45, 221],
      [79, 214],
      [109, 236],
      [164, 208],
      [240, 254],
      [293, 225],
      [340, 266],
      [449, 218],
      [512, 209],
    ],
    '#c37f89',
  );
  ridge(
    [
      [0, 216],
      [55, 257],
      [88, 246],
      [127, 278],
      [201, 251],
      [245, 274],
      [313, 248],
      [349, 271],
      [405, 232],
      [437, 240],
      [512, 197],
    ],
    '#995f7d',
  );
  ridge(
    [
      [0, 245],
      [82, 270],
      [126, 294],
      [205, 277],
      [270, 307],
      [331, 281],
      [384, 265],
      [421, 275],
      [512, 235],
    ],
    '#624e72',
  );
  ridge(
    [
      [0, 264],
      [67, 287],
      [131, 322],
      [280, 338],
      [350, 313],
      [422, 300],
      [512, 262],
    ],
    '#383d61',
  );
  c.fillStyle = gradient(326, 186, ['#ffbf91', '#bb8491', '#56557c', '#202f51']);
  c.fillRect(0, 326, 512, 186);
  for (let j = 0; j < 650; j++) {
    const x = rng() * 512,
      y = rng() * 186;
    oval(
      x,
      326 + y,
      1 + rng() * 19,
      0.2 + rng() * 0.5,
      Math.abs(x - 329) < 15 + rng() * y * 0.46 ? '#ffe4a689' : rng() < 0.5 ? '#37345244' : '#ffb2985e',
    );
  }
  function tree(x, y, h, color) {
    let path = 'M' + x + ' ' + (y - h);
    for (const dir of [-1, 1]) {
      path = 'M' + x + ' ' + (y - h);
      for (let i = 1; i <= 24; i++) {
        const w = h * (i / 24) * (0.1 + rng() * 0.1) * dir,
          b = y - h + (i * h) / 24;
        path += 'L' + (x + w) + ' ' + b + 'L' + (x + w * 0.43) + ' ' + (b - h * 0.013);
      }
      fill(color, path + 'L' + x + ' ' + y + 'Z');
    }
    c.fillStyle = color;
    c.fillRect(x - h * 0.008, y - h, h * 0.016, h * 1.05);
  }
  for (const [dir, length, base, slope, color] of [
    [1, 220, 356, 0.15, '#303250'],
    [-1, 162, 367, 0.26, '#292d4b'],
    [1, 181, 423, 0.65, '#192443'],
    [-1, 125, 453, 0.75, '#19223d'],
  ]) {
    for (let x = 0; x < length; x += 2) {
      const y = base - slope * (length - x) + 3 * Math.sin(x * 0.055);
      c.fillStyle = color;
      c.fillRect(dir > 0 ? x : 510 - x, y - 4, 3, base - y + 5 + Math.sin(x * 0.14) * 1.7);
      tree(dir > 0 ? x : 512 - x, y, 5 + rng() * (length - x) * slope * 0.82, color);
    }
  }
  fill('#101b33', 'M0 419Q150 430 251 504 Q375 479 512 403V512H0Z');
  for (let i = 0; i < 110; i++) {
    const x = rng() * 512;
    tree(x, 524, 17 + Math.abs(246 - x) * rng() * 0.57, '#101b33');
  }
  tree(25, 455, 199, '#111b34');
  tree(483, 466, 180, '#111b34');
  function balloon(x, y, scale) {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    const shape = 'M0 -49C-52 -49 -61 4 -27 35L-11 54H11L27 35C61 4 52 -49 0 -49Z';
    fill('#d74739', shape);
    fill('#fa823f', 'M0 -49C-34 -49 -44 1 -14 42L-7 54H5L12 37C31 0 32 -49 0 -49Z');
    fill('#ffe4a0', 'M0 -49C-18 -46 -19 -8 -4 54H3C-4 -9 -4 -41 0 -49Z');
    fill('#ffc67e', 'M0 -49C-39 -51 -50 5 -23 35L-10 54H-8C-33 11 -36 -31 0 -49Z');
    fill('#ffb25a', 'M0 -49C27 -47 39 -6 8 54H5C26 2 21 -36 0 -49Z');
    fill(gradient(2, 52, ['#510d2000', '#46142bbb']), shape);
    fill('#382338', 'M-11 51H11L9 56H-9ZM-6 64H6L5 72H-5Z');
    c.strokeStyle = '#372034';
    c.lineWidth = 1.1;
    c.stroke(new Path2D('M-8 55L-5 65M8 55L5 65M0 55V65'));
    c.restore();
  }
  balloon(406 + 7 * t, 164 - 4 * t, 0.22);
  balloon(190 + travel * (t - 0.5), 131 - travel * 0.32 * (t - 0.5), 1);
  for (const [x, y, s] of [
    [276, 147, 1],
    [300, 137, 0.7],
    [289, 157, 0.45],
    [95, 176, 0.6],
  ]) {
    c.save();
    c.translate(x + t * 9, y);
    c.scale(s, s);
    fill('#3a293c', 'M-9 -4Q-4 -4 0 0Q4 -5 10 -5Q3 -2 0 3Q-3 -1 -9 -4');
    c.restore();
  }
  const img = c.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const grain = (rng() - 0.5) * 11;
    for (let j = 0; j < 3; j++) img.data[i + j] += grain;
  }
  return img;
}
