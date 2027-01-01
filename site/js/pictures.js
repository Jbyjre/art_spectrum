// Pictures of the patterns. A helper makes them, so the page never stands still for that.

import { lace } from './pattern.js';
import { heightAt, tileFor, unpackTile } from './tiles.js';

// A tile lit from the top left, and repeated to show how it goes on.
export function tilePicture(tile, side, repeats = 2, rgb = [150, 176, 190]) {
  const out = new Uint8ClampedArray(4 * side * side), wide = side / repeats, deep = wide * 0.35;
  const at = (x, y) => heightAt(tile, x, y, wide);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const h = at(x + 0.5, y + 0.5), gx = (at(x + 1.5, y + 0.5) - at(x - 0.5, y + 0.5)) * deep * 0.5, gy = (at(x + 0.5, y + 1.5) - at(x + 0.5, y - 0.5)) * deep * 0.5;
    const lit = Math.max(0, (1 + 0.7 * (gx + gy)) / Math.hypot(gx, gy, 1) / 1.25), shade = (0.32 + 0.68 * h) * (0.45 + 0.75 * lit);
    for (let c = 0; c < 3; c++) out[4 * (y * side + x) + c] = Math.min(255, rgb[c] * shade * 1.15);
    out[4 * (y * side + x) + 3] = 255;
  }
  return out;
}

// The deep lace is drawn without a tile, so its picture gets one here.
function laceTile(read, n = 120) {
  const line = lace([read]);
  return Float32Array.from({ length: n * n }, (_, k) => {
    const x = (k % n) / n, y = Math.floor(k / n) / n, [, away] = line(2.4 * x, 2.4 * y), [, fine] = line(5 * x + 0.4, 5 * y);
    return away < 0.09 ? 1 : away < 0.14 ? 0.8 : away < 0.19 ? 0.6 : fine < 0.1 ? 0.3 : 0;
  });
}

// One of each pattern in the first color and from its numbers, and a big one of a pattern someone made.
export function pictures({ names, reads, hex, mine, side, big }) {
  const rgb = [1, 3, 5].map((i) => 40 + 0.84 * parseInt(hex.slice(i, i + 2), 16)), own = mine && unpackTile(mine);
  return {
    small: names.map((name) => { const tile = name === 'lace' ? laceTile(reads[0]) : tileFor(name, reads, 0, mine); return tile && tilePicture(tile, side, 1, rgb); }),
    own: own && tilePicture(own, big, 2, rgb),
  };
}
