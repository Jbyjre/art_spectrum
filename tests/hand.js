// A pretend hand for the tests. It holds the bare sensor like a pen and lets the
// front edge of the board slide over real relief, lit by the board's own two lights.
// The chip looks at the spot under the leaning board. It sways, tilts, trembles,
// speeds up and slows down. Lengths are in mm.

import { line, PAINT } from './pretend.js';

export const random = (seed) => { let s = (seed * 7919 + 13) % 2147483647 || 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
const NX = 320, NY = 128, CELL = 0.5, EYE = 3.5, CHIP = 0.9;      // from the front edge of the board to the chip, and how far the chip sticks out of it

// A lumpy surface: `deep` mm from its low to its high spots, with lumps about `wide` mm across.
export function relief(deep, wide, seed = 1) {
  const r = random(seed), g = new Float32Array(NX * NY);
  if (!deep) return g;
  for (let n = 0; n < 24; n++) {
    const k = (0.65 + 0.8 * r()) / wide, a = 2 * Math.PI * r(), p = 2 * Math.PI * r(), fx = Math.round(k * Math.cos(a) * NX * CELL), fy = Math.round(k * Math.sin(a) * NY * CELL);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) g[j * NX + i] += Math.cos(2 * Math.PI * ((fx * i) / NX + (fy * j) / NY) + p);
  }
  const order = Float32Array.from(g).sort(), low = order[Math.floor(0.05 * g.length)], high = order[Math.floor(0.95 * g.length)];
  return g.map((v) => deep * ((v - low) / (high - low) - 1));
}
function heightAt(g, x, y) {
  const u = (((x / CELL) % NX) + NX) % NX, v = (((y / CELL) % NY) + NY) % NY, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, i1 = (i + 1) % NX, j1 = (j + 1) % NY;
  return (1 - b) * ((1 - a) * g[j * NX + i] + a * g[j * NX + i1]) + b * ((1 - a) * g[j1 * NX + i] + a * g[j1 * NX + i1]);
}

// The chip looks down in a wide cone. Each of these is one direction it looks in.
const looks = (wide) => Array.from({ length: 64 }, (_, k) => { const s = wide * Math.sqrt((k + 0.5) / 64), a = 2.39996 * k; return [s * Math.cos(a), s * Math.sin(a), Math.sqrt(1 - s * s)]; });

// How much of the two lights comes back to a chip `h` above matte art, leaning by `pitch` and `roll`.
// The lights sit `apart` to its left and right, and a lump can throw a shadow.
function lightBack(z, { x, y, h, pitch, roll, apart, view }) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const turn = (u, v, w) => { const v1 = v * cr - w * sr, w1 = v * sr + w * cr; return [u * cp + w1 * sp, v1, w1 * cp - u * sp]; };
  const lamps = [-apart, apart].map((q) => turn(0, q, 0)), down = turn(0, 0, 1);
  let sum = 0;
  for (const look of view) {
    const [dx, dy, dz] = turn(...look);
    if (dz < 0.12) continue;
    let t = h / dz;
    for (let k = 0; k < 3; k++) t = Math.max(0.2, (h - z(x + t * dx, y + t * dy)) / dz);
    const px = x + t * dx, py = y + t * dy, pz = z(px, py), nx = z(px - 0.5, py) - z(px + 0.5, py), ny = z(px, py - 0.5) - z(px, py + 0.5), n = Math.hypot(nx, ny, 1);
    for (const [lx, ly, lz] of lamps) {
      const ex = x + lx - px, ey = y + ly - py, ez = h - lz - pz, far = ex * ex + ey * ey + ez * ez, r = Math.sqrt(far), hit = (ex * nx + ey * ny + ez) / r / n, out = (ez * down[2] - ex * down[0] - ey * down[1]) / r;
      if (ez > 0.2 && hit > 0 && out > 0 && ![0.12, 0.3, 0.55].some((q) => z(px + q * ex, py + q * ey) > pz + q * ez + 0.05)) sum += (out * hit) / far;
    }
  }
  return sum / view.length;
}
const WIDE = 0.93, FLAT = lightBack(() => 0, { x: 0, y: 0, h: 8, pitch: 0, roll: 0, apart: 7.5, view: looks(WIDE) });

const sway = (r, waves) => { const all = waves.map(([slow, quick, far]) => [slow + (quick - slow) * r(), 2 * Math.PI * r(), far * (0.6 + 0.8 * r())]); return (t) => all.reduce((s, [f, p, a]) => s + a * Math.sin(2 * Math.PI * f * t + p), 0); };
const ease = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

// The lines the Pico prints for one slide: down from the air, across, and up again.
// `rough(x)` is how much of the relief is there and `paint(x)` its color, for x from 0 to 1.
// `turned` is which way it goes: 0 pulls it along with the wires first, half a turn pushes the
// edge ahead, and a quarter turn moves it sideways. `touch: false` never comes down all the way.
export function handLines({ surface = relief(1.2, 7), rough = () => 1, paint = () => 'gray', seconds = 3, far = 90, before = 0.8, settle = 0.25, after = 1.2, room = 0.05, air = 0.5, gain = 7, shaky = 1, apart = 7.5, touch = true, turned = null, lean: tip = null, wide = WIDE, seed = 5, pace = (t) => t, lose = 0, each = 11.3, over = () => ({}) } = {}) {
  const r = random(seed), view = looks(wide), lines = [], beside = 12 + 40 * r(), start = 5 * r(), lean = tip ?? 0.85 + 0.35 * r(), hover = 45 + 40 * r(), up = 9 + 8 * r(), total = before + settle + seconds + settle + after;
  const pitch = sway(r, [[0.2, 0.6, 0.06 * shaky], [1, 2.5, 0.015 * shaky], [6, 11, 0.005 * shaky]]), roll = sway(r, [[0.2, 0.6, 0.02 * shaky]]), speed = sway(r, [[0.5, 1.5, 0.1], [1.5, 3, 0.04]]);
  const lift = sway(r, touch ? [[0.2, 0.6, 0.05 * shaky], [6, 11, 0.02 * shaky]] : [[0.15, 0.4, 1.4 * shaky], [0.4, 0.9, 0.7 * shaky], [1, 3, 0.3 * shaky], [6, 11, 0.12 * shaky]]);
  const way = Math.PI * 2 * (turned ?? 0.2 * (r() - 0.5)), ahead = Math.cos(way), side = Math.sin(way);
  // How far along the slide a spot is, and how high the art is there.
  const part = (x, y) => Math.min(1, Math.max(0, (x * ahead + (y - beside) * side - start) / far)), z = (x, y) => heightAt(surface, x, y) * rough(part(x, y));
  // The chip sees a spot about 8 mm wide, so one paint fades into the next.
  const seen = (d) => { const mine = [-4, -2, 0, 2, 4].map((v) => PAINT[paint(Math.min(1, Math.max(0, (d + v - start) / far)))]); return mine[0].map((_, b) => mine.reduce((all, c, i) => all + [1, 3, 4, 3, 1][i] * c[b], 0) / 12); };
  let sum = 0, press = null;
  const steps = Math.round((seconds * 1000) / each), moves = Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps; sum += Math.max(0, Math.min(1, t / 0.08, (1 - t) / 0.08) * (1 + speed(t * seconds))); return sum; });
  for (let i = 0; (i * each) / 1000 < total; i++) {
    const t = (i * each) / 1000, s = (t - before - settle) / seconds, k = Math.min(steps, Math.max(0, Math.round(s * steps))), u = pace(moves[k] / sum), d = start + far * u, x = d * ahead, y = beside + d * side, p = (touch ? lean : 0.1) + pitch(t), q = roll(t);
    let top = -99;
    for (let v = -11; v <= 11; v += 2) top = Math.max(top, z(x - EYE * Math.cos(p), y + v));
    press = press === null ? top : press + 0.6 * (top - press);
    const rest = touch ? press + EYE * Math.sin(p) - CHIP * Math.cos(p) : up, high = hover * (1 - ease((t - before + 0.5) / 0.5)) + (hover - 5) * ease((t - total + after) / 0.4);
    const odd = over(t - before - settle, u, i), h = Math.max(rest + lift(t) + high + (odd.higher || 0), z(x, y) + 0.7), open = Math.min(1, high / 15);
    const wave = (lightBack(z, { x, y, h, pitch: p, roll: q, apart, view }) / FLAT) * (1 + 0.006 * (r() - 0.5)) * (odd.wave ?? 1);
    const one = line({ n: i, ms: i * each, half: i % 2, lit: i % 9 !== 8, gain, high: 8, paint: seen(d), lamp: odd.lamp ?? room * (1 - open) + air * open, wave, r: () => r() - 0.5 });
    if (r() >= lose) lines.push(one);
  }
  return lines;
}
