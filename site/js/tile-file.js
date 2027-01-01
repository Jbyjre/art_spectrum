// A pattern somebody drew: an STL, 3MF or OBJ file in, a tile of heights out. Every
// problem comes back as a plain sentence, and most of them get fixed on the way.

import { Problem } from './bands.js';
import { SIZE } from './tiles.js';

const N = 400, THIN = 0.8;              // cells along a side, and the narrowest line in mm a printer draws well
const UNITS = [1, 10, 25.4, 1000, 0.1, 304.8];
const text = (bytes) => new TextDecoder().decode(bytes);

// ---------- reading the three kinds of files into triangles, nine numbers each ----------

const PART = 50 * 60000;                // bytes of a file to read at a time
const textOf = async (file, from, to) => text(await file.slice(from, to).arrayBuffer());

// STL files come in parts, because a fine one from Fusion can be bigger than the memory.
const stlParts = (file, count) => ({ async *[Symbol.asyncIterator]() {
  for (let at = 84, end = 84 + 50 * count; at < end; at += PART) {
    const view = new DataView(await file.slice(at, Math.min(end, at + PART)).arrayBuffer()), t = new Float32Array((view.byteLength / 50) * 9);
    for (let i = 0; i < t.length; i += 9) for (let k = 0; k < 9; k++) t[i + k] = view.getFloat32((i / 9) * 50 + 12 + 4 * k, true);
    yield t;
  }
} });
const numbersIn = (words) => Float32Array.from([...words.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap((m) => [+m[1], +m[2], +m[3]]));
const wordParts = (file) => ({ async *[Symbol.asyncIterator]() {
  let rest = '';
  for (let at = 0; at < file.size; at += PART) {
    rest += await textOf(file, at, at + PART);
    const end = rest.lastIndexOf('endfacet');
    if (end < 0) continue;
    yield numbersIn(rest.slice(0, end));
    rest = rest.slice(end);
  }
  yield numbersIn(rest);
} });
async function fromStl(file, start) {
  const view = file.size > 134 ? new DataView(await file.slice(80, 134).arrayBuffer()) : null, count = view?.getUint32(0, true) || 0, end = 84 + 50 * count;
  if (count && (end === file.size || (end < file.size && !start.startsWith('solid')))) return stlParts(file, count);
  // A copy that stopped halfway: fewer triangles than it says, but the first one is fine.
  const first = Array.from({ length: view ? 12 : 0 }, (_, k) => view.getFloat32(4 + 4 * k, true));
  if (count && end > file.size && count < 1e8 && Math.abs(Math.hypot(...first.slice(0, 3)) - 1) < 0.01 && first.every((v) => Math.abs(v) < 1e5)) return 'cut off';
  return wordParts(file);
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
  const find = Object.fromEntries(['x', 'y', 'z', 'v1', 'v2', 'v3'].map((name) => [name, new RegExp(`\\b${name}="([^"]*)"`)])), number = (tag, name) => +find[name].exec(tag)?.[1], words = text(model), out = [];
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
// Every part of the file adds its triangles to `top`.
function fromAbove(top, t, low, size) {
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
}
// The same triangles with another direction pointing up. 'x' and 'y' are boxes lying on a side.
const turned = (t, way) => {
  const out = new Float32Array(t.length);
  for (let i = 0; i < t.length; i += 3) { const [x, y, z] = [t[i], t[i + 1], t[i + 2]]; out.set(way === 'y' ? [x, -z, y] : way === 'x' ? [-z, y, x] : [x, -y, -z], i); }
  return out;
};
const lowest = (top) => top.reduce((low, v) => Math.min(low, Math.max(0, v)), 1);
// How much room the shape really fills, from its skin alone.
const volumeOf = (t) => { let v = 0; for (let i = 0; i < t.length; i += 9) v += t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) - t[i + 1] * (t[i + 3] * t[i + 8] - t[i + 5] * t[i + 6]) + t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6]); return v / 6; };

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
export async function tileFrom(source) {
  const file = source instanceof Blob ? source : new Blob([source]), notes = [];
  const start = await textOf(file, 0, 400).catch(() => { throw new Problem("That file can't be read right now. Copy it to this computer and choose it again."); });
  if (/^ISO-10303|^\s*0\s+SECTION|^%PDF|^AC10/.test(start)) return no(`This isn't a 3D mesh file. ${HOW}`);
  const packed = start.startsWith('PK'), points = !packed && (/^\s*v\s/m.test(start) || (/^\s*(#|mtllib|o|g)\b/.test(start) && /^\s*v\s/m.test(await textOf(file, 0, 20000))));
  if (file.size > (packed || points ? 9e7 : 1e9)) return no(`This file is very big. ${packed || points ? 'Save it as an STL, or' : 'Save it again'} with a lower refinement, and it will look the same here.`);
  let parts;
  if (packed) {
    parts = [await from3mf(new Uint8Array(await file.arrayBuffer())).catch(() => null)];
    if (!parts[0]) return no(`This looks like a Fusion project or a zip file. ${HOW}`);
  } else parts = points ? [fromObj(await file.text())] : await fromStl(file, start);
  if (parts === 'cut off') return no('Part of this file is missing. Copy it again, or save it again from Fusion.');

  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  let many = 0, broken = false, room = 0;
  for await (const t of parts) {
    many += t.length;
    for (let i = 0; i < t.length; i++) { const v = t[i], k = i % 3; if (!Number.isFinite(v)) broken = true; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; }
  }
  if (many < 9 || broken) return no(`There is no shape in this file that the page can read. ${HOW}`);
  const size = high.map((v, k) => v - low[k]);
  if (!(Math.min(...size) > 1e-6 * Math.max(...size))) return no('This shape is flat, so there is no pattern to read. It has to be a block with shapes cut into its top.');
  // Two sides of 40 mm say which way is up and which unit it is in.
  const fits = (a, b, u) => Math.abs(size[a] * u - SIZE) < 0.5 && Math.abs(size[b] * u - SIZE) < 0.5;
  const [unit, way] = UNITS.flatMap((u) => [[u, 'z', 0, 1], [u, 'y', 0, 2], [u, 'x', 1, 2]]).find(([u, , a, b]) => fits(a, b, u)) || [1, 'z'];
  if (unit !== 1) notes.push('The file was saved in another unit, so the page turned it into millimeters.');
  if (way !== 'z') notes.push('The box was lying on its side, so the page stood it up.');

  // The same once more with the block standing up. `over` looks at it from below.
  const stand = (v, over) => { const up = way === 'z' ? v : turned(v, way); return over ? turned(up, 'over') : up; };
  const corners = (over) => { const two = stand(Float32Array.of(...low, ...high), over), ends = [0, 1, 2].map((k) => [two[k], two[k + 3]].sort((a, b) => a - b)); return [ends.map(([a]) => a), ends.map(([a, b]) => b - a)]; };
  const look = async (over) => {
    const top = new Float32Array(N * N).fill(-1), [from, box] = corners(over);
    for await (const t of parts) { const up = stand(t, over); fromAbove(top, up, from, box); if (!over) room += volumeOf(up); }
    return top;
  };
  const [w, d, tall] = corners(false)[1].map((v) => v * unit);
  if (Math.abs(w - SIZE) > 0.5 || Math.abs(d - SIZE) > 0.5) notes.push(`This block is ${w.toFixed(1)} x ${d.toFixed(1)} mm instead of ${SIZE} x ${SIZE}, so the page stretched it to fit.`);

  let top = await look(false);
  if (lowest(top) > 0.97) {
    top = await look(true);
    if (lowest(top) > 0.97) return no('The top is flat. Cut some shapes into it from above, and save it again.');
    notes.push('The pattern was on the underside, so the page turned the block over.');
  }
  const open = top.reduce((sum, v) => sum + (v < 0), 0) / top.length;
  if (open > 0.002) notes.push('Some cuts go all the way through. The page put a floor in them, so the sculpture stays in one piece.');
  const seen = top.reduce((sum, v) => sum + Math.max(0, v), 0) / top.length, real = (Math.abs(room) * unit ** 3) / (w * d * tall);
  if (real < seen - 0.03) notes.push('Some of the block is hollow where you can\'t see it from above. The page only uses what shows when you look straight down.');
  const bottom = lowest(top);
  for (let k = 0; k < top.length; k++) top[k] = (Math.max(0, top[k]) - bottom) / (1 - bottom);   // the deepest cut is the bottom of the pocket
  // How much of each pair of sides doesn't match. A wall that runs along a whole side is fine.
  const off = [0, 0];
  for (let k = 0; k < N; k++) { off[0] += Math.abs(top[k * N] - top[k * N + N - 1]) > 0.15; off[1] += Math.abs(top[k] - top[(N - 1) * N + k]) > 0.15; }
  if (off.reduce((sum, v) => sum + (v < 0.95 * N ? v : 0), 0) > 0.16 * N) notes.push("The sides don't match up, so you'll see a line where the pattern repeats. A shape that runs over one side has to come back in on the opposite side.");
  if (thinShare(top) > 0.02) notes.push(`Some walls are thinner than ${THIN} mm. A printer would skip them, so the page made them thicker.`);
  return { ok: true, tile: top, notes, size: [w, d, tall] };
}
