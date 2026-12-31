// Finds the shapes in a picture of art: which part is the art at all, and which
// color areas in it are worth a blob of their own.

import { toHex, toLinearByte } from './color.js';
import { islands } from './grid.js';
import { NONE, pack } from './shapemap.js';
import { calm, labOf, patches, shapesFrom, unlike } from './regions.js';

const OUT = NONE;
export const MOST = 12;         // shapes, unless someone asks for more or fewer
const SURE = 0.42, MAYBE = 0.1;   // how much the network has to see art in a patch, by itself or next to a sure one

// `seen` is how much each spot of the picture looks like the thing the photo is of,
// from 0 to 1 on a 320 by 320 grid, or null when that isn't known.
const lookup = ({ width: w, height: h }, seen, size = 320) => Float32Array.from({ length: w * h }, (_, k) => {
  const x = k % w, y = (k - x) / w;
  return seen[Math.min(size - 1, Math.floor(((y + 0.5) / h) * size)) * size + Math.min(size - 1, Math.floor(((x + 0.5) / w) * size))];
});

const averages = (labels, count, values) => {
  const sum = new Float64Array(count), n = new Float64Array(count);
  labels.forEach((v, k) => { sum[v] += values[k]; n[v]++; });
  return sum.map((v, i) => v / (n[i] || 1));
};

export function prepare(picture) {
  const { width: w, height: h } = picture, raw = labOf(picture), lab = calm(raw, w, h), { labels, count } = patches(lab, w, h);
  return { w, h, raw, lab, labels, count };
}

// The patches that belong to the piece, by what the network saw. Specks go, small gaps close.
export function pieceOf({ w, h, labels, count }, look) {
  const much = averages(labels, count, look), mask = Uint8Array.from(labels, (v) => (much[v] > SURE ? 1 : 0)), maybe = new Set();
  // The far end of a piece is often seen less clearly. It counts when it touches the rest.
  for (const p of islands(Uint8Array.from(labels, (v) => (much[v] > MAYBE ? 1 : 0)), w, h)) if (p.mask.some((v, k) => v && mask[k])) p.mask.forEach((v, k) => { if (v) maybe.add(k); });
  for (const k of maybe) mask[k] = 1;
  const parts = islands(mask, w, h), least = parts.length ? Math.max(0.0015 * w * h, 0.02 * parts[0].size) : 0;
  for (const p of parts) if (p.size < least) p.mask.forEach((v, k) => { if (v) mask[k] = 0; });
  for (const gap of islands(mask.map((v) => 1 - v), w, h)) {
    if (gap.size > 0.004 * w * h) continue;
    gap.mask.forEach((v, k) => { if (v) mask[k] = 1; });
  }
  return mask;
}

// Bare paper, a wall or a table behind a drawing: plain, pale or gray, and all around.
function backdrop({ w, h, lab }, map, shapes, look) {
  const rim = new Float64Array(shapes.length), sides = shapes.map(() => [0, 0, 0, 0]);
  let long = 0;
  const count = (k, s, n) => { long++; if (map[k] !== OUT) { rim[map[k]]++; sides[map[k]][s] += 1 / n; } };
  for (let i = 0; i < w; i++) { count(i, 0, w); count((h - 1) * w + i, 1, w); }
  for (let j = 0; j < h; j++) { count(j * w, 2, h); count(j * w + w - 1, 3, h); }
  return shapes.flatMap((s, i) => {
    const [l, a, b] = s.color, strong = Math.hypot(a, b), around = rim[i] / long, touching = sides[i].filter((v) => v > 0.2).length;
    return s.share > 0.15 && strong < 17 && l > 45 && touching >= 3 && around > 0.45 && (!look || s.look < 0.45) ? [i] : [];
  });
}

// The paint of a shape as it would look in good light. Shade and glare both dull
// a color, so the clearer half of it counts.
export function paintOf({ data }, spots) {
  const strength = (k) => Math.max(data[4 * k], data[4 * k + 1], data[4 * k + 2]) - Math.min(data[4 * k], data[4 * k + 1], data[4 * k + 2]), light = (k) => 2 * data[4 * k] + 5 * data[4 * k + 1] + data[4 * k + 2];
  const part = (list, score, from, to) => list.map((k) => [score(k), k]).sort((a, b) => a[0] - b[0]).slice(Math.floor(from * list.length), Math.max(1, Math.ceil(to * list.length))).map(([, k]) => k);
  const good = part(part(spots, strength, 0.35, 0.97), light, 0.3, 0.9);
  return toHex([0, 1, 2].map((c) => good.reduce((sum, k) => sum + toLinearByte(data[4 * k + c]), 0) / good.length));
}

// Colors that went into a bigger neighbor or were taken for the background, the
// most different first. The page offers each one back.
function gone({ w, h, labels }, { joins, all, total }, behind, picture) {
  const up = new Map(), chain = (id) => { let list = up.get(id); if (!list) { list = [id]; while (all[id].gone) { id = all[id].into; list.push(id); } up.set(list[0], list); } return list; };
  const lost = joins.filter((j) => j.n > 0.0012 * total && j.n > 40 && unlike(j.color, j.next) > 7.5).sort((a, b) => b.cost - a.cost).slice(0, 6).map((j) => ({ inside: (v) => all[v].in && chain(v).includes(j.from) }));
  return [...behind.map((id) => ({ inside: (v) => all[v].in && chain(v).includes(id), back: true })), ...lost].map(({ inside, back = false }) => {
    const spots = [], mask = new Uint8Array(w * h).fill(NONE), is = new Map();
    labels.forEach((v, k) => { if (!is.has(v)) is.set(v, inside(v)); if (is.get(v)) { mask[k] = 0; spots.push(k); } });
    return { hex: paintOf(picture, spots), back, ...pack({ width: w, height: h, labels: mask }) };
  }).map(({ hex, back, runs }) => ({ hex, back, runs }));
}

// The shape at a spot someone tapped: the same color as far as it reaches.
export function shapeAt({ w, h, lab }, { x, y }) {
  const ci = Math.min(w - 1, Math.floor(x * w)), cj = Math.min(h - 1, Math.floor(y * h)), seed = [0, 0, 0], start = cj * w + ci;
  let n = 0;
  for (let j = Math.max(0, cj - 1); j <= Math.min(h - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(w - 1, ci + 1); i++) { lab.forEach((c, at) => { seed[at] += c[j * w + i]; }); n++; }
  const want = seed.map((v) => v / n), far = Float32Array.from({ length: w * h }, (_, k) => unlike(want, [lab[0][k], lab[1][k], lab[2][k]]));
  const reach = (limit) => {
    const mask = new Uint8Array(w * h), stack = [start];
    let size = 0;
    mask[start] = 1;
    while (stack.length) { const k = stack.pop(), i = k % w; size++; for (const [ok, q] of [[i > 0, k - 1], [i < w - 1, k + 1], [k >= w, k - w], [k + w < w * h, k + w]]) if (ok && !mask[q] && far[q] < limit) { mask[q] = 1; stack.push(q); } }
    return { mask, size };
  };
  // Reach further while the shape only fills out, and stop before it spills into its neighbor.
  let best = reach(5);
  for (const limit of [7, 9.5, 12.5]) { const next = reach(limit); if (next.size > 1.6 * best.size && next.size > 0.02 * w * h) break; best = next; }
  if (best.size < 30) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (Math.hypot(i - ci, j - cj) < 0.016 * w) best.mask[j * w + i] = 1;
  return pack({ width: w, height: h, labels: best.mask.map((v) => (v ? 0 : NONE)) }).runs;
}

// how: 'piece' keeps what the network saw, 'whole' keeps the whole picture. `ring` is a
// mask of what someone drew a line around. More shapes means smaller differences count.
export function find(picture, { seen = null, how = 'whole', ring = null, most = MOST, stop = 15 * Math.min(2, Math.max(0.5, (MOST / most) ** 1.3)), ready = prepare(picture) } = {}) {
  const { w, h, lab, labels, count } = ready, look = seen && lookup(picture, seen);
  let mask = how === 'piece' && look ? pieceOf(ready, look) : null;
  if (ring) {
    // The line is drawn loosely. Inside it the network finds the edge, unless it sees next to nothing there.
    const both = mask?.map((v, k) => v & ring[k]), much = (m) => m.reduce((a, b) => a + b, 0);
    mask = both && much(both) > 0.3 * much(ring) ? both : ring;
  }
  let keep = null;
  if (mask) { const much = averages(labels, count, mask); keep = Array.from(much, (v) => v > 0.5); if (!keep.some(Boolean)) keep = null; }
  const cut = shapesFrom(lab, w, h, labels, count, { keep, most, stop }), { top, left, total } = cut;
  left.sort((a, b) => b.n - a.n);
  const place = new Map(left.map((s, i) => [s.id, i])), map = Uint8Array.from(labels, (v) => (!keep || keep[v] ? place.get(top(v)) : OUT));
  if (look) { const much = averages(map.map((v) => (v === OUT ? left.length : v)), left.length + 1, look); left.forEach((s, i) => { s.look = much[i]; }); }
  const behind = keep ? [] : backdrop(ready, map, left, look);
  if (behind.length && behind.length < left.length) for (let k = 0; k < map.length; k++) if (behind.includes(map[k])) map[k] = OUT;
  const used = left.map((_, i) => i).filter((i) => behind.length === left.length || !behind.includes(i)), at = new Map(used.map((v, i) => [v, i]));
  for (let k = 0; k < map.length; k++) if (map[k] !== OUT) map[k] = at.get(map[k]);
  const spots = used.map(() => []);
  map.forEach((v, k) => { if (v !== OUT) spots[v].push(k); });
  return { width: w, height: h, labels: map, shapes: used.map((i, n) => ({ hex: paintOf(picture, spots[n]), n: left[i].n, share: left[i].n / total, color: left[i].color })), lost: gone(ready, cut, left.filter((_, i) => !used.includes(i)).map((r) => r.id), picture), how: keep ? 'piece' : 'whole' };
}
