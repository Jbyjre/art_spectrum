// Finds the main colors of a picture, so nobody starts from nothing.

import { toLab } from './color.js';
import { blur, distanceTo, islands } from './grid.js';

const GROUPS = 9, ALIKE = 13, SMALLEST = 0.02;

export function suggest({ width: w, height: h, data }, most = 7) {
  const lab = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let k = 0; k < w * h; k++) toLab(data[4 * k], data[4 * k + 1], data[4 * k + 2]).forEach((v, c) => { lab[c][k] = c ? v : 0.55 * v; });
  const soft = lab.map((c) => blur(c, w, h, 3)), at = (k) => soft.map((c) => c[k]), away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Group the pixels: start from colors far apart, then settle.
  const some = [];
  for (let j = 3; j < h; j += 4) for (let i = 3; i < w; i += 4) some.push(at(j * w + i));
  let centers = [some[some.length >> 1]];
  while (centers.length < GROUPS) centers.push(some.reduce((best, p) => { const d = Math.min(...centers.map((c) => away(p, c))); return d > best.d ? { d, p } : best; }, { d: -1 }).p);
  const nearest = (p) => centers.reduce((best, c, i) => { const d = away(p, c); return d < best.d ? { d, i } : best; }, { d: Infinity }).i;
  for (let turn = 0; turn < 10; turn++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const p of some) { const s = sums[nearest(p)]; p.forEach((v, c) => { s[c] += v; }); s[3]++; }
    centers = centers.map((c, i) => (sums[i][3] ? sums[i].slice(0, 3).map((v) => v / sums[i][3]) : c));
  }
  centers = centers.filter((c, i) => centers.slice(0, i).every((other) => away(c, other) > ALIKE));

  const labels = Uint8Array.from({ length: w * h }, (_, k) => nearest(at(k)));
  const border = [];
  for (let i = 0; i < w; i++) border.push(i, (h - 1) * w + i);
  for (let j = 0; j < h; j++) border.push(j * w, j * w + w - 1);
  const groups = centers.map((_, g) => {
    const mask = labels.map((v) => (v === g ? 1 : 0)), size = mask.reduce((a, b) => a + b, 0) / (w * h);
    return { size, rim: border.filter((k) => mask[k]).length / border.length, places: size > SMALLEST ? middles(mask, w, h) : [] };
  }).filter((g) => g.places.length);
  // A color that runs along most of the edge is the table or the wall.
  const colors = [], outs = [];
  groups.sort((a, b) => b.size - a.size).forEach((g) => {
    if (g.rim > 0.4) outs.push(...g.places);
    else if (colors.length < most) colors.push(g.places);
  });
  return { colors, outs };
}

// The roomiest spot in each of the biggest islands.
function middles(mask, w, h) {
  const found = islands(mask, w, h);
  return found.slice(0, 3).filter((f) => f.size > 0.3 * found[0].size && f.size > 0.004 * w * h).map((f) => {
    const deep = distanceTo(f.mask.map((v) => (v ? 0 : 1)), w, h);
    let best = 0;
    f.mask.forEach((v, k) => { if (v && deep[k] > deep[best] * (f.mask[best] ? 1 : 0)) best = k; });
    return { x: (best % w) / (w - 1), y: Math.floor(best / w) / (h - 1) };
  });
}
