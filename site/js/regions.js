// Cuts a picture into its shapes. First thousands of tiny patches, then the two
// neighbors that differ least join, again and again. How much a difference counts
// depends on its size: a small patch has to stand out to stay, a big one doesn't.

import { toLab } from './color.js';
import { blur } from './grid.js';

const LIGHT = 0.62;             // how much light and dark count next to hue
const TINY = 9;                 // pixels, patches under this are noise

// Colors as the eye tells them apart. A strong color can vary more before it
// looks like another one (that is what the CIE94 formula says).
export function unlike(a, b, light = LIGHT) {
  const ca = Math.hypot(a[1], a[2]), cb = Math.hypot(b[1], b[2]), dl = light * (a[0] - b[0]), dc = ca - cb, dh2 = Math.max(0, (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 - dc * dc), mid = Math.sqrt(ca * cb);
  return Math.sqrt(dl * dl + (dc / (1 + 0.02 * mid)) ** 2 + dh2 / (1 + 0.006 * mid) ** 2);
}

// On a piece with depth, the side away from the lamp is the same paint in less light. Less
// light makes every color weaker by the same share, so `paint` compares two colors as if both
// had the same light. Where the paint is the same and strong, light and dark count only half.
// Brown could be beige in less light, and gray could be white, but it may just as well be
// another paint. Only on a `rough` gray surface, which has light and dark spots of its own,
// it is more likely the same one.
export function inLight(a, b, light = LIGHT, rough = 0) {
  const same = (a[0] + b[0]) / 2 + 16, [p, q] = [a, b].map((c) => [0, (c[1] * same) / (c[0] + 16), (c[2] * same) / (c[0] + 16)]), paint = unlike(p, q);
  const full = Math.max(Math.hypot(a[1], a[2]), Math.hypot(b[1], b[2])), much = (v) => Math.min(1, Math.max(0, v));
  const strong = Math.max(rough * much((16 - full) / 6), much((Math.hypot(...(a[0] > b[0] ? a : b).slice(1)) - 30) / 20)), shade = Math.exp(-((paint / 4) ** 2));
  return { d: Math.hypot(paint, light * (1 - 0.5 * strong * shade) * (a[0] - b[0])), shade };
}

export function labOf({ width: w, height: h, data }) {
  const out = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let k = 0; k < w * h; k++) { const c = toLab(data[4 * k], data[4 * k + 1], data[4 * k + 2]); out[0][k] = c[0]; out[1][k] = c[1]; out[2][k] = c[2]; }
  return out;
}

// Takes out brush marks, weave and grain but leaves the edges of shapes where
// they are (a rolling guidance filter, Zhang and others, 2014).
export function calm([L, A, B], w, h, { near = 2.4, alike = 9, turns = 3 } = {}) {
  const r = Math.ceil(2 * near), n = w * h, spots = [];
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) spots.push([x, y]);
  const count = spots.length, dx = Int32Array.from(spots, (p) => p[0]), dy = Int32Array.from(spots, (p) => p[1]), step = Int32Array.from(spots, ([x, y]) => y * w + x), far = Float64Array.from(spots, ([x, y]) => Math.exp(-(x * x + y * y) / (2 * near * near)));
  const most = Math.ceil(4 * (3 * alike) ** 2), curve = Float64Array.from({ length: most + 1 }, (_, i) => Math.exp(-(i / 4) / (2 * alike * alike)));
  // The first guide is a plain blur. Each turn after that brings back the big edges.
  let G = blur(L, w, h, near), U = blur(A, w, h, near), V = blur(B, w, h, near);
  for (let turn = 0; turn < turns; turn++) {
    const l2 = new Float32Array(n), a2 = new Float32Array(n), b2 = new Float32Array(n);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = j * w + i, g0 = G[k], u0 = U[k], v0 = V[k], inner = i >= r && j >= r && i < w - r && j < h - r;
        let sum = 0, l = 0, a = 0, b = 0;
        for (let s = 0; s < count; s++) {
          if (!inner) { const x = i + dx[s], y = j + dy[s]; if (x < 0 || y < 0 || x >= w || y >= h) continue; }
          const q = k + step[s], p = LIGHT * (G[q] - g0), u = U[q] - u0, v = V[q] - v0, at = 4 * (p * p + u * u + v * v);
          if (at >= most) continue;
          const much = far[s] * curve[at | 0];
          sum += much; l += much * L[q]; a += much * A[q]; b += much * B[q];
        }
        l2[k] = l / sum; a2[k] = a / sum; b2[k] = b / sum;
      }
    }
    G = l2; U = a2; V = b2;
  }
  return [G, U, V];
}

// A small or blurry photo has soft edges: between white paper and purple paint lies a
// thin rim of light purple, and that isn't a shape. A spot that is a mix of what lies on
// both sides of it goes to the side it looks more like. Faint edges were calmed already.
export function sharp([L, A, B], w, h, { reach = 2, least = 24, turns = 1 } = {}) {
  const ways = [[reach, 0], [0, reach], [reach - 1, reach - 1], [reach - 1, 1 - reach]];
  let from = [L, A, B];
  for (let turn = 0; turn < turns; turn++) {
    const [l, a, b] = from, to = from.map((c) => c.slice());
    let moved = 0;
    for (let j = reach; j < h - reach; j++) {
      for (let i = reach; i < w - reach; i++) {
        const k = j * w + i;
        let most = least * least, step = 0;
        for (const [x, y] of ways) { const s = y * w + x, d = (LIGHT * (l[k + s] - l[k - s])) ** 2 + (a[k + s] - a[k - s]) ** 2 + (b[k + s] - b[k - s]) ** 2; if (d > most) { most = d; step = s; } }
        if (!step) continue;
        const p = k - step, q = k + step, u = [LIGHT * (l[q] - l[p]), a[q] - a[p], b[q] - b[p]], v = [LIGHT * (l[k] - l[p]), a[k] - a[p], b[k] - b[p]];
        const along = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / most, off = Math.hypot(v[0] - along * u[0], v[1] - along * u[1], v[2] - along * u[2]);
        if (along < 0.06 || along > 0.94 || off > 0.15 * Math.sqrt(most)) continue;
        from.forEach((c, n) => { to[n][k] = c[along < 0.5 ? p : q]; });
        moved++;
      }
    }
    from = to;
    if (!moved) break;
  }
  return from;
}

// Joins pixels into patches that are all one color, closest pairs first.
export function patches(lab, w, h) {
  const n = w * h, [L, A, B] = lab, boss = Int32Array.from({ length: n }, (_, k) => k), size = new Int32Array(n).fill(1), sum = [Float64Array.from(L), Float64Array.from(A), Float64Array.from(B)];
  const top = (k) => { while (boss[k] !== k) { boss[k] = boss[boss[k]]; k = boss[k]; } return k; };
  const apart = (p, q, sp = 1, sq = 1, from = lab) => { const l = LIGHT * (from[0][p] / sp - from[0][q] / sq), a = from[1][p] / sp - from[1][q] / sq, b = from[2][p] / sp - from[2][q] / sq; return Math.sqrt(l * l + a * a + b * b); };
  const buckets = Array.from({ length: 160 }, () => []);
  for (let k = 0; k < n; k++) {
    if (k % w < w - 1) buckets[Math.min(159, Math.floor(4 * apart(k, k + 1)))].push(2 * k);
    if (k + w < n) buckets[Math.min(159, Math.floor(4 * apart(k, k + w)))].push(2 * k + 1);
  }
  const join = (p, q) => { if (size[p] < size[q]) [p, q] = [q, p]; boss[q] = p; size[p] += size[q]; for (const s of sum) s[p] += s[q]; };
  for (const bucket of buckets) {
    for (const e of bucket) {
      const k = e >> 1, p = top(k), q = top(e & 1 ? k + w : k + 1);
      if (p !== q && apart(p, q, size[p], size[q], sum) < 2.6 + 22 / Math.sqrt(Math.min(size[p], size[q]))) join(p, q);
    }
  }
  // What is still tiny goes to the neighbor it looks most like.
  for (let turn = 0; turn < 3; turn++) {
    for (let k = 0; k < n; k++) {
      const p = top(k);
      if (size[p] >= TINY) continue;
      let best = -1, least = Infinity;
      for (const q of [k % w ? k - 1 : -1, k % w < w - 1 ? k + 1 : -1, k - w, k + w < n ? k + w : -1]) {
        if (q < 0) continue;
        const o = top(q), d = o === p ? Infinity : apart(p, o, size[p], size[o], sum);
        if (d < least) { least = d; best = o; }
      }
      if (best >= 0) join(p, best);
    }
  }
  const name = new Map(), labels = new Int32Array(n);
  for (let k = 0; k < n; k++) { const t = top(k); if (!name.has(t)) name.set(t, name.size); labels[k] = name.get(t); }
  return { labels, count: name.size };
}

// A heap that hands out the cheapest pair first.
class Queue {
  constructor() { this.list = []; }
  push(one) { const { list } = this; let i = list.push(one) - 1; while (i) { const up = (i - 1) >> 1; if (list[up].cost <= one.cost) break; list[i] = list[up]; i = up; } list[i] = one; }
  pop() {
    const { list } = this, first = list[0], last = list.pop();
    if (!list.length) return first;
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= list.length) break; if (c + 1 < list.length && list[c + 1].cost < list[c].cost) c++; if (list[c].cost >= last.cost) break; list[i] = list[c]; i = c; }
    list[i] = last;
    return first;
  }
  get first() { return this.list[0]; }
}

// labels: the patch at every pixel. `keep` says which patches are part of the art.
// Returns the shapes left, and every join on the way in order.
export function shapesFrom(lab, w, h, labels, count, { keep = null, stop = 15, most = 12, least = 0.0012, light = LIGHT, solid = false } = {}) {
  const apart = solid ? (a, b, rough) => inLight(a, b, light, rough) : (a, b) => ({ d: unlike(a, b, light), shade: 1 }), [L, A, B] = lab, all = Array.from({ length: count }, (_, id) => ({ id, n: 0, sum: [0, 0, 0], lights: 0, near: new Map(), age: 0, gone: false, in: !keep || keep[id] }));
  for (let k = 0; k < w * h; k++) { const r = all[labels[k]]; r.n++; r.sum[0] += L[k]; r.sum[1] += A[k]; r.sum[2] += B[k]; r.lights += L[k] * L[k]; }
  const edge = (p, q, pp, qq) => {
    const a = labels[p], b = labels[q];
    if (a === b || !all[a].in || !all[b].in) return;
    // Look one pixel further in on both sides, past the blurry edge itself.
    const s = labels[pp] === a ? pp : p, t = labels[qq] === b ? qq : q, { d } = apart([L[s], A[s], B[s]], [L[t], A[t], B[t]]);
    for (const [one, other] of [[a, b], [b, a]]) { const e = all[one].near.get(other) || { long: 0, sharp: 0 }; e.long++; e.sharp += d; all[one].near.set(other, e); }
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    if (i < w - 1) edge(k, k + 1, i ? k - 1 : k, i < w - 2 ? k + 2 : k + 1);
    if (j < h - 1) edge(k, k + w, j ? k - w : k, j < h - 2 ? k + 2 * w : k + w);
  }
  let total = 0, alive = 0;
  for (const r of all) if (r.in && r.n) { total += r.n; alive++; }
  const mean = (r) => r.sum.map((v) => v / r.n), spread = (r) => Math.sqrt(Math.max(0, r.lights / r.n - (r.sum[0] / r.n) ** 2));
  // In a pale or dark picture small differences are all there is, so they count for more.
  const whole = [0, 1, 2].map((c) => all.reduce((sum, r) => sum + (r.in ? r.sum[c] : 0), 0) / total), varied = Math.sqrt(all.reduce((sum, r) => sum + (r.in && r.n ? r.n * unlike(mean(r), whole, light) ** 2 : 0), 0) / total), calmer = Math.min(1, Math.max(0.4, varied / 15));
  const weigh = (share) => Math.min(1.7, (share / 0.012) ** 0.42);
  // On a piece with depth, the side away from the lamp is a thin strip of the same paint
  // in less light: every color weaker by the same share. Paint rarely looks like that.
  const shaded = (a, b) => {
    const [big, little] = a.n >= b.n ? [a, b] : [b, a], p = mean(big), q = mean(little), less = (q[0] + 16) / (p[0] + 16);
    if (little.n > 0.045 * total || less > 0.97 || less < 0.42 || Math.hypot(q[1] - less * p[1], q[2] - less * p[2]) > 7) return false;
    let around = 0;
    for (const e of little.near.values()) around += e.long;
    return around ** 2 > 26 * little.n && little.near.get(big.id).long > 0.4 * around;
  };
  const cost = (a, b) => {
    const e = a.near.get(b.id), { d, shade } = apart(mean(a), mean(b), Math.min(1, Math.max(0, (Math.min(spread(a), spread(b)) - 5) / 3))), sharp = e.sharp / e.long, small = Math.min(a.n, b.n) / total;
    // Shade on a round shape changes slowly, and so does the shine on it. The edge of a shape is
    // sudden. A big area in a paler or stronger paint is a shape even where the two run together.
    const sudden = Math.max((1 - shade) * Math.min(1, small / 0.05), Math.min(1, (sharp + 1.5) / (d + 1.5)));
    return small < least ? 0.02 * d * (small / least) : d * (0.35 + 0.65 * sudden) * weigh(small) * (solid && shaded(a, b) ? 0.4 : 1);
  };
  const queue = new Queue(), offer = (a, b) => queue.push({ cost: cost(a, b), a, b, age: a.age + b.age });
  for (const r of all) if (r.in) for (const id of r.near.keys()) if (id > r.id) offer(r, all[id]);
  const joins = [];
  while (queue.first) {
    const one = queue.pop(), { a, b } = one;
    if (a.gone || b.gone || one.age !== a.age + b.age) continue;
    if (one.cost >= stop * calmer && (alive <= most || (alive <= 1.4 * most && one.cost >= 1.8 * stop))) break;
    const [big, little] = a.n >= b.n ? [a, b] : [b, a];
    joins.push({ cost: one.cost, into: big.id, from: little.id, n: little.n, color: mean(little), next: mean(big) });
    big.n += little.n;
    big.lights += little.lights;
    big.sum = big.sum.map((v, c) => v + little.sum[c]);
    little.gone = true;
    little.into = big.id;
    big.age++;
    big.near.delete(little.id);
    for (const [id, e] of little.near) {
      if (id === big.id) continue;
      const o = all[id], mine = big.near.get(id) || { long: 0, sharp: 0 };
      mine.long += e.long; mine.sharp += e.sharp;
      big.near.set(id, mine);
      o.near.delete(little.id);
      o.near.set(big.id, { ...mine });
    }
    for (const id of big.near.keys()) offer(big, all[id]);
    alive--;
  }
  const top = (id) => { while (all[id].gone) id = all[id].into; return id; };
  return { top, joins, all, total, left: all.filter((r) => r.in && r.n && !r.gone).map((r) => ({ id: r.id, n: r.n, share: r.n / total, color: mean(r) })) };
}
