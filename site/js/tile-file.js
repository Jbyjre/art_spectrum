// A pattern somebody drew: an STL, 3MF or OBJ file in, a tile of heights out. Every
// problem comes back as a plain sentence, and most of them get fixed on the way.

import { heightAt, SIZE } from './tiles.js';

const N = 400, THIN = 0.8;              // cells along a side, and the narrowest line in mm a printer draws well
const UNITS = [1, 10, 25.4, 1000, 0.1, 304.8];
const text = (bytes) => new TextDecoder().decode(bytes);

// ---------- reading the three kinds of files into triangles, nine numbers each ----------

function fromStl(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), count = bytes.length > 84 ? view.getUint32(80, true) : 0;
  if (count && 84 + count * 50 <= bytes.length && (84 + count * 50 === bytes.length || text(bytes.subarray(0, 5)) !== 'solid')) {
    const t = new Float32Array(count * 9);
    for (let i = 0; i < count; i++) for (let k = 0; k < 9; k++) t[i * 9 + k] = view.getFloat32(84 + i * 50 + 12 + k * 4, true);
    return t;
  }
  return Float32Array.from([...text(bytes).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap((m) => [+m[1], +m[2], +m[3]]));
}
const facesOf = (points, faces) => Float32Array.from(faces.flatMap((f) => f.flatMap((i) => points[i] || [NaN, NaN, NaN])));
function fromObj(words) {
  const points = [], faces = [];
  for (const line of words.split('\n')) {
    const [kind, ...rest] = line.trim().split(/\s+/);
    if (kind === 'v') points.push(rest.slice(0, 3).map(Number));
    if (kind === 'f') { const at = rest.map((r) => { const i = parseInt(r, 10); return i < 0 ? points.length + i : i - 1; }); for (let i = 1; i + 1 < at.length; i++) faces.push([at[0], at[i], at[i + 1]]); }
  }
  return facesOf(points, faces);
}
// One file out of a zip, or null.
async function unzip(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return null;
  for (let at = view.getUint32(end + 16, true), n = view.getUint16(end + 10, true); n-- && at + 46 <= bytes.length;) {
    const [method, size, long, extra, note, from] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    if (wanted.test(text(bytes.subarray(at + 46, at + 46 + long)))) {
      const start = from + 30 + view.getUint16(from + 26, true) + view.getUint16(from + 28, true), packed = bytes.subarray(start, start + size);
      return method ? new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : packed;
    }
    at += 46 + long + extra + note;
  }
  return null;
}
async function from3mf(bytes) {
  const model = await unzip(bytes, /\.model$/i);
  if (!model) return null;
  const words = text(model), number = (tag, name) => +new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1], out = [];
  const objects = new Map([...words.matchAll(/<(?:\w+:)?object\b[^>]*\bid="(\d+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?object>/g)].map(([, id, inside]) => [id, facesOf(
    [...inside.matchAll(/<(?:\w+:)?vertex\b[^>]*>/g)].map(([tag]) => ['x', 'y', 'z'].map((k) => number(tag, k))),
    [...inside.matchAll(/<(?:\w+:)?triangle\b[^>]*>/g)].map(([tag]) => ['v1', 'v2', 'v3'].map((k) => number(tag, k))))]));
  const items = [...words.matchAll(/<(?:\w+:)?item\b[^>]*>/g)].map(([tag]) => tag);
  for (const tag of items.length ? items : [...objects.keys()].map((id) => `objectid="${id}"`)) {
    const t = objects.get(/objectid="(\d+)"/.exec(tag)?.[1]), m = /transform="([^"]*)"/.exec(tag)?.[1].trim().split(/\s+/).map(Number);
    if (t) for (let i = 0; i < t.length; i += 3) out.push(...(m?.length === 12 ? [0, 1, 2].map((k) => t[i] * m[k] + t[i + 1] * m[3 + k] + t[i + 2] * m[6 + k] + m[9 + k]) : t.subarray(i, i + 3)));
  }
  const unit = { micron: 0.001, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[/\bunit="(\w+)"/.exec(words)?.[1]] || 1;
  return Float32Array.from(out, (v) => v * unit);
}

// ---------- from triangles to heights ----------

const no = (...notes) => ({ ok: false, notes });
const HOW = 'In Fusion, right-click the body in the list on the left, pick Save As Mesh, and choose STL.';

// What is there when you look straight down: heights from 0 to 1, or -1 where nothing is.
function fromAbove(t, low, size) {
  const top = new Float32Array(N * N).fill(-1);
  for (let i = 0; i < t.length; i += 9) {
    const p = [0, 3, 6].map((o) => [((t[i + o] - low[0]) / size[0]) * N - 0.5, ((t[i + o + 1] - low[1]) / size[1]) * N - 0.5, (t[i + o + 2] - low[2]) / size[2]]);
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
    if (Math.abs(area) < 1e-9) continue;
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    for (let y = Math.max(0, Math.ceil(Math.min(...ys))); y <= Math.min(N - 1, Math.floor(Math.max(...ys))); y++) {
      for (let x = Math.max(0, Math.ceil(Math.min(...xs))); x <= Math.min(N - 1, Math.floor(Math.max(...xs))); x++) {
        const a = ((p[1][0] - x) * (p[2][1] - y) - (p[2][0] - x) * (p[1][1] - y)) / area, b = ((p[2][0] - x) * (p[0][1] - y) - (p[0][0] - x) * (p[2][1] - y)) / area, c = 1 - a - b;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
        const z = a * p[0][2] + b * p[1][2] + c * p[2][2];
        if (z > top[y * N + x]) top[y * N + x] = z;
      }
    }
  }
  return top;
}
const boxOf = (t) => {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i++) { low[i % 3] = Math.min(low[i % 3], t[i]); high[i % 3] = Math.max(high[i % 3], t[i]); }
  return { low, size: high.map((v, k) => v - low[k]) };
};
// The same triangles with another direction pointing up. 'x' and 'y' are boxes lying on a side.
const turned = (t, way) => {
  const out = new Float32Array(t.length);
  for (let i = 0; i < t.length; i += 3) { const [x, y, z] = [t[i], t[i + 1], t[i + 2]]; out.set(way === 'y' ? [x, -z, y] : way === 'x' ? [-z, y, x] : [x, -y, -z], i); }
  return out;
};
const lowest = (top) => top.reduce((low, v) => Math.min(low, Math.max(0, v)), 1);
// How much room the shape really fills, from its skin alone.
const volumeOf = (t) => { let v = 0; for (let i = 0; i < t.length; i += 9) v += t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) - t[i + 1] * (t[i + 3] * t[i + 8] - t[i + 5] * t[i + 6]) + t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6]); return Math.abs(v) / 6; };

// The share of the top surface that is thinner than a printer can draw.
function thinShare(h) {
  const need = Math.round((THIN / SIZE) * N), on = (i, j) => h[((j + N) % N) * N + ((i + N) % N)] > 0.9;
  let all = 0, thin = 0;
  for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
    if (!on(i, j)) continue;
    all++;
    for (const [a, b] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const enough = a && b ? need / Math.SQRT2 : need;
      let run = 1;
      for (let k = 1; k < need && on(i + a * k, j + b * k); k++) run++;
      for (let k = 1; k < need && on(i - a * k, j - b * k); k++) run++;
      if (run < enough) { thin++; break; }
    }
  }
  return all ? thin / all : 0;
}

// `notes` holds plain sentences to show. `ok` is false only when there is nothing to use.
export async function tileFrom(buffer) {
  const bytes = new Uint8Array(buffer), start = text(bytes.subarray(0, 400)), notes = [];
  if (bytes.length > 9e7) return no('This file is over 90 MB. Save it again with a lower refinement, and it will look the same here.');
  if (/^ISO-10303|^\s*0\s+SECTION|^%PDF|^AC10/.test(start)) return no(`This isn't a 3D mesh file. ${HOW}`);
  let t;
  if (start.startsWith('PK')) {
    t = await from3mf(bytes).catch(() => null);
    if (!t) return no(`This looks like a Fusion project or a zip file. ${HOW}`);
  } else t = /^\s*v\s/m.test(start) || (/^\s*(#|mtllib|o|g)\b/.test(start) && /^\s*v\s/m.test(text(bytes.subarray(0, 20000)))) ? fromObj(text(bytes)) : fromStl(bytes);
  if (t.length < 9 || t.some((v) => !Number.isFinite(v))) return no(`There is no shape in this file that the page can read. ${HOW}`);

  let { low, size } = boxOf(t);
  if (!(Math.min(...size) > 1e-6 * Math.max(...size))) return no('This shape is flat, so there is no pattern to read. It has to be a block with shapes cut into its top.');
  // Two sides of 40 mm say which way is up and which unit it is in.
  const fits = (a, b, u) => Math.abs(size[a] * u - SIZE) < 0.5 && Math.abs(size[b] * u - SIZE) < 0.5;
  const [unit, way] = UNITS.flatMap((u) => [[u, 'z', 0, 1], [u, 'y', 0, 2], [u, 'x', 1, 2]]).find(([u, , a, b]) => fits(a, b, u)) || [1, 'z'];
  if (unit !== 1) { notes.push('The file was saved in another unit, so the page turned it into millimeters.'); t = t.map((v) => v * unit); }
  if (way !== 'z') { notes.push('The box was lying on its side, so the page stood it up.'); t = turned(t, way); }
  ({ low, size } = boxOf(t));
  const [w, d, tall] = size;
  if (Math.abs(w - SIZE) > 0.5 || Math.abs(d - SIZE) > 0.5) notes.push(`This block is ${w.toFixed(1)} x ${d.toFixed(1)} mm instead of ${SIZE} x ${SIZE}, so the page stretched it to fit.`);

  let top = fromAbove(t, low, size);
  if (lowest(top) > 0.97) {
    const over = turned(t, 'over'), other = fromAbove(over, boxOf(over).low, size);
    if (lowest(other) > 0.97) return no('The top is flat. Cut some shapes into it from above, and save it again.');
    top = other;
    notes.push('The pattern was on the underside, so the page turned the block over.');
  }
  const open = top.reduce((sum, v) => sum + (v < 0), 0) / top.length;
  if (open > 0.002) notes.push('Some cuts go all the way through. The page put a floor in them, so the sculpture stays in one piece.');
  const seen = top.reduce((sum, v) => sum + Math.max(0, v), 0) / top.length, real = volumeOf(t) / (w * d * tall);
  if (real < seen - 0.03) notes.push("Some of it is hidden under an edge. The page looks straight down, so it can't use cuts that go in from the side.");
  const bottom = lowest(top);
  for (let k = 0; k < top.length; k++) top[k] = (Math.max(0, top[k]) - bottom) / (1 - bottom);   // the deepest cut is the bottom of the pocket
  // How much of each pair of sides doesn't match. A wall that runs along a whole side is fine.
  const off = [0, 0];
  for (let k = 0; k < N; k++) { off[0] += Math.abs(top[k * N] - top[k * N + N - 1]) > 0.15; off[1] += Math.abs(top[k] - top[(N - 1) * N + k]) > 0.15; }
  if (off.reduce((sum, v) => sum + (v < 0.95 * N ? v : 0), 0) > 0.16 * N) notes.push("The sides don't match up, so you'll see a line where the pattern repeats. A shape that runs over one side has to come back in on the opposite side.");
  if (thinShare(top) > 0.02) notes.push(`Some walls are thinner than ${THIN} mm. A printer would skip them, so the page made them thicker.`);
  return { ok: true, tile: top, notes, size };
}

// A picture of a tile, two repeats wide, lit from the top left.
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
