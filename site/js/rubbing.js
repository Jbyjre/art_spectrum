// Reads the surface without a sensor: a photo of paper that was laid on the art
// and rubbed with the side of a crayon. Bumps come out dark.

import { Problem } from './bands.js';
import { blur, islands, opened, sample } from './grid.js';

export const SIZE = 48;
const at = (order, q) => order[Math.round(q * (order.length - 1))];

// How bright bare paper is around every point, so a shadow doesn't look rubbed.
function paperNear(light, w, h) {
  const n = 12, tiles = Array.from({ length: n * n }, () => []);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) tiles[Math.floor((y * n) / h) * n + Math.floor((x * n) / w)].push(light[y * w + x]);
  const bright = tiles.map((t) => at(t.sort((a, b) => a - b), 0.95) || 1);
  const most = blur(Float32Array.from(bright, (_, k) => { let top = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const x = (k % n) + i, y = Math.floor(k / n) + j; if (x >= 0 && y >= 0 && x < n && y < n) top = Math.max(top, bright[y * n + x]); } return top; }), n, n, 0.8);
  return light.map((_, k) => sample(most, n, n, ((k % w) / w) * n - 0.5, (Math.floor(k / w) / h) * n - 0.5));
}

// picture: { width, height, data } as a canvas gives it.
export function readRubbing({ width: w, height: h, data }) {
  const light = new Float32Array(w * h);
  for (let k = 0; k < light.length; k++) light[k] = (0.3 * data[4 * k] + 0.59 * data[4 * k + 1] + 0.11 * data[4 * k + 2]) * (data[4 * k + 3] / 255) + 255 - data[4 * k + 3];
  // The rubbed part is the big patch that is darker than the paper around it.
  const paper = paperNear(light, w, h), clear = opened(blur(light, w, h, 0.02 * w).map((v, k) => (v < 0.88 * paper[k] ? 0 : 1)), w, h, 0.1 * w), [patch] = islands(Uint8Array.from(clear, (v) => 1 - v), w, h);
  let [l, t, r, b] = [0, 0, w - 1, h - 1];
  if (patch && patch.size > 0.06 * w * h) {
    [l, t, r, b] = [w, h, 0, 0];
    patch.mask.forEach((v, k) => { if (v) { const x = k % w, y = Math.floor(k / w); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } });
  }
  const cells = new Float32Array(SIZE * SIZE), hits = new Float32Array(SIZE * SIZE);
  for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) { const k = Math.min(SIZE - 1, Math.floor(((y - t) / (b - t + 1)) * SIZE)) * SIZE + Math.min(SIZE - 1, Math.floor(((x - l) / (r - l + 1)) * SIZE)); cells[k] += light[y * w + x]; hits[k]++; }
  cells.forEach((v, k) => { cells[k] = v / (hits[k] || 1); });
  // Shadows on the paper change slowly, bumps change fast.
  const around = blur(cells, SIZE, SIZE, 9), calm = blur(cells.map((v, k) => v / (around[k] || 1)), SIZE, SIZE, 0.7), sorted = Float32Array.from(calm).sort(), low = at(sorted, 0.08), high = at(sorted, 0.92);
  if (high - low < 0.05) throw new Problem("There's no pattern to see in that photo. Lay thin paper on the art, rub it with the side of a crayon, and photograph the paper straight from above.");
  return Array.from(calm, (v) => Math.round(100 * Math.min(1, Math.max(0, (v - low) / (high - low)))));
}
