// From a color map to rounded areas that fit together, one for each blob.

import { blur, depth, filled, islands, nearestTo, opened, sample } from './grid.js';
import { wobble } from './pattern.js';

const PAD = 14;                 // empty mm around the picture
const GAP = 0.3;                // mm taken off every edge, so neighbors don't touch
const GROWN = 6, NECK = 5;      // mm from the middle to the edge, for small things someone tapped

// `readings` holds eight shares for each tapped color, or null for plain outlines. `tall` over `width` can
// differ from the photo, which is how soft hills squash it into a floor plan.
// The colors in `must` always get a blob, however small or far away they are.
export function layOut(map, readings, { width, tall, round, spacing: s, most = 8, must = [] }) {
  const nx = Math.ceil((width + 2 * PAD) / s) + 1, ny = Math.ceil((tall + 2 * PAD) / s) + 1, n = nx * ny;
  const X = (i) => i * s - PAD, Y = (j) => j * s - PAD;
  const each = (make) => {
    const out = new Float32Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out[j * nx + i] = make(X(i), Y(j));
    return out;
  };

  const total = new Float32Array(n), found = readings.map((shares, c) => {
    const flat = Float32Array.from(map.labels, (v) => (v === c ? 1 : 0));
    const ring = wobble(shares);
    const soft = blur(each((x, y) => (x < 0 || y < 0 || x > width || y > tall ? 0 : sample(flat, map.width, map.height, (x / width) * map.width, (1 - y / tall) * map.height))), nx, ny, (round * width) / s);
    // The reading pushes the outline in and out a little.
    const w = each((x, y) => 1 + 0.1 * ring((2 * x) / (0.8 * width), (2 * y) / (0.8 * width)));
    for (let k = 0; k < n; k++) total[k] += soft[k] *= w[k];
    return soft;
  });

  // Art that fills its whole photo has no outline of its own, so it gets a
  // pebble's. Other art only has its corners eased, in case the photo cut it off.
  let covered = 0;
  for (const v of map.labels) if (v < readings.length) covered++;
  const full = covered / map.labels.length > 0.88, [power, swell, ripple] = full ? [2.7, 1.045, 0.1] : [5, 1.02, 0.05];
  const mean = readings[0] && readings[0].map((_, b) => readings.reduce((sum, r) => sum + r[b], 0) / readings.length), ring = wobble(mean);
  const near = blur(total, nx, ny, (full ? 0.03 * width : 0.7 * round * width) / s), rough = new Uint8Array(n);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = X(i), y = Y(j), far = Math.abs((2 * x) / width - 1) ** power + Math.abs((2 * y) / tall - 1) ** power;
      rough[j * nx + i] = near[j * nx + i] > 0.45 && far / swell ** power + ripple * ring((2 * x) / (1.1 * width), (2 * y) / (1.1 * width)) < 1 ? 1 : 0;
    }
  }
  const pieces = islands(rough, nx, ny);
  if (!pieces.length) return null;
  const body = filled(pieces[0].mask, nx, ny);

  // Thinner arms are dropped, so they don't snap off.
  const narrowest = Math.min(7, Math.max(5, 0.041 * width));
  let kept = [];
  found.forEach((soft, color) => {
    const mine = new Uint8Array(n);
    for (let k = 0; k < n; k++) mine[k] = body[k] && found.every((other) => other === soft || other[k] < soft[k]) ? 1 : 0;
    const parts = islands(opened(mine, nx, ny, narrowest / 2 / s), nx, ny);
    parts.slice(0, 3).filter((p) => p.size * s * s > Math.max(0.0045 * width * width, 0.1 * parts[0].size * s * s)).forEach((p) => kept.push({ color, mask: p.mask, size: p.size }));
  });
  for (const color of must) if (!kept.some((p) => p.color === color)) addTapped(color);
  // The smallest ones go when there are too many. Their neighbors take over the room.
  const first = (p) => (must.includes(p.color) && kept.find((q) => q.color === p.color) === p ? 1 : 0);
  most = Math.max(most, must.length);
  if (kept.length > most) kept = kept.map((p) => [first(p), p]).sort(([a, p], [b, q]) => b - a || q.size - p.size).slice(0, most).map(([, p]) => p).sort((a, b) => a.color - b.color);
  if (!kept.length) return null;

  let areas = share(kept);
  // A blob too slim for a pin, or for its size, goes to its neighbors.
  const slim = (a) => !a.from.tapped && a.edge.reduce((m, v) => Math.max(m, v), 0) < Math.max(3.6, 0.026 * width);
  while (areas.length > 1 && areas.some(slim)) {
    const least = areas.filter(slim).reduce((a, b) => (b.from.size < a.from.size ? b : a)).from;
    kept = kept.filter((a) => a !== least);
    if (must.includes(least.color) && !kept.some((a) => a.color === least.color)) addTapped(least.color);
    areas = share(kept);
  }
  for (const a of areas) a.mask = Uint8Array.from(a.edge, (v) => (v > 0 ? 1 : 0));
  return { nx, ny, spacing: s, x0: -PAD, y0: -PAD, width, tall, areas, edge: edgeOf(body, nx, ny, s, 0) };

  // Grows a small spot until a pin fits, and joins it to the rest with a neck.
  function addTapped(color) {
    const spot = each((x, y) => (x < 0 || y < 0 || x > width || y > tall ? 0 : map.labels[Math.min(map.height - 1, Math.floor((1 - y / tall) * map.height)) * map.width + Math.min(map.width - 1, Math.floor((x / width) * map.width))] === color ? 1 : 0));
    const [seed] = islands(Uint8Array.from(spot), nx, ny);
    if (!seed) return;
    const inside = depth(seed.mask, nx, ny).reduce((m, v) => Math.max(m, v), 0) * s, away = nearestTo(seed.mask, nx, ny), room = Math.max(0, GROWN - inside), mask = new Uint8Array(n);
    for (let k = 0; k < n; k++) mask[k] = Math.hypot((k % nx) - (away.from[k] % nx), Math.floor(k / nx) - Math.floor(away.from[k] / nx)) * s <= room ? 1 : 0;
    const { from } = nearestTo(body, nx, ny), far = (k) => Math.hypot((k % nx) - (from[k] % nx), Math.floor(k / nx) - Math.floor(from[k] / nx));
    let a = -1;
    mask.forEach((v, k) => { if (v && (a < 0 || far(k) < far(a))) a = k; });
    const b = from[a], [ax, ay, bx, by] = [a % nx, Math.floor(a / nx), b % nx, Math.floor(b / nx)], long = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    for (let k = 0; k < n; k++) {
      const x = k % nx, y = (k - x) / nx, t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long));
      if (mask[k] || Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) * s < NECK) body[k] = 1;
    }
    for (const p of kept) for (let k = 0; k < n; k++) if (p.mask[k] && mask[k]) { if (p.tapped) mask[k] = 0; else p.mask[k] = 0; }
    kept.push({ color, mask, size: mask.reduce((sum, v) => sum + v, 0), tapped: true });
  }

  // Hands what's left over to the nearest area, then rounds the corners.
  function share(kept) {
    const whose = new Int8Array(n).fill(-1);
    kept.forEach((a, me) => a.mask.forEach((v, k) => { if (v) whose[k] = me; }));
    const { from } = nearestTo(whose.map((v) => (v < 0 ? 0 : 1)), nx, ny);
    return kept.map((a, me) => {
      const mask = new Float32Array(n);
      for (let k = 0; k < n; k++) mask[k] = body[k] && whose[from[k]] === me ? 1 : 0;
      const [whole] = islands(Uint8Array.from(blur(mask, nx, ny, 1.4 / s), (v) => (v > 0.5 ? 1 : 0)), nx, ny);
      return whole && { color: a.color, from: a, edge: edgeOf(whole.mask, nx, ny, s, GAP) };
    }).filter(Boolean);
  }
}

const edgeOf = (mask, nx, ny, s, less) => blur(depth(mask, nx, ny), nx, ny, 1.3).map((d) => d * s - less);

// The middle of the biggest circle that fits, then the next ones at least `apart` mm away.
export function roomiest({ nx, ny, spacing: s, x0, y0 }, edge, count, apart, least) {
  const out = [];
  for (let turn = 0; turn < count; turn++) {
    let best = -1, top = least;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (edge[k] > top && out.every((p) => Math.hypot(p.x - x0 - i * s, p.y - y0 - j * s) >= apart)) { top = edge[k]; best = k; }
      }
    }
    if (best < 0) break;
    out.push({ x: x0 + (best % nx) * s, y: y0 + Math.floor(best / nx) * s, room: top });
  }
  return out;
}
