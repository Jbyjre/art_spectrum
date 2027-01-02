// Runs real photos of art through the page's own finder and scores what came out.

import { readFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import * as ort from '../site/vendor/ort.wasm.min.mjs';
import { layOut } from '../site/js/areas.js';
import { hexToLab, toLab } from '../site/js/color.js';
import { artIn, deepIn } from '../site/js/eye.js';
import { seek } from '../site/js/worker.js';
import decode from './real/jpeg.cjs';

const here = (path) => new URL(path, import.meta.url), ALL = { left: 0, top: 0, right: 1, bottom: 1 };
Object.assign(ort.env.wasm, { numThreads: 1, wasmBinary: await readFile(here('../site/vendor/ort-wasm-simd-threaded.wasm')) });
const network = async (name) => ({ ort, session: await ort.InferenceSession.create(new Uint8Array(await readFile(here(`../site/vendor/${name}`))), { executionProviders: ['wasm'] }) }), art = network('art.onnx'), depth = network('depth.onnx');

// A crop of the photo, 320 wide, the way the page's canvas makes it. `light` changes the light in the room.
function cut({ width, height, data }, { left, top, right, bottom }, light = null) {
  const w = 320, h = Math.max(8, Math.round((w * (bottom - top) * height) / ((right - left) * width))), out = new Uint8ClampedArray(4 * w * h), sx = ((right - left) * width) / w, sy = ((bottom - top) * height) / h, n = Math.max(1, Math.ceil(sx)), m = Math.max(1, Math.ceil(sy));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sum = [0, 0, 0];
    for (let q = 0; q < m; q++) for (let p = 0; p < n; p++) {
      const x = Math.min(width - 1.001, Math.max(0, left * width + (i + (p + 0.5) / n) * sx - 0.5)), y = Math.min(height - 1.001, Math.max(0, top * height + (j + (q + 0.5) / m) * sy - 0.5)), a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, k = 4 * (b * width + a), l = k + 4 * width;
      for (let c = 0; c < 3; c++) sum[c] += (data[k + c] * (1 - u) + data[k + 4 + c] * u) * (1 - v) + (data[l + c] * (1 - u) + data[l + 4 + c] * u) * v;
    }
    sum.forEach((v, c) => { const one = v / (n * m); out[4 * (j * w + i) + c] = light ? 255 * (one / 255) ** light.gamma * light.gain[c] : one; });
    out[4 * (j * w + i) + 3] = 255;
  }
  return { width: w, height: h, data: out };
}

// Which printed blob lies at a spot, from 0 to 1 across the crop, or null.
async function blobs(photo, crop = ALL, light = null) {
  const see = (p) => artIn(p, art), deep = (p) => deepIn(p, depth);
  let found = await seek({ picture: cut(photo, crop, light), most: 12, zoom: true }, see, deep), inner = ALL;
  if (found.closer) {
    inner = found.closer;
    const x = (v) => crop.left + v * (crop.right - crop.left), y = (v) => crop.top + v * (crop.bottom - crop.top);
    found = await seek({ picture: cut(photo, { left: x(inner.left), top: y(inner.top), right: x(inner.right), bottom: y(inner.bottom) }, light), wide: { picture: cut(photo, crop, light), box: inner }, how: 'piece', most: 12 }, see, deep);
  }
  let width = 170, tall = (170 * found.height) / found.width;
  if (tall > 175) { width *= 175 / tall; tall = 175; }
  const f = layOut(found, { width, tall, spacing: 0.74, grid: 0.45, must: found.shapes.map((_, i) => i) }), at = (across, down) => {
    const u = (across - inner.left) / (inner.right - inner.left), v = (down - inner.top) / (inner.bottom - inner.top), k = f && u >= 0 && v >= 0 && u <= 1 && v <= 1 ? Math.round(((1 - v) * tall - f.y0) / f.spacing) * f.nx + Math.round((u * width - f.x0) / f.spacing) : -1, area = k < 0 ? null : f.areas.find((a) => a.mask[k]);
    return area ? found.shapes[area.color].hex : null;
  };
  return { at, count: f?.areas.length || 0, found };
}

// Light and dark count half: glare and shade change them, and a filament has only one.
const apart = (a, b) => Math.hypot(0.5 * (a[0] - b[0]), a[1] - b[1], a[2] - b[2]);
function colorAt({ width, height, data }, x, y, sharp) {
  const seen = [[], [], []], r = sharp ? 1 : Math.max(1, Math.round(0.008 * width)), i = Math.round(x * (width - 1)), j = Math.round(y * (height - 1));
  for (let q = Math.max(0, j - r); q <= Math.min(height - 1, j + r); q++) for (let p = Math.max(0, i - r); p <= Math.min(width - 1, i + r); p++) seen.forEach((list, c) => list.push(data[4 * (q * width + p) + c]));
  return toLab(...seen.map((list) => list.sort((a, b) => a - b)[list.length >> 1]));
}
// A label can sit on a line or a fold, so look a little around it too.
const near = (at, x, y) => [[0, 0], [0.012, 0], [-0.012, 0], [0, 0.012], [0, -0.012]].map(([a, b]) => at(x + a, y + b)).find(Boolean) || null;

const CHANGES = [{ crop: { left: 0.03, top: 0.02, right: 0.98, bottom: 0.99 } }, { crop: { left: 0, top: 0.04, right: 0.96, bottom: 0.97 } }, { light: { gamma: 0.8, gain: [1, 1, 1] } }, { light: { gamma: 1.2, gain: [1.06, 1, 0.92] } }];

for (const { name, info, again } of workerData) {
  const photo = decode(await readFile(here(`real/${name}.jpg`))), start = performance.now(), first = await blobs(photo), took = performance.now() - start;
  const got = info.shapes.map(([what, x, y]) => ({ what, x, y, hex: near(first.at, x, y), real: colorAt(photo, x, y, info.sharp) })), missing = [];
  for (const g of got) {
    const other = got.find((o) => o !== g && o.hex && o.hex === g.hex && apart(o.real, g.real) > 18);
    if (!g.hex) missing.push(`${g.what} is gone`);
    else if (apart(hexToLab(g.hex), g.real) > 26) missing.push(`${g.what} has another color`);
    else if (other && apart(hexToLab(g.hex), g.real) > apart(hexToLab(g.hex), other.real)) missing.push(`${g.what} went into ${other.what}`);
  }
  // Same spot, same answer: out of the art both times, or in it with about the same color.
  let same = 0, all = 0;
  for (const { crop = ALL, light } of again ? CHANGES : []) {
    const next = await blobs(photo, crop, light);
    for (let j = 1; j < 24; j++) for (let i = 1; i < 24; i++) {
      const a = first.at(crop.left + (i / 24) * (crop.right - crop.left), crop.top + (j / 24) * (crop.bottom - crop.top)), b = next.at(i / 24, j / 24);
      all++;
      if (a && b ? apart(hexToLab(a), hexToLab(b)) < 14 : !a && !b) same++;
    }
  }
  parentPort.postMessage({ name, took, blobs: first.count, how: first.found.how, trouble: first.found.trouble, shapes: got.length, kept: got.length - missing.length, missing, room: info.room.length, leaked: info.room.filter(([x, y]) => first.at(x, y)).length, same, all });
}
