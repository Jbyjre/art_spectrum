// Which tapped color does each pixel belong to? Only projects from before the shape
// map, and the example, still have taps.

import { toLab } from './color.js';
import { blur } from './grid.js';
import { NONE } from './shapemap.js';

export const MAP_WIDTH = 320;
export const ROUGH = 3;         // how much roughness counts next to color
const TOO_FAR = 48;             // a pixel this unlike every tap is left out

// picture: { width, height, data } as a canvas gives it, already cropped.
// taps: [{ x, y, color }] with x and y from 0 to 1. A color can have several
// taps, and a color of null marks something that isn't part of the art.
// How rough each place looks, from 0 to 3. Rough clay and a smooth table can have
// nearly the same color. Edges between colors don't count as rough.
export function roughness(light, w, h) {
  const calm = blur(light, w, h, 0.01 * w), grain = blur(light.map((v, k) => Math.abs(v - calm[k])), w, h, 0.02 * w), off = Math.max(1, Math.round(0.03 * w));
  return grain.map((_, k) => {
    const x = k % w, y = (k - x) / w, l = Math.max(0, x - off), r = Math.min(w - 1, x + off), t = Math.max(0, y - off) * w, b = Math.min(h - 1, y + off) * w;
    return Math.min(3, grain[t + l], grain[t + r], grain[b + l], grain[b + r]);
  });
}

export function colorMap(picture, taps, smooth = 2) {
  const { width: w, height: h, data } = picture;
  const [L, A, B] = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let k = 0; k < w * h; k++) [L[k], A[k], B[k]] = toLab(data[4 * k], data[4 * k + 1], data[4 * k + 2]);
  const lab = [...[L, A, B].map((c) => blur(c, w, h, smooth)), roughness(L, w, h)];
  const middle = (values) => values.sort((a, b) => a - b)[values.length >> 1];
  const wanted = taps.map(({ x, y }) => {
    const ci = Math.round(x * (w - 1)), cj = Math.round(y * (h - 1)), spots = [];
    for (let j = Math.max(0, cj - 4); j <= Math.min(h - 1, cj + 4); j++) for (let i = Math.max(0, ci - 4); i <= Math.min(w - 1, ci + 4); i++) spots.push(j * w + i);
    return lab.map((c) => middle(spots.map((k) => c[k])));
  });
  const labels = new Uint8Array(w * h).fill(NONE), [light, a, b, rough] = lab, nearest = new Float32Array(w * h).fill(TOO_FAR);
  taps.forEach((tap, n) => {
    const [l, u, v, g] = wanted[n], label = tap.color ?? NONE;
    for (let j = 0, k = 0; j < h; j++) {
      const up = ((j / h - tap.y) * h) / w;
      for (let i = 0; i < w; i++, k++) {
        // Lightness counts about half, so shadows stay with their color. Being
        // far away counts too, so two like colors each keep their own side.
        const p = 0.55 * (light[k] - l), q = a[k] - u, r = b[k] - v, s = ROUGH * (rough[k] - g), over = i / w - tap.x;
        const d = Math.sqrt(p * p + q * q + r * r + s * s) + 10 * Math.sqrt(over * over + up * up);
        if (d < nearest[k]) { nearest[k] = d; labels[k] = label; }
      }
    }
  });
  // A speck is where two colors meet, so it joins whatever is around it.
  const around = (k) => [k % w && k - 1, (k + 1) % w && k + 1, k - w, k + w].filter((n) => n > 0 && n < w * h), seen = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    if (seen[k]) continue;
    const spot = [k], own = labels[k], beside = new Map();
    seen[k] = 1;
    for (let i = 0; i < spot.length; i++) for (const n of around(spot[i])) {
      if (labels[n] !== own) beside.set(labels[n], (beside.get(labels[n]) || 0) + 1); else if (!seen[n]) { seen[n] = 1; spot.push(n); }
    }
    if (spot.length < 0.001 * w * h && beside.size) { const [[most]] = [...beside].sort((a, b) => b[1] - a[1]); for (const n of spot) labels[n] = most; }
  }
  return { width: w, height: h, labels };
}
