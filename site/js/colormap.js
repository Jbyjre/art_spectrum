// Which tapped color does each pixel belong to?

import { toHex, toLab, toLinearByte } from './color.js';
import { blur } from './grid.js';

export const MAP_WIDTH = 320;
export const NONE = 255;
const TOO_FAR = 48;             // a pixel this unlike every tap is left out

// picture: { width, height, data } as a canvas gives it, already cropped.
// taps: [{ x, y, color }] with x and y from 0 to 1. A color can have several
// taps, and a color of null marks something that isn't part of the art.
export function colorMap(picture, taps, smooth = 2) {
  const { width: w, height: h, data } = picture;
  const [L, A, B] = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let k = 0; k < w * h; k++) [L[k], A[k], B[k]] = toLab(data[4 * k], data[4 * k + 1], data[4 * k + 2]);
  const lab = [L, A, B].map((c) => blur(c, w, h, smooth));
  const middle = (values) => values.sort((a, b) => a - b)[values.length >> 1];
  const wanted = taps.map(({ x, y }) => {
    const ci = Math.round(x * (w - 1)), cj = Math.round(y * (h - 1)), spots = [];
    for (let j = Math.max(0, cj - 4); j <= Math.min(h - 1, cj + 4); j++) for (let i = Math.max(0, ci - 4); i <= Math.min(w - 1, ci + 4); i++) spots.push(j * w + i);
    return lab.map((c) => middle(spots.map((k) => c[k])));
  });
  const labels = new Uint8Array(w * h).fill(NONE);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      let best = TOO_FAR;
      taps.forEach((t, n) => {
        const [l, a, b] = wanted[n];
        // Lightness counts about half, so shadows stay with their color. Being
        // far away counts too, so two like colors each keep their own side.
        const d = Math.hypot(0.55 * (lab[0][k] - l), lab[1][k] - a, lab[2][k] - b) + 10 * Math.hypot(i / w - t.x, ((j / h - t.y) * h) / w);
        if (d < best) { best = d; labels[k] = t.color ?? NONE; }
      });
    }
  }
  return { width: w, height: h, labels };
}

// The color of the lamp, as gains that would make it white. Something close to
// white is usually among the brightest parts of a photo.
export function lampGains({ data }) {
  const sum = [0, 0, 0];
  for (let k = 0; k < data.length; k += 4) for (let c = 0; c < 3; c++) sum[c] += toLinearByte(data[k + c]) ** 6;
  const lamp = sum.map((v) => (v / (data.length / 4)) ** (1 / 6)), bright = 0.3 * lamp[0] + 0.6 * lamp[1] + 0.1 * lamp[2];
  return lamp.map((v) => Math.min(1.7, Math.max(0.65, bright / (v || bright || 1))));
}

// The paint in each area, as it would look in good light. Shadows, glare and
// bare paper between brush strokes all dull a color, so the stronger half counts.
export function paintColors(picture, map, count) {
  const { data } = picture, gains = lampGains(picture), areas = Array.from({ length: count }, () => []);
  map.labels.forEach((v, k) => { if (v !== NONE) areas[v].push(k); });
  const topPart = (list, score, from, to) => {
    const scored = list.map((k) => [score(k), k]).sort((a, b) => a[0] - b[0]);
    return scored.slice(Math.floor(from * list.length), Math.max(1, Math.ceil(to * list.length))).map(([, k]) => k);
  };
  const light = (k) => 2 * data[4 * k] + 5 * data[4 * k + 1] + data[4 * k + 2];
  const strength = (k) => {
    const [r, g, b] = gains.map((gain, c) => Math.sqrt(gain) * data[4 * k + c]);
    return Math.max(r, g, b) - Math.min(r, g, b);
  };
  return areas.map((area) => {
    if (!area.length) return null;
    const good = topPart(topPart(area, strength, 0.5, 1), light, 0.4, 0.95);
    return toHex(gains.map((gain, c) => (gain * good.reduce((sum, k) => sum + toLinearByte(data[4 * k + c]), 0)) / good.length));
  });
}
