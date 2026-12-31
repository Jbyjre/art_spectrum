// Finds 5 to 8 blobs in any picture. It groups the colors, tries many ways of
// using the groups, shapes a rough version of each and keeps the closest one.

import { layOut } from './areas.js';
import { toLab } from './color.js';
import { colorMap, NONE, ROUGH, roughness } from './colormap.js';
import { blur, distanceTo, islands, opened } from './grid.js';

const FEWEST = 5, MOST = 8;
const WIDE = 170;               // mm, a full-size sculpture
const away = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2; return Math.sqrt(sum); };

// A smaller copy. The blobs are far bigger than its pixels.
function smaller({ width, height, data }, wide = 160) {
  const by = Math.max(1, Math.max(width / wide, height / (1.6 * wide))), w = Math.round(width / by), h = Math.max(6, Math.round(height / by)), out = new Uint8ClampedArray(4 * w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let y = Math.floor((j * height) / h); y < Math.max(Math.floor((j * height) / h) + 1, Math.floor(((j + 1) * height) / h)); y++) {
        for (let x = Math.floor((i * width) / w); x < Math.max(Math.floor((i * width) / w) + 1, Math.floor(((i + 1) * width) / w)); x++) { const k = 4 * (y * width + x); sum[0] += data[k]; sum[1] += data[k + 1]; sum[2] += data[k + 2]; n++; }
      }
      out.set([...sum.map((v) => v / n), 255], 4 * (j * w + i));
    }
  }
  return { width: w, height: h, data: out };
}

// Groups of like places: many at first, then the two closest join, again and again.
function groupings(looks, w, h) {
  const at = (k) => looks.map((v) => v[k]), some = [];
  for (let k = 0; k < w * h; k += 3) some.push(at(k));
  let centers = [some[some.length >> 1]];
  while (centers.length < 14) centers.push(some.reduce((best, p) => { const d = Math.min(...centers.map((c) => away(p, c))); return d > best.d ? { d, p } : best; }, { d: -1 }).p);
  const nearest = (p) => { let best = 0, d = Infinity; centers.forEach((c, i) => { const e = away(p, c); if (e < d) { d = e; best = i; } }); return best; };
  let sums;
  for (let turn = 0; turn < 8; turn++) {
    sums = centers.map((c) => ({ all: c.map(() => 0), n: 0 }));
    for (const p of some) { const s = sums[nearest(p)]; p.forEach((v, c) => { s.all[c] += v; }); s.n++; }
    centers = centers.map((c, i) => (sums[i].n ? sums[i].all.map((v) => v / sums[i].n) : c));
  }
  const first = Uint8Array.from({ length: w * h }, (_, k) => nearest(at(k)));
  let groups = centers.map((c, i) => ({ c, n: sums[i].n, of: [i] })).filter((g) => g.n);
  const all = [];
  while (groups.length > 2) {
    if (groups.length <= 7) all.push({ groups, labels: first.map((v) => groups.findIndex((g) => g.of.includes(v))) });
    let best = null;
    groups.forEach((a, i) => groups.slice(0, i).forEach((b) => { const cost = ((a.n * b.n) / (a.n + b.n)) * away(a.c, b.c) ** 2; if (!best || cost < best.cost) best = { cost, a, b }; }));
    const { a, b } = best, n = a.n + b.n;
    groups = [...groups.filter((g) => g !== a && g !== b), { c: a.c.map((v, c) => (v * a.n + b.c[c] * b.n) / n), n, of: [...a.of, ...b.of] }];
  }
  return all;
}

// The roomiest spot in each of a group's biggest islands.
function middles(mask, w, h, count = 3) {
  const found = islands(mask, w, h);
  return found.slice(0, count).filter((f) => f.size > 0.2 * found[0].size && f.size > 0.004 * w * h).map((f) => {
    const deep = distanceTo(f.mask.map((v, k) => (v && k % w && k % w < w - 1 && k >= w && k < w * (h - 1) ? 0 : 1)), w, h);
    let best = f.mask.indexOf(1);
    f.mask.forEach((v, k) => { if (v && deep[k] > deep[best]) best = k; });
    return { x: (best % w) / (w - 1), y: Math.floor(best / w) / (h - 1) };
  });
}

// How far the rough blobs are from the picture, from 0 up. Lower is better.
function rate(picture, looks, { width: w0, height: h0 }, colors, outs, smooth, sharp = false) {
  const { width: w, height: h } = picture, taps = [...colors.flatMap((places, color) => places.map((p) => ({ ...p, color }))), ...outs.map((p) => ({ ...p, color: null }))];
  const map = colorMap(picture, taps, smooth), wide = Math.min(WIDE, (1.03 * WIDE * w) / h), tall = (wide * h) / w;
  const frame = layOut(map, colors.map(() => null), { width: wide, tall, round: 0.021, spacing: WIDE / (sharp ? 230 : 95), most: MOST });
  if (!frame) return { cost: 9, blobs: 0 };
  const { nx, ny, spacing: s, x0, y0, areas } = frame, seen = areas.map(() => ({ all: looks.map(() => 0), n: 0 })), cells = [];
  for (let k = 0; k < nx * ny; k++) {
    const u = (x0 + (k % nx) * s) / wide, v = 1 - (y0 + Math.floor(k / nx) * s) / tall;
    if (u < 0 || v < 0 || u > 1 || v > 1) continue;
    const area = areas.findIndex((a) => a.mask[k]), at = Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w)), from = Math.min(h0 - 1, Math.floor(v * h0)) * w0 + Math.min(w0 - 1, Math.floor(u * w0)), color = looks.map((v) => v[from]);
    cells.push({ area, color, out: map.labels[at] === NONE });
    if (area >= 0) { color.forEach((c, i) => { seen[area].all[i] += c; }); seen[area].n++; }
  }
  // Shapes that float apart from the rest get left out, so a try that loses one costs more.
  const covered = (k) => { const i = Math.round((((k % w0) / w0) * wide - x0) / s), j = Math.round(((1 - Math.floor(k / w0) / h0) * tall - y0) / s); return areas.some((a) => a.mask[j * nx + i]); };
  const labels = Uint8Array.from({ length: w0 * h0 }, (_, k) => map.labels[Math.floor((Math.floor(k / w0) * h) / h0) * w + Math.floor(((k % w0) * w) / w0)]);
  let lost = 0;
  const gone = new Set();
  colors.forEach((_, c) => islands(opened(labels.map((v) => (v === c ? 1 : 0)), w0, h0, 0.02 * w0), w0, h0).forEach(({ size, mask }) => {
    if (size < 0.007 * w0 * h0) return;
    let kept = 0;
    mask.forEach((v, k) => { if (v && covered(k)) kept++; });
    if (kept < 0.3 * size) { lost += 0.1 + (2 * size) / (w0 * h0); gone.add(c); }
  }));
  const mean = seen.map(({ all, n }) => all.map((v) => v / (n || 1)));
  // Whatever is left out should look like the places marked as not the art.
  const behind = outs.map(({ x, y }) => { const k = Math.round(y * (h0 - 1)) * w0 + Math.round(x * (w0 - 1)); return looks.map((v) => v[k]); });
  let wrong = 0;
  for (const { area, color, out } of cells) wrong += area < 0 ? (out ? Math.min(0.5, Math.max(0, Math.min(...behind.map((b) => away(color, b))) - 5) / 22) : 0.5) : Math.min(1, away(color, mean[area]) / 40) + (out ? 0.12 : 0);
  return { cost: wrong / cells.length + lost + 0.07 * Math.max(0, FEWEST - areas.length) + 0.006 * areas.length, blobs: areas.length, areas, frame, gone };
}

export function find(picture) {
  const small = smaller(picture), { width: w, height: h, data } = small, raw = [0, 1, 2].map(() => new Float32Array(w * h));
  for (let k = 0; k < w * h; k++) toLab(data[4 * k], data[4 * k + 1], data[4 * k + 2]).forEach((v, c) => { raw[c][k] = c ? v : 0.6 * v; });
  const lab = raw.map((c) => blur(c, w, h, 1.6)), spread = Math.hypot(...lab.map((c) => { const mean = c.reduce((a, b) => a + b, 0) / c.length; return Math.sqrt(c.reduce((sum, v) => sum + (v - mean) ** 2, 0) / c.length); }));
  const sides = [(i) => i, (i) => (h - 1) * w + i, (j) => j * w, (j) => j * w + w - 1], long = [w, w, h, h];

  const looks = [...lab, roughness(raw[0].map((v) => v / 0.6), w, h).map((v) => ROUGH * v)], tries = [];
  const attempt = (colors, outs, smooth, extra = 0) => {
    if (!colors.length) return;
    const { cost, blobs } = rate(small, looks, small, colors, outs, smooth / 2);
    tries.push({ cost: cost + extra, blobs, colors, outs, smooth, extra });
  };
  // Once with roughness counting a lot, and once by color alone.
  for (const { groups, labels } of [...groupings([...lab, looks[3].map((v) => 2.5 * v)], w, h), ...groupings(lab, w, h)]) {
    const parts = groups.map((_, g) => {
      const mask = labels.map((v) => (v === g ? 1 : 0)), along = sides.map((at, i) => { let n = 0; for (let q = 0; q < long[i]; q++) n += mask[at(q)]; return n / long[i]; });
      return { places: middles(mask, w, h), rim: (along[0] * w + along[1] * w + along[2] * h + along[3] * h) / (2 * w + 2 * h), least: Math.min(...along) };
    });
    const everything = parts.filter((p) => p.places.length);
    attempt(everything.map((p) => p.places), [], 2, everything.some((p) => p.least > 0.25) ? 0.04 : 0);
    // Something on all four sides is probably the table, the wall or bare paper.
    const behind = everything.filter((p) => p.least > 0.25 || p.rim > 0.75);
    if (spread < 5 || !behind.length || behind.length === everything.length) continue;
    const without = (list) => attempt(everything.filter((p) => !list.includes(p)).map((p) => p.places), list.flatMap((p) => p.places), 2);
    without(behind);
    if (behind.length > 1) without([behind.reduce((a, b) => (b.rim > a.rim ? b : a))]);
  }
  if (!tries.length) attempt([[{ x: 0.5, y: 0.5 }]], [], 2);
  const cheapest = () => tries.sort((a, b) => a.cost - b.cost)[0], first = cheapest();
  attempt(first.colors, first.outs, 5, first.extra);

  // The best few again at full size, without the colors that ended up with no blob.
  const look = (one) => { const got = rate(picture, looks, small, one.colors, one.outs, one.smooth, true); return { ...one, ...got, cost: got.cost + one.extra }; };
  cheapest();
  let best = tries.filter((t, i) => !i || t.cost > tries[i - 1].cost + 5e-4).slice(0, 4).map((one) => {
    const full = look(one), used = one.colors.filter((_, c) => full.gone?.has(c) || full.areas?.some((a) => a.color === c));
    return used.length && used.length < one.colors.length ? look({ ...one, colors: used }) : full;
  }).reduce((a, b) => (b.cost < a.cost ? b : a));

  // While there are too few blobs, split a big one in two along its longer side.
  const size = (a) => a.mask.reduce((x, y) => x + y, 0);
  for (let turn = 0; turn < 6 && best.blobs && best.blobs < FEWEST; turn++) {
    const { frame, areas, colors, blobs } = best;
    for (const big of [...areas].sort((a, b) => size(b) - size(a)).slice(0, 3)) {
      const inside = ({ x, y }) => { const i = Math.round((x * frame.width - frame.x0) / frame.spacing), j = Math.round(((1 - y) * frame.tall - frame.y0) / frame.spacing); return !!big.mask[j * frame.nx + i]; };
      const next = look({ ...best, colors: [...colors.map((places, c) => (c === big.color ? places.filter((p) => !inside(p)) : places)).filter((p) => p.length), ...halves(frame, big).map((p) => [p])] });
      if (next.blobs > blobs) { best = next; break; }
    }
    if (best.blobs === blobs) break;
  }

  const fine = Math.hypot(...raw.map((c, i) => Math.sqrt(c.reduce((sum, v, k) => sum + (v - lab[i][k]) ** 2, 0) / c.length)));
  const note = spread < 5 && fine > 2.2 ? 'The lines in this photo are too thin to print, so the page made pebbles from the space around them. Color the shapes in and take another photo, or tap the places you want as blobs.'
    : spread < 5 ? 'This photo is nearly all one color, so the page split it into pebbles. For blobs that follow your art, use a photo with a few clear shapes in it.' : '';
  return { colors: best.colors, outs: best.outs, smooth: best.smooth, blobs: best.blobs, note };
}

function halves({ nx, spacing: s, x0, y0, width, tall }, { mask }) {
  let n = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
  const each = (use) => mask.forEach((v, k) => { if (v) use(x0 + (k % nx) * s, y0 + Math.floor(k / nx) * s); });
  each((x, y) => { n++; mx += x; my += y; });
  mx /= n; my /= n;
  each((x, y) => { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); });
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy), dx = Math.cos(angle), dy = Math.sin(angle), ends = [[0, 0, 0], [0, 0, 0]];
  each((x, y) => { const e = ends[(x - mx) * dx + (y - my) * dy > 0 ? 1 : 0]; e[0] += x; e[1] += y; e[2]++; });
  return ends.map(([x, y, count]) => ({ x: x / count / width, y: 1 - y / count / tall }));
}
