// Patterns that repeat like tiles. Each is a square of heights seen from straight
// above: 1 is level with the blob's skin and 0 is the bottom of the deepest pocket.
// Nothing hangs over anything, so every one of them prints without supports.

import { MODES, TILT } from './bands.js';

export const SIZE = 40;                 // mm, one repeat
export const TALL = 14, FLOOR = 2;      // mm, the box people draw in, and what stays at its bottom
const N = 200;                          // cells along a side, 0.2 mm each

const grid = (n, f) => {
  const h = new Float32Array(n * n), s = SIZE / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = f((i + 0.5) * s, (j + 0.5) * s);
  return h;
};

// ---------- color layers: three colors, each with its own rings of lace, one above the other ----------

const PETALS = 8;
export const weights = (read) => {
  const w = read.map((v) => Math.max(v, 0)), sum = w.reduce((a, b) => a + b, 0) || 1, square = w.map((v) => (v / sum) ** 2), all = square.reduce((a, b) => a + b, 0) || 1;
  return square.map((v) => v / all);
};
// The height of the wave at u, v. Its zero lines are the lace.
function wave(u, v, w) {
  let f = 0;
  for (let b = 0; b < 8; b++) {
    const [p, q] = MODES[b];
    f += w[b] * (Math.cos(q * Math.PI * v) * Math.cos(p * Math.PI * u) - TILT * Math.cos(p * Math.PI * v) * Math.cos(q * Math.PI * u));
  }
  return f;
}
// Folds the square into half a petal, so one drawing shows up sixteen times.
function fold(x, y) {
  const r = Math.hypot(x, y), half = Math.PI / PETALS;
  let a = (Math.atan2(y, x) + half) % (2 * half);
  if (a < 0) a += 2 * half;
  a = Math.abs(a - half);
  return [r * Math.cos(a), r * Math.sin(a)];
}
// How far every cell is from the nearest zero line, in mm.
function toLines(f, nx, ny, step) {
  const d = new Float32Array(nx * ny).fill(1e6);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, a = f[k];
    for (const [di, dj] of [[1, 0], [0, 1]]) {
      if (i + di >= nx || j + dj >= ny) continue;
      const m = k + di + dj * nx, b = f[m];
      if (a === 0 || a * b < 0) { const t = a === b ? 0 : a / (a - b); d[k] = Math.min(d[k], t); d[m] = Math.min(d[m], 1 - t); }
    }
  }
  const pass = (k, m, c) => { if (d[m] + c < d[k]) d[k] = d[m] + c; }, slant = 1.3507, straight = 0.9551;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (i) pass(k, k - 1, straight);
    if (j) { pass(k, k - nx, straight); if (i) pass(k, k - nx - 1, slant); if (i < nx - 1) pass(k, k - nx + 1, slant); }
  }
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i;
    if (i < nx - 1) pass(k, k + 1, straight);
    if (j < ny - 1) { pass(k, k + nx, straight); if (i < nx - 1) pass(k, k + nx + 1, slant); if (i) pass(k, k + nx - 1, slant); }
  }
  return d.map((v) => v * step);
}
// reads: three sets of eight color numbers, the top layer first. cells: how wide each wave is, in mm.
export function colorLayers(reads, cells, n = N) {
  const pad = Math.round(n / 20), m = n + 2 * pad, step = SIZE / n, place = (q) => (((q - pad + 0.5) * step + SIZE) % SIZE) - SIZE / 2;
  const far = reads.map((read, k) => {
    const w = weights(read), f = new Float32Array(m * m);
    // One eighth of the square is worked out, and the rest mirrors it.
    for (let j = 0; j < m; j++) for (let i = 0; i <= Math.min(j, m - 1 - j); i++) {
      const [u, v] = fold(place(i), place(j)), z = wave((2 * u) / cells[k], (2 * v) / cells[k], w), e = m - 1;
      for (const at of [j * m + i, i * m + j, j * m + e - i, (e - i) * m + j, (e - j) * m + i, i * m + e - j, (e - j) * m + e - i, (e - i) * m + e - j]) f[at] = z;
    }
    return toLines(f, m, m, step);
  });
  const levels = [1, 0.86, 0.68, 0.52, 0.34, 0.17], h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j + pad) * m + i + pad, [a, b, c] = far.map((d) => d[k]), past = [a - 0.65, a - 1.15];
    past.push(Math.min(past[1] - 0.25, b - 0.55)); past.push(Math.min(past[2] - 0.45, b - 1));
    past.push(Math.min(past[3] - 0.25, c - 0.5)); past.push(Math.min(past[4] - 0.45, c - 0.95));
    h[j * n + i] = levels[past.findIndex((v) => v < 0)] ?? 0;
  }
  return h;
}

// ---------- star screens: four screens of eight-pointed stars, each finer and deeper ----------

// How far x, y is from the middle of the nearest line of screen k.
function toScreen(x, y, k) {
  const c = SIZE / Math.SQRT2 ** k, turn = k % 2 ? Math.PI / 4 : 0, cos = Math.cos(turn), sin = Math.sin(turn), r = c / Math.SQRT2 / 2;
  const u = (x - SIZE / 2) * cos + (y - SIZE / 2) * sin, v = (y - SIZE / 2) * cos - (x - SIZE / 2) * sin, iu = Math.round(u / c), iv = Math.round(v / c);
  let best = 1e9;
  for (let i = iu - 1; i <= iu + 1; i++) for (let j = iv - 1; j <= iv + 1; j++) {
    const a = u - i * c, b = v - j * c, p = (a + b) / Math.SQRT2, q = (b - a) / Math.SQRT2;
    best = Math.min(best, Math.abs(Math.max(Math.abs(a), Math.abs(b)) - r), Math.abs(Math.max(Math.abs(p), Math.abs(q)) - r));
  }
  return best;
}
export function starScreens(n = N) {
  const width = [1.8, 1.45, 1.25, 1.1], levels = [1, 0.77, 0.54, 0.31], ledge = 0.35;
  return grid(n, (x, y) => {
    const d = width.map((_, k) => toScreen(x, y, k));
    return levels[levels.findIndex((_, k) => d.slice(0, k + 1).some((v, j) => v < width[j] / 2 + ledge * (k - j)))] ?? 0;
  });
}

// ---------- whirlpool: stars that turn a little with every step down ----------

const within = (ring, x, y) => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a) on = !on;
  }
  return on;
};
const star = (cx, cy, radii, count, degrees) => Array.from({ length: count }, (_, i) => {
  const a = ((degrees + (i * 360) / count) * Math.PI) / 180, r = radii[i % radii.length];
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
});
export function whirlpool(n = N, { steps = 9, turn = 8, wall = 1.3 } = {}) {
  const half = SIZE / 2 - wall / 2, R = half / Math.cos(Math.PI / 8), rc = SIZE / Math.SQRT2 - half - wall, wells = [];
  for (let k = 0; k < steps; k++) {
    const f = 1 - 0.83 * (k / (steps - 1)) ** 0.95, dip = 0.13 * Math.min(1, k / 3), list = [star(SIZE / 2, SIZE / 2, [R * f, R * f * Math.cos(Math.PI / 8) * (1 - dip)], 16, 22.5 + turn * k)];
    if (k < steps - 2) for (const x of [0, SIZE]) for (const y of [0, SIZE]) list.push(star(x, y, [rc * Math.SQRT2 * (1 - (0.8 * k) / (steps - 3))], 4, -9 * k));
    wells.push(list);
  }
  return grid(n, (x, y) => {
    if (toScreen(x, y, 0) < 0.75) return 1;
    let deep = 0;
    while (deep < steps && wells[deep].some((ring) => within(ring, x, y))) deep++;
    return 0.78 * (1 - deep / steps);
  });
}

// ---------- ripples: rings spreading over the tile and meeting, cut as terraces with a thread on every edge ----------

// How many times a wave fits across the tile, and up it, for each of the eight colors.
const ACROSS = [[2, 3], [1, 3], [2, 2], [0, 3], [1, 2], [0, 2], [1, 1], [0, 1]];
export function ripples(read, n = N, { steps = 7, line = 1.3 } = {}) {
  const w = weights(read).map(Math.sqrt), wave = [0, 1].map((side) => ACROSS.map((of) => Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * of[side] * (i + 0.5 - n / 2)) / n))));
  const f = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let b = 0; b < 8; b++) f[j * n + i] += (b % 2 ? -1 : 1) * w[b] * (wave[0][b][i] * wave[1][b][j] + wave[1][b][i] * wave[0][b][j]);
  // Every terrace covers the same share of the tile.
  const up = new Float32Array(n * n), cell = SIZE / n;
  Uint32Array.from(f.keys()).sort((a, b) => f[a] - f[b]).forEach((k, place) => { up[k] = (place * steps) / (n * n); });
  return up.map((v, k) => {
    const i = k % n, j = (k - i) / n, steep = Math.hypot(up[j * n + ((i + 1) % n)] - up[j * n + ((i + n - 1) % n)], up[((j + 1) % n) * n + i] - up[((j + n - 1) % n) * n + i]) / (2 * cell), edge = Math.round(v);
    return Math.min(1, (edge > 0 && Math.abs(v - edge) < (steep * line) / 2 ? edge + 1 : Math.floor(Math.min(v, steps - 0.01))) / steps);
  });
}

// ---------- an example of a pattern somebody could draw: round steps that turn as they go down ----------

const ROUND = [[2.4, [20, 20, 16.6], 8.6], [4.8, [20.43, 21.33, 14], 6.8], [7.2, [19.3, 22.15, 11], 5], [9.6, [18.17, 21.33, 8], 3.2], [12, [18.6, 20, 5], 0]];
export const roundSteps = (n = N) => grid(n, (x, y) => {
  const half = SIZE / 2, corner = Math.hypot(half - Math.abs(x - half), half - Math.abs(y - half)), side = Math.min(Math.hypot(x - half, half - Math.abs(y - half)), Math.hypot(half - Math.abs(x - half), y - half));
  return 1 - ROUND.reduce((deep, [down, [cx, cy, r], rc], i) => (Math.hypot(x - cx, y - cy) < r || corner < rc || (i === 0 && side < 2.2) ? down : deep), 0) / 12;
});

// ---------- one tile for each color ----------

const kept = new Map();
const keep = (key, make) => {
  if (!kept.has(key)) { kept.set(key, make()); if (kept.size > 40) kept.delete(kept.keys().next().value); }
  return kept.get(key);
};
const busy = (read) => { const w = weights(read); return Math.sqrt(MODES.reduce((sum, [p, q], b) => sum + w[b] * (p * p + q * q), 0) / 2); };
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0);
// The two other colors that differ most from this one. With fewer than three, its
// own numbers run backward or start in the middle.
function company(reads, i) {
  const own = reads[i], others = reads.filter((r, j) => j !== i && apart(r, own) > 0.05).sort((a, b) => apart(b, own) - apart(a, own));
  return [own, ...others, [...own].reverse(), [...own.slice(4), ...own.slice(0, 4)]].slice(0, 3);
}
// How wide the waves of each layer are, next to how busy its color is.
const WIDE = [13.5, 11.5, 8];

// The tile of color `i`. reads: eight numbers for each color. mine: a pattern someone made, as letters.
export function tileFor(pattern, reads, i, mine = null, n = N) {
  if (pattern === 'layers') { const three = company(reads, i); return keep(JSON.stringify([n, three]), () => colorLayers(three, three.map((r, k) => Math.min(80, Math.max(28, WIDE[k] * busy(r)))), n)); }
  if (pattern === 'ripples') return keep(`ripples ${n} ${reads[i]}`, () => ripples(reads[i], n));
  return pattern === 'stars' ? keep(`stars ${n}`, () => starScreens(n)) : pattern === 'whirlpool' ? keep(`whirlpool ${n}`, () => whirlpool(n)) : pattern === 'mine' && mine ? keep(mine, () => unpackTile(mine)) : null;
}
export const tilesFor = (pattern, reads, mine = null, n = N) => reads.map((_, i) => tileFor(pattern, reads, i, mine, n));

// The lowest or highest spot within r cells of each one.
function around(h, r, up) {
  const n = Math.sqrt(h.length), out = Float32Array.from(h), far = Math.floor(r), wrap = Int32Array.from({ length: n + 2 * far }, (_, i) => (i - far + n) % n);
  for (let dj = -far; dj <= far; dj++) for (let di = -far; di <= far; di++) {
    if (di * di + dj * dj > r * r || !(di || dj)) continue;
    for (let j = 0, k = 0; j < n; j++) {
      const row = wrap[j + dj + far] * n;
      for (let i = 0; i < n; i++, k++) { const v = h[row + wrap[i + di + far]]; if (up ? v > out[k] : v < out[k]) out[k] = v; }
    }
  }
  return out;
}
// Walls too thin to print get thicker, until they are 2r cells wide.
export function sturdy(tile, r) {
  let h = tile;
  for (let round = 0; round < 3; round++) {
    const wide = around(around(around(h, r, false), r, true), 0.6 * r, true), thin = h.map((v, k) => (v - wide[k] > 0.08 ? v : 0));
    if (!thin.some((v) => v > 0)) break;
    const grown = around(thin, Math.max(1, r / 2), true);
    h = h.map((v, k) => Math.max(v, grown[k]));
  }
  return h;
}
// Steps lean a little, as wide as the spots the tile will be read at.
function softened(tile, reach) {
  const r = Math.round(reach), n = Math.sqrt(tile.length);
  if (r < 1) return tile;
  const pass = (from, step, line) => {
    const to = new Float32Array(from.length);
    for (let j = 0; j < n; j++) {
      const at = (i) => from[j * line + (((i % n) + n) % n) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { to[j * line + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    }
    return to;
  };
  return pass(pass(tile, 1, n), n, 1);
}
// A tile the way it gets printed: `wide` mm across, on a grid of `spacing` mm.
const ready = new WeakMap(), THINNEST = 0.8;
export function printable(tile, wide, spacing) {
  if (!ready.has(tile)) ready.set(tile, new Map());
  const done = ready.get(tile), key = `${wide} ${spacing}`, cell = wide / Math.sqrt(tile.length);
  if (!done.has(key)) done.set(key, softened(sturdy(tile, (THINNEST + Math.min(0.45, spacing)) / 2 / cell), spacing / 2 / cell));
  return done.get(key);
}
// The height at x, y in mm, with the middle of a tile on 0, 0 and a tile every `wide` mm.
export function heightAt(tile, x, y, wide = SIZE) {
  const n = Math.sqrt(tile.length), spot = (v) => { const t = ((((v / wide + 0.5) % 1) + 1) % 1) * n - 0.5, i = Math.floor(t); return [(i + n) % n, (i + 1) % n, t - i]; };
  const [i, i1, a] = spot(x), [j, j1, b] = spot(y);
  return (1 - b) * ((1 - a) * tile[j * n + i] + a * tile[j * n + i1]) + b * ((1 - a) * tile[j1 * n + i] + a * tile[j1 * n + i1]);
}

// The heights a tile steps through, from the top down. A tile without flat steps gets eight even ones.
export function stepsOf(tile) {
  const count = new Float64Array(101);
  for (const v of tile) count[Math.round(100 * v)]++;
  const flat = [...count.keys()].filter((i) => count[i] > 0.004 * tile.length && count[i] >= (count[i - 1] || 0) && count[i] > (count[i + 1] || 0)), held = flat.reduce((sum, i) => sum + count[i] + (count[i - 1] || 0) + (count[i + 1] || 0), 0);
  return (held > 0.85 * tile.length && flat.length < 14 ? flat.map((i) => i / 100) : Array.from({ length: 9 }, (_, i) => i / 8)).sort((a, b) => b - a);
}

// ---------- kept in a project: 200 x 200 heights as letters ----------

const KEPT = N;
export function packTile(tile) {
  const n = Math.sqrt(tile.length), step = n / KEPT, bytes = new Uint8Array(KEPT * KEPT);
  for (let j = 0; j < KEPT; j++) for (let i = 0; i < KEPT; i++) {
    let sum = 0;
    for (let b = 0; b < step; b++) for (let a = 0; a < step; a++) sum += tile[(j * step + b) * n + i * step + a];
    bytes[j * KEPT + i] = Math.round((250 * sum) / step ** 2);
  }
  let words = '';
  for (let i = 0; i < bytes.length; i += 8000) words += String.fromCharCode(...bytes.subarray(i, i + 8000));
  return btoa(words);
}
export function unpackTile(packed) {
  try {
    const words = atob(packed);
    if (words.length !== KEPT * KEPT) return null;
    return Float32Array.from(words, (c) => Math.min(1, c.charCodeAt(0) / 250));
  } catch { return null; }
}
