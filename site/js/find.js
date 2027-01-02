// Finds the shapes in a picture of art: which part is the art at all, and which
// color areas in it are worth a blob of their own.

import { toHex, toLinearByte } from './color.js';
import { distanceTo, islands, opened } from './grid.js';
import { NONE, pack } from './shapemap.js';
import { calm, inLight, labOf, patches, shapesFrom, sharp, unlike } from './regions.js';

const OUT = NONE;
export const MOST = 12;         // shapes, unless someone asks for more or fewer
const FAR = 0.12;                // things apart from the piece and this much smaller are something else
const SURE = 0.42, MAYBE = 0.1;   // how much the network has to see art in a patch, by itself or next to a sure one
const FAINT = 0.12;              // what it has to see at least in a part with the color of the table

// `seen` is how much each spot of the picture looks like the thing the photo is of,
// from 0 to 1 on a 320 by 320 grid, or null when that isn't known.
const lookup = ({ width: w, height: h }, seen, size = 320) => Float32Array.from({ length: w * h }, (_, k) => {
  const x = k % w, y = (k - x) / w;
  return seen[Math.min(size - 1, Math.floor(((y + 0.5) / h) * size)) * size + Math.min(size - 1, Math.floor(((x + 0.5) / w) * size))];
});

const CLOSE = [2, 4, 6].flatMap((r) => Array.from({ length: 8 }, (_, i) => [Math.round(r * Math.cos((i * Math.PI) / 4 + r)), Math.round(r * Math.sin((i * Math.PI) / 4 + r))]));
const averages = (labels, count, values) => {
  const sum = new Float64Array(count), n = new Float64Array(count);
  labels.forEach((v, k) => { sum[v] += values[k]; n[v]++; });
  return sum.map((v, i) => v / (n[i] || 1));
};

export function prepare(picture) {
  const { width: w, height: h } = picture, raw = labOf(picture), lab = sharp(calm(raw, w, h), w, h), { labels, count } = patches(lab, w, h);
  return { w, h, raw, lab, labels, count };
}

// The network looks twice, and `both` is what it saw each time. A cup beside the piece
// that it mostly saw once stays out.
const trusted = ({ mask, size }, both) => { let n = 0; if (both) mask.forEach((v, k) => { n += v && both[k] > 0.35; }); return !both || n > 0.25 * size; };

// The part of the picture that is the piece, by what the network saw. Edges come from the
// patches, which follow the colors. Where piece and table look alike, one patch covers
// some of both, and the network's own edge decides. Specks go, small gaps close.
export function pieceOf({ w, h, lab, labels, count }, look, agreed = null) {
  const much = averages(labels, count, look), yes = averages(labels, count, look.map((v) => (v > 0.6 ? 1 : 0))), no = averages(labels, count, look.map((v) => (v < 0.15 ? 1 : 0))), size = new Float64Array(count);
  labels.forEach((v) => { size[v]++; });
  const both = yes.map((v, i) => (v < 0.93 && v * size[i] > 40 && (1 - v) * size[i] > 40 && no[i] > 0.05 ? 1 : 0));
  // What the network saw close by in the same patch.
  const nearby = (k) => { const i = k % w; let sum = 2 * look[k], n = 2; for (const [dx, dy] of CLOSE) { const x = i + dx, q = k + dy * w + dx; if (x >= 0 && x < w && q >= 0 && q < labels.length && labels[q] === labels[k]) { sum += look[q]; n++; } } return sum / n; };
  // Only a real chunk counts there, not the thin blur along an edge.
  const chunks = opened(Uint8Array.from(labels, (v, k) => (both[v] && nearby(k) > 0.5 ? 1 : 0)), w, h, 2), mask = Uint8Array.from(labels, (v, k) => (both[v] ? chunks[k] : much[v] > SURE ? 1 : 0)), maybe = new Set();
  // The far end of a piece is often seen less clearly. It counts when it touches the rest.
  for (const p of islands(Uint8Array.from(labels, (v, k) => (mask[k] || (much[v] > MAYBE && !both[v]) ? 1 : 0)), w, h)) if (p.mask.some((v, k) => v && mask[k])) p.mask.forEach((v, k) => { if (v) maybe.add(k); });
  for (const k of maybe) mask[k] = 1;
  // A snowy peak can have the gray of the table behind it, and then it went out with the
  // table's patch. The network sees it faintly, but just as well up to its edge, and nothing
  // past it. A shadow is darker than the table around it, or it fades out.
  const faint = opened(Uint8Array.from(look, (v, k) => (!mask[k] && v > FAINT ? 1 : 0)), w, h, 2), deep = faint.some(Boolean) ? distanceTo(faint.map((v) => 1 - v), w, h) : null;
  const spot = (i, j) => (i >= 0 && j >= 0 && i < w && j < h ? j * w + i : -1);
  for (const p of deep ? islands(faint, w, h) : []) {
    const color = [0, 0, 0], past = [0, 0, 0];      // of the chunk, and of what lies just past its open edge
    let sees = 0, thick = 0, touching = 0, beside = 0, open = 0, inside = 0, outside = 0;
    p.mask.forEach((v, k) => {
      if (!v) return;
      const x = k % w, y = Math.floor(k / w);
      sees += look[k] / p.size;
      thick = Math.max(thick, deep[k]);
      lab.forEach((of, c) => { color[c] += of[k] / p.size; });
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = spot(x + dx, y + dy), further = spot(x + 6 * dx, y + 6 * dy), out = spot(x + 4 * dx, y + 4 * dy), back = spot(x - 3 * dx, y - 3 * dy);
        if (next < 0 || p.mask[next]) continue;
        if (mask[next]) { touching++; beside += look[further >= 0 && mask[further] ? further : next]; continue; }
        if (out < 0 || back < 0 || mask[out]) continue;
        open++;
        inside += look[back];
        outside += look[out];
        lab.forEach((of, c) => { past[c] += of[out]; });
      }
    });
    if (touching < 0.8 * Math.sqrt(p.size)) continue;
    const share = (sees * touching) / beside, other = open ? Math.hypot(color[1] - past[1] / open, color[2] - past[2] / open) : 0, darker = open ? Math.abs(color[0] - past[0] / open) : 0;
    const sharp = inside > 0.85 * sees * open && outside < 0.35 * inside, snow = sharp && other < 2.5 && darker < 10 && share > 0.25, clear = thick > 0.0125 * w && share > 0.5 && (other < 3.5 || share > 0.7);
    if (!snow && !clear) continue;
    // With the last bit up to where the network stops seeing it.
    p.mask.forEach((v, k) => {
      if (v) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const q = spot((k % w) + dx, Math.floor(k / w) + dy);
        if (q >= 0 && (q === k || (dx * dx + dy * dy < 16 && look[q] > Math.max(FAINT, sees / 2)))) mask[q] = 1;
      }
    });
  }
  const parts = islands(mask, w, h), least = parts.length ? Math.max(0.0015 * w * h, 0.02 * parts[0].size) : 0, main = parts.length ? distanceTo(parts[0].mask, w, h) : null;
  const seen = (p) => { let sum = 0; p.mask.forEach((v, k) => { if (v) sum += look[k]; }); return sum / p.size; };
  for (const p of parts) {
    // A mug next to the piece is smaller, and the network sees it less well.
    const other = p.size < FAR * parts[0].size || (p.size < 3 * FAR * parts[0].size && seen(p) < 0.88 * seen(parts[0]));
    let apart = Infinity;
    if (other) p.mask.forEach((v, k) => { if (v && main[k] < apart) apart = main[k]; });
    if (p.size < least || (other && apart > 0.025 * w) || (p !== parts[0] && !trusted(p, agreed))) p.mask.forEach((v, k) => { if (v) mask[k] = 0; });
  }
  for (const gap of islands(mask.map((v) => 1 - v), w, h)) {
    if (gap.size > 0.05 * w * h) continue;
    if (gap.size > 0.004 * w * h) {
      // A real hole shows the table, and the network sees nothing there. A dull spot in the
      // middle of the piece it sees a little.
      let sum = 0, rim = false;
      gap.mask.forEach((v, k) => { if (v) { sum += look[k]; if (!(k % w) || k % w === w - 1 || k < w || k >= w * (h - 1)) rim = true; } });
      if (rim || sum / gap.size < 0.12) continue;
    }
    gap.mask.forEach((v, k) => { if (v) mask[k] = 1; });
  }
  return mask;
}

// A crop around the piece when it takes up only part of the photo, or null. Looked at
// closely it shows more, and photos taken from near and far end up the same.
export function closer(look, both = null, size = 320) {
  const big = islands(Uint8Array.from(look, (v) => (v > 0.35 ? 1 : 0)), size, size).filter((p, _, all) => p.size > FAR * all[0].size && p.size > 0.002 * size * size);
  const agreed = big.filter((p) => trusted(p, both)), parts = agreed.length ? agreed : big;
  if (!parts.length) return null;
  let [left, top, right, bottom] = [size, size, 0, 0];
  for (const { mask } of parts) mask.forEach((v, k) => { if (v) { const x = k % size, y = Math.floor(k / size); left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); } });
  const pad = 0.07 * Math.max(right - left, bottom - top), crop = { left: Math.max(0, left - pad) / size, top: Math.max(0, top - pad) / size, right: Math.min(size, right + pad) / size, bottom: Math.min(size, bottom + pad) / size };
  return (crop.right - crop.left) * (crop.bottom - crop.top) < 0.66 ? crop : null;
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

// The shadow under a piece and the spots where it meets the table: a small shape at the edge, as
// low as the table, in the color the table has right next to it or that color in less light.
function tableBits({ w, h, lab }, map, shapes, height) {
  const LOOK = 7, ways = [[1, 0], [-1, 0], [0, 1], [0, -1]], of = shapes.map(() => ({ n: 0, up: 0, edge: 0, out: 0, beside: [0, 0, 0], spots: 0 }));
  for (let k = 0; k < w * h; k++) {
    const s = of[map[k]], x = k % w, y = (k - x) / w;
    if (!s) continue;
    s.n++;
    s.up += height[k];
    for (const [dx, dy] of ways) {
      const at = (n) => (x + n * dx < 0 || x + n * dx >= w || y + n * dy < 0 || y + n * dy >= h ? -1 : k + n * (dy * w + dx)), next = at(1), past = at(LOOK);
      if (next < 0 || map[next] === map[k]) continue;
      s.edge++;
      if (map[next] !== OUT) continue;
      s.out++;
      if (past >= 0 && map[past] === OUT) { s.spots++; lab.forEach((c, i) => { s.beside[i] += c[past]; }); }
    }
  }
  return shapes.flatMap(({ share, color }, i) => {
    const s = of[i];
    if (share > 0.04 || !s.spots || s.up > 0.25 * s.n || s.out < 0.35 * s.edge) return [];
    const table = s.beside.map((v) => v / s.spots), { d, shade } = inLight(color, table);
    return color[0] < table[0] + 4 && (d < 7 || shade > 0.3) ? [i] : [];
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
export function find(picture, { seen = null, both = null, height = null, how = 'whole', ring = null, most = MOST, stop = 15 * Math.min(2, Math.max(0.5, (MOST / most) ** 1.3)), ready = prepare(picture) } = {}) {
  const { w, h, lab } = ready, look = seen && lookup(picture, seen);
  let mask = how === 'piece' && look ? pieceOf(ready, look, both && lookup(picture, both)) : null;
  if (ring) {
    // The line is drawn loosely. Inside it the network finds the edge, unless it sees next to nothing there.
    const both = mask?.map((v, k) => v & ring[k]), much = (m) => m.reduce((a, b) => a + b, 0);
    mask = both && much(both) > 0.3 * much(ring) ? both : ring;
  }
  // A line someone drew follows the patches. The network's mask already does, except inside
  // patches that are part piece and part table, so those are cut in two.
  let keep = null, labels = ready.labels, count = ready.count;
  if (mask === ring && ring) { const much = averages(labels, count, ring); mask = Uint8Array.from(labels, (v) => (much[v] > 0.5 ? 1 : 0)); }
  if (mask?.some(Boolean)) { keep = Array.from({ length: count + 1 }, (_, i) => i < count); labels = Int32Array.from(labels, (v, k) => (mask[k] ? v : count)); count++; }
  const cut = shapesFrom(lab, w, h, labels, count, { keep, most, stop, solid: how === 'piece' }), { top, left, total } = cut;
  left.sort((a, b) => b.n - a.n);
  const place = new Map(left.map((s, i) => [s.id, i])), map = Uint8Array.from(labels, (v) => (!keep || keep[v] ? place.get(top(v)) : OUT));
  if (look) { const much = averages(map.map((v) => (v === OUT ? left.length : v)), left.length + 1, look); left.forEach((s, i) => { s.look = much[i]; }); }
  const behind = !keep ? backdrop(ready, map, left, look) : height && mask !== ring ? tableBits(ready, map, left, lookup(picture, height)) : [];
  if (behind.length && behind.length < left.length) for (let k = 0; k < map.length; k++) if (behind.includes(map[k])) map[k] = OUT;
  const used = left.map((_, i) => i).filter((i) => behind.length === left.length || !behind.includes(i)), at = new Map(used.map((v, i) => [v, i]));
  for (let k = 0; k < map.length; k++) if (map[k] !== OUT) map[k] = at.get(map[k]);
  const spots = used.map(() => []);
  map.forEach((v, k) => { if (v !== OUT) spots[v].push(k); });
  return { width: w, height: h, labels: map, shapes: used.map((i, n) => ({ hex: paintOf(picture, spots[n]), n: left[i].n, share: left[i].n / total, color: left[i].color })), lost: gone({ w, h, labels }, cut, left.filter((_, i) => !used.includes(i)).map((r) => r.id), picture), how: keep ? 'piece' : 'whole' };
}
