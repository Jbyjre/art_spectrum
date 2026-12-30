import init from '../site/vendor/manifold.js';
import { colorMap } from '../site/js/colormap.js';
import { guess, shares } from '../site/js/match.js';
import { SPOOLS } from '../site/js/spools.js';

let kernel;
export async function library() {
  if (!kernel) { kernel = await init(); kernel.setup(); }
  return kernel;
}

const bytes = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// A small painting: a gray hill, a blue lake, green land with a red house, on white.
export function painting(width = 240, height = 180) {
  const data = new Uint8ClampedArray(4 * width * height);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const x = i / width, y = j / height;
      let hex = '#f4f3ee';
      if (x > 0.08 && x < 0.92) {
        if (y > 0.5 && y < 0.66) hex = '#3583b8';
        if (y >= 0.66 && y < 0.92) hex = '#4f9a45';
        if (y <= 0.5 && y > 0.12 + 1.5 * Math.abs(x - 0.45)) hex = '#7d7f8c';
        if (Math.hypot(x - 0.7, (y - 0.74) * 0.75) < 0.09) hex = '#c0392f';
      }
      data.set([...bytes(hex), 255], 4 * (j * width + i));
    }
  }
  return { width, height, data };
}
export const PAINTS = ['#7d7f8c', '#3583b8', '#4f9a45', '#c0392f'];
export const TAPS = [{ x: 0.45, y: 0.35, color: 0 }, { x: 0.3, y: 0.58, color: 1 }, { x: 0.3, y: 0.8, color: 2 }, { x: 0.7, y: 0.74, color: 3 }, { x: 0.03, y: 0.05, color: null }, { x: 0.9, y: 0.1, color: null }];

export const paintingMap = () => colorMap(painting(), TAPS, 1);
export const readingsFor = (hexes) => hexes.map((h) => [shares(guess(h, SPOOLS))]);

// Move a printed part to its place in the finished sculpture.
export function placed({ solid, turn: t, move: m }) {
  return solid.transform([t[0][0], t[1][0], t[2][0], 0, t[0][1], t[1][1], t[2][1], 0, t[0][2], t[1][2], t[2][2], 0, m[0], m[1], m[2], 1]);
}
