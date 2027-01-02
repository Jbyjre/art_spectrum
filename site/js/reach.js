// How far the piece reaches. The network that spots the art knows which thing it is, but it
// often misses a part, like the gray mountains behind a red barn. A second network says how
// far away everything is. What stands up from the table in one piece with what the first one
// saw belongs to the art, whatever its color. A cup behind it doesn't.

import { islands, nearestTo, opened, sample } from './grid.js';

const SEEN = 0.5;               // what counts as seen by the first network
const FLAT = 0.05;              // of the whole depth of the photo. A piece lower than this lies flat, like a sheet of paper.
const STANDS = 0.1;             // of the height of the piece. What is lower is the table.
const JUMPS = [0.2, 0.14, 0.1, 0.07];     // of that height too, between two spots next to each other: here one thing ends and another begins

const part = (list, share) => { const sorted = Float32Array.from(list).sort(); return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]; };
const resized = (a, aw, ah, w, h) => Float32Array.from({ length: w * h }, (_, k) => sample(a, aw, ah, (((k % w) + 0.5) * aw) / w - 0.5, ((Math.floor(k / w) + 0.5) * ah) / h - 0.5));
// The same numbers every time, so a photo always gets the same shapes.
const dice = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

const rim = (mask, w, h) => mask.some((v, k) => v && (k % w === 0 || k % w === w - 1 || k < w || k >= w * (h - 1)));

// Six equations with six unknowns, one after the other.
function solved(rows) {
  for (let i = 0; i < rows.length; i++) {
    const best = rows.slice(i).reduce((a, r, n, all) => (Math.abs(r[i]) > Math.abs(all[a][i]) ? n : a), 0) + i;
    [rows[i], rows[best]] = [rows[best], rows[i]];
    if (Math.abs(rows[i][i]) < 1e-9) return null;
    rows.forEach((r, n) => { if (n !== i) { const f = r[i] / rows[i][i]; for (let c = i; c < r.length; c++) r[c] -= f * rows[i][c]; } });
  }
  return rows.map((r, i) => r[rows.length] / r[i]);
}

// The surface the piece is on. How close things are changes evenly along a table, so three
// spots on it give all of it. The right one has most of the spots around the piece on it and
// hardly any right below it, and never the piece itself. What is far below it is the floor.
function tableUnder(deep, seen, w, h) {
  const low = new Int32Array(w).fill(-1), inside = [], spots = [];
  let left = w, right = -1, top = h, bottom = -1;
  seen.forEach((v, k) => { if (!v) return; const x = k % w, y = (k - x) / w; low[x] = y; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); if (k % 7 === 0) inside.push({ k, x: x / w, y: y / w, z: deep[k] }); });
  if (inside.length * 7 < 0.004 * w * h) return null;
  const { far } = nearestTo(seen, w, h), reach = (0.3 * Math.max(right - left, bottom - top) + 6) ** 2;
  for (let k = 0; k < w * h; k += 2) {
    const x = k % w, y = (k - x) / w;
    if (seen[k] || far[k] < 9 || far[k] > reach) continue;
    // Behind the piece there can be a wall, so those spots say less about the table.
    const beside = low[x] >= 0 ? y > low[x] : y > top + 0.3 * (bottom - top);
    spots.push({ k, x: x / w, y: y / w, z: deep[k], far: far[k], beside, weight: beside ? 1 : 0.15 });
  }
  const front = spots.filter((s) => s.beside);
  if (front.length < 0.005 * w * h) return null;
  const range = part(deep, 0.98) - part(deep, 0.02), near = 0.02 * range, at = (t, { x, y }) => t[0] + t[1] * x + t[2] * y + t[3] * x * x + t[4] * x * y + t[5] * y * y;
  // `close` says how much less a spot counts for every step away from the piece.
  const search = (close) => {
    const roll = dice(7), much = (s) => s.weight / (1 + s.far / close), few = spots.filter((_, i) => i % 3 === 0);
    const good = (table, list) => {
      let on = 0, all = 0, under = 0, sunk = 0;
      for (const s of list) { const off = (s.z - at(table, s)) / near, m = much(s); all += m; if (off > -1 && off < 1) on += m * (1 - Math.abs(off)); else if (off < 0) under += m * Math.max(0, Math.min(1, (12 + off) / 6)); }
      for (const s of inside) if (s.z < at(table, s) - near) sunk++;
      return (on - 0.7 * under) / all - (3 * sunk) / inside.length;
    };
    let best = null, most = -Infinity;
    for (let turn = 0; turn < 300; turn++) {
      const [p, q, r] = [0, 0, 0].map(() => front[Math.floor(roll() * front.length)]), ax = q.x - p.x, ay = q.y - p.y, bx = r.x - p.x, by = r.y - p.y, size = ax * by - bx * ay;
      if (Math.abs(size) < 0.003) continue;
      const a = ((q.z - p.z) * by - (r.z - p.z) * ay) / size, b = (ax * (r.z - p.z) - bx * (q.z - p.z)) / size;
      const table = [p.z - a * p.x - b * p.y, a, b, 0, 0, 0], score = good(table, few);
      if (score > most) { most = score; best = table; }
    }
    if (!best) return [];
    // Once more with all the spots that agree, flat and bent: the network bends a table a
    // little, mostly close to the camera.
    return [best, ...[1e6, 0.3].map((stiff) => {
      let table = best;
      for (const loose of [3, 2, 1.4, 1, 1]) {
        const sums = Array.from({ length: 6 }, (_, i) => Float64Array.from({ length: 7 }, (_, j) => (i === j && i > 2 ? stiff : 0)));
        for (const s of spots) {
          if (Math.abs(s.z - at(table, s)) > loose * near) continue;
          const terms = [1, s.x, s.y, s.x * s.x, s.x * s.y, s.y * s.y], m = much(s);
          for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) sums[i][j] += m * terms[i] * terms[j]; sums[i][6] += m * terms[i] * s.z; }
        }
        table = solved(sums) || table;
      }
      return table;
    })].map((table) => ({ range, close, good: good(table, spots), up: () => deep.map((v, k) => v - at(table, { x: (k % w) / w, y: Math.floor(k / w) / w })) }));
  };
  return [0.3 * reach, 0.006 * reach + 20].flatMap(search).sort((a, b) => b.good - a.good);
}

// `seen` is what the first network saw, on a grid of `size` by `size`: `look` on average and
// `both` at least, each time. `deep` is how close everything is. Returns `seen` with the
// whole piece in it, or as it was when the depth has nothing to add.
export function reach(seen, { width: w, height: h, data: deep }, size = 320) {
  const look = resized(seen.look, size, size, w, h), both = resized(seen.both, size, size, w, h), once = Uint8Array.from(look, (v, k) => (2 * v - both[k] > SEEN ? 1 : 0)), sure = Uint8Array.from(look, (v, k) => (v > SEEN && both[k] > SEEN / 2 ? 1 : 0));
  const tables = tableUnder(deep, once, w, h) || tableUnder(deep, sure, w, h) || [], all = once.reduce((a, b) => a + b, 0);
  for (const table of tables) {
    const high = table.up(), tall = part(high.filter((_, k) => once[k]), 0.9);
    if (!(tall > FLAT * table.range)) continue;
    const up = high.map((v) => v / tall), steep = up.map((_, k) => { const x = k % w; return Math.max(Math.abs(up[x < w - 1 ? k + 1 : k] - up[x ? k - 1 : k]), Math.abs(up[k + w < up.length ? k + w : k] - up[k >= w ? k - w : k])); });
    for (const jump of JUMPS) {
      const open = opened(up.map((v, k) => (steep[k] < jump && (v > STANDS || once[k]) ? 1 : 0)), w, h, 2), things = islands(open, w, h).filter((p) => p.size > 0.0015 * w * h);
      for (const p of things) { p.sees = 0; p.mask.forEach((v, k) => { if (v) p.sees += look[k]; }); }
      things.sort((a, b) => b.sees - a.sees);
      const [main] = things;
      if (!main?.sees) break;
      // Through a gap it can run into the wall behind, and then it reaches two or three sides of
      // the photo that it didn't before. Then the smaller jumps count too.
      const sides = [0, 0, 0, 0];
      let more = 0;
      main.mask.forEach((v, k) => { if (!v || once[k]) return; const x = k % w, y = (k - x) / w; more++; sides[0] += x === 0; sides[1] += x === w - 1; sides[2] += y === 0; sides[3] += y === h - 1; });
      if (more > 1.1 * all || sides.filter((n, i) => n > 0.1 * (i < 2 ? h : w)).length > 1) continue;
      const say = Float32Array.from(look, () => 0.5);      // 1 is the piece, 0 is something else, and in between nobody knows
      main.mask.forEach((v, k) => { if (v) say[k] = 1; });
      for (const p of beside(main.mask, once, look, w, h)) p.mask.forEach((v, k) => { if (v) { say[k] = 0; main.mask[k] = 0; } });
      for (const p of things.slice(1)) if (behind(p, main, deep, w)) p.mask.forEach((v, k) => { if (v) say[k] = 0; });
      for (const p of holes(main.mask, up, steep, jump, w, h)) p.mask.forEach((v, k) => { if (v) say[k] = 0; });
      // The rim of a cup goes with the cup.
      const { from, far } = nearestTo(say.map((v) => (v === 0.5 ? 0 : 1)), w, h), sure = say.map((v, k) => (v === 0.5 && far[k] <= 16 && say[from[k]] === 0 ? 0 : v));
      return { ...seen, ...told(seen, sure, w, h, size), jump, tall: tall / table.range, height: resized(up, w, h, size, size) };
    }
  }
  return seen;
}

// Where one thing ends and another begins: pairs of spots on both sides of the gap between them.
function meeting(mask, other, w) {
  const pairs = [];
  mask.forEach((v, k) => {
    if (v) for (const step of [1, -1, w, -w]) for (let n = 1; n < 8; n++) {
      const q = k + n * step;
      if (q < 0 || q >= mask.length || (Math.abs(step) === 1 && Math.floor(q / w) !== Math.floor(k / w)) || mask[q]) break;
      if (other[q]) { pairs.push([k, q]); break; }
    }
  });
  return pairs;
}

// Another piece right beside this one only touches it. A part that nobody saw yet, like the
// mountains, hangs on along its whole edge.
function beside(mask, once, look, w, h) {
  const more = opened(mask.map((v, k) => (v && !once[k] ? 1 : 0)), w, h, 1), seen = mask.map((v, k) => (v && once[k] ? 1 : 0));
  return islands(more, w, h).filter((p) => {
    let sees = 0;
    p.mask.forEach((v, k) => { if (v) sees += look[k]; });
    return p.size > 0.01 * w * h && sees < 0.3 * p.size && meeting(p.mask, seen, w).length < 1.5 * Math.sqrt(p.size);
  });
}

// Through a hole, like those of a little window, you see something further away, with a jump
// all around. The bottom of a bowl is lower too, but it runs into the sides.
function holes(mask, up, steep, jump, w, h) {
  return islands(mask.map((v) => (v ? 0 : 1)), w, h).filter((p) => {
    if (p.size < 0.0008 * w * h || rim(p.mask, w, h)) return false;
    const middle = part(up.filter((_, k) => p.mask[k]), 0.5), pairs = meeting(p.mask, mask, w);
    return pairs.filter(([k, q]) => steep[k] >= jump && up[q] > middle + 0.15).length > 0.75 * pairs.length;
  });
}

// A cup behind the piece only peeks out over its edge, and it is further away than all of the
// piece. A part of the piece behind another one shares a long edge with it.
function behind({ mask, size }, main, deep, w) {
  const all = (m) => deep.filter((_, k) => m[k]), close = all(main.mask), back = part(close, 0.05), front = part(close, 0.95), pairs = meeting(mask, main.mask, w);
  return pairs.length > 0 && pairs.filter(([k, q]) => deep[q] > deep[k]).length > 0.8 * pairs.length && pairs.length < 3.5 * Math.sqrt(size) && part(all(mask), 0.5) < back - 0.1 * (front - back);
}

// What the first network saw, with what the depth says.
function told({ look, both }, say, w, h, size) {
  const at = resized(say, w, h, size, size);
  return { look: look.map((v, k) => (at[k] > 0.75 ? Math.max(v, 0.95) : at[k] < 0.25 ? Math.min(v, 0.02) : v)), both: both.map((v, k) => (at[k] > 0.75 ? Math.max(v, 0.95) : at[k] < 0.25 ? Math.min(v, 0.02) : v)) };
}

// What was found in the whole photo helps when the page looks at the piece from closer by.
// `box` is the part of the photo it looks at now. Holes only show from close by, like those
// of a little window, so in a hole the closer look is right.
export function carried(near, far, { left, top, right, bottom }, size = 320) {
  const around = new Uint8Array(size * size);
  for (const { mask } of islands(Uint8Array.from(near.look, (v) => (v > SEEN ? 0 : 1)), size, size)) if (rim(mask, size, size)) mask.forEach((v, k) => { if (v) around[k] = 1; });
  const more = (from) => (v, k) => {
    if (!around[k]) return v;
    const x = left + (((k % size) + 0.5) / size) * (right - left), y = top + ((Math.floor(k / size) + 0.5) / size) * (bottom - top);
    return Math.max(v, sample(from, size, size, x * size - 0.5, y * size - 0.5));
  };
  return { ...near, look: near.look.map(more(far.look)), both: near.both.map(more(far.both)) };
}
