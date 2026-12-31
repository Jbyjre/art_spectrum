import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import init from '../site/vendor/manifold.js';
import { colorMap } from '../site/js/colormap.js';
import { openEdges, triangles } from '../site/js/files3d.js';
import { nearestTo, opened, sample } from '../site/js/grid.js';
import { guess, shares } from '../site/js/match.js';
import { quick, sculpt, START } from '../site/js/sculpture.js';
import { SPOOLS } from '../site/js/spools.js';
import { engine } from '../site/js/worker.js';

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

// The middle of the weight, from the volume under every triangle.
export function middleOf(solids) {
  const sum = [0, 0, 0, 0];
  for (const solid of solids) {
    const { points, faces } = triangles(solid);
    for (const f of faces) {
      const [a, b, c] = f.map((v) => points[v]), six = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      sum[3] += six;
      for (let k = 0; k < 3; k++) sum[k] += (six * (a[k] + b[k] + c[k])) / 4;
    }
  }
  return sum.slice(0, 3).map((v) => v / sum[3]);
}

// Goes up through a part the way a printer does. Each layer may lean out over the
// one below by a little more than its own height, and nothing may start in the air.
// Pin holes are short bridges, so counting starts above them.
export function hanging(solid, layer = 0.2, from = 5.313) {
  const { min, max } = solid.boundingBox(), c = 0.2, nx = Math.ceil((max[0] - min[0]) / c) + 6, ny = Math.ceil((max[1] - min[1]) / c) + 6, x0 = min[0] - 3 * c, y0 = min[1] - 3 * c;
  // A slice as a grid of 0.2 mm squares.
  const slice = (z) => {
    const cut = solid.slice(z), out = new Uint8Array(nx * ny), rows = Array.from({ length: ny }, () => []);
    for (const ring of cut.toPolygons()) ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length], low = Math.min(ay, by), high = Math.max(ay, by);
      for (let j = Math.max(0, Math.floor((low - y0) / c - 0.5)); j < ny; j++) { const y = y0 + (j + 0.5) * c; if (y >= high) break; if (y >= low) rows[j].push(ax + ((y - ay) * (bx - ax)) / (by - ay)); }
    });
    rows.forEach((row, j) => { row.sort((a, b) => a - b); for (let q = 0; q + 1 < row.length; q += 2) out.fill(1, j * nx + Math.max(0, Math.ceil((row[q] - x0) / c - 0.5)), j * nx + Math.max(0, Math.ceil((row[q + 1] - x0) / c - 0.5))); });
    cut.delete();
    return out;
  };
  const where = [];
  let before = slice(from - layer), most = 0, all = 0, floating = 0;
  for (let z = from; z < max[2]; z += layer) {
    // Each layer may lean out a bit over the one below. More than that hangs.
    const now = slice(z), { far } = nearestTo(before, nx, ny), limit = ((1.25 * layer + 0.1) / c + 0.5) ** 2;
    let over = 0;
    now.forEach((v, k) => { if (v && far[k] > limit) over += c * c; });
    all += over;
    most = Math.max(most, over);
    // Each piece of this layer has to touch the one below somewhere, or come within
    // 0.3 mm of it, which is less than the width of a printed line.
    // Slivers under 0.4 mm are too thin for a nozzle, so a slicer leaves them out.
    const seen = new Uint8Array(now.length);
    for (let start = 0; start < now.length; start++) {
      if (!now[start] || seen[start]) continue;
      const stack = [start];
      let size = 0, held = false, wide = false;
      seen[start] = 1;
      while (stack.length) { const k = stack.pop(); size++; if (far[k] <= 2) held = true; if (now[k + 1] && now[k + nx] && now[k + nx + 1]) wide = true; for (const q of [k - 1, k + 1, k - nx, k + nx]) if (now[q] && !seen[q]) { seen[q] = 1; stack.push(q); } }
      if (!held && wide && size * c * c > 0.4) { floating++; where.push([x0 + (start % nx) * c, y0 + Math.floor(start / nx) * c, z, size * c * c].map((v) => +v.toFixed(1))); }
    }
    before = now;
  }
  return { most, all, floating, where };
}

// How much of the skin faces down steeply enough to droop, above the pin holes.
export function drooping(solid) {
  const { points, faces } = triangles(solid);
  let steep = 0, all = 0;
  for (const f of faces) {
    const [a, b, c] = f.map((v) => points[v]), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...n);
    all += size;
    if (n[2] < -0.75 * size && Math.max(a[2], b[2], c[2]) > 5.1) steep += size;
  }
  return steep / all;
}

// The share of a blob's standing lace that is under 0.8 mm wide, 1 mm below its
// top. Measured between the grid points, because the grid is about that coarse.
export const sunkIn = ({ carved: { tops, surface } }) => tops.map((v, k) => v - surface[k]);
export function thinLines({ nx, ny, spacing }, one, wide = 0.8, by = 3) {
  const { edge, mask } = one, sunk = sunkIn(one);
  let [l, r, t, b] = [nx, 0, ny, 0];
  mask.forEach((v, k) => { if (v) { l = Math.min(l, k % nx); r = Math.max(r, k % nx); t = Math.min(t, Math.floor(k / nx)); b = Math.max(b, Math.floor(k / nx)); } });
  const w = (r - l + 2) * by, h = (b - t + 2) * by, lines = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = l - 1 + i / by, y = t - 1 + j / by;
      if (sample(edge, nx, ny, x, y) > 0 && sample(sunk, nx, ny, x, y) < 1) lines[j * w + i] = 1;
    }
  }
  const kept = opened(lines, w, h, (wide / 2 / spacing) * by);
  let all = 0, thin = 0;
  lines.forEach((v, k) => { if (v) { all++; if (!kept[k]) thin++; } });
  return all ? thin / all : 0;
}

export const NONE = 255, SHARES = readingsFor(PAINTS)[0];
export const wasm = () => readFile(new URL('../site/vendor/manifold.wasm', import.meta.url));
// A color map from a rule: x and y from 0 to 1 in, the number of a color out.
export const mapOf = (color, width = 320, height = 240) => ({ width, height, labels: Uint8Array.from({ length: width * height }, (_, k) => color((k % width) / width, Math.floor(k / width) / height)) });

// Builds a sculpture and checks that every part is whole, closed and pinned.
export async function sound(map, colors, set, must = []) {
  const readings = Array.from({ length: colors }, () => SHARES), full = { ...START, ...set };
  const made = sculpt(await engine(wasm), map, readings, full, quick(full.size), { must });
  if (!made) return null;
  for (const p of made.parts) {
    assert.equal(p.solid.status(), 'NoError', p.id);
    assert.equal(openEdges(triangles(p.solid)), 0, `part ${p.id} is closed`);
    assert.equal(p.solid.decompose().length, 1, `part ${p.id} is one piece`);
  }
  assert.ok(made.pins.count + made.pins.slim >= made.areas.length, `${made.pins.count} pins for ${made.areas.length} blobs`);
  for (const color of must) assert.ok(made.areas.some((a) => a.color === color), `the tapped color ${color} has a blob`);
  return made;
}
