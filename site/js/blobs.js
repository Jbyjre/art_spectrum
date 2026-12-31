// What every blob needs, whichever sculpture it ends up in: a round top with the
// geode lace inside, a place for its pins and a place for its number.

import { roomiest } from './areas.js';
import { balloon } from './balloon.js';
import { geode } from './geode.js';
import { blur } from './grid.js';
import { busy, lace } from './pattern.js';

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const SPACING = 13, USUAL = 4;  // mm between the lines of the outer lace, and how busy a reading usually is
const FLOOR = 2.4, ROOF = 1.6;  // mm of solid plastic under the lace and over a pin

export const PIN_DEPTH = 5;
export const SLIM = 1.75;       // mm, a bit of filament is the pin where a printed one won't fit

// `readings` holds the blob's eight shares from left to right. `dip`, if there
// is one, says for each grid point how low the art is there: 0 on a bump, which
// stays smooth, to 1 in a dip, where the lace opens up.
export function blobTop(frame, area, readings, { puff, most, laceSize, laceDepth, pins = [], dip = null }) {
  const { nx, ny, spacing: s, x0, y0 } = frame, { mask, edge } = area;
  const [middle] = roomiest(frame, edge, 1, 0, 0);
  // Busy readings get closer lines than simple ones, but never so close that the lace shuts.
  const cell = SPACING * 2 * busy(readings) ** 0.75 * USUAL ** 0.25 * laceSize, draw = lace(readings);
  let left = Infinity, right = -Infinity;
  mask.forEach((v, k) => { if (v) { const x = x0 + (k % nx) * s; left = Math.min(left, x); right = Math.max(right, x); } });
  const along = (x) => (x - left) / (right - left || 1);

  const round = balloon(mask, edge, nx, ny, s), peak = round.reduce((a, b) => Math.max(a, b), 0);
  const tall = puff * Math.min(most, 1.2 * peak + 3);
  round.forEach((v, k) => { round[k] = (v / peak) * tall; });

  const need = new Float32Array(mask.length).fill(FLOOR);
  for (const p of pins) {
    const wide = p.wide / 2 + ROOF, reach = Math.ceil(wide / s), ci = Math.round((p.x - x0) / s), cj = Math.round((p.y - y0) / s);
    for (let j = Math.max(0, cj - reach); j <= Math.min(ny - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(nx - 1, ci + reach); i++) if (Math.hypot(i - ci, j - cj) * s <= wide) need[j * nx + i] = PIN_DEPTH + ROOF;
  }
  // How far lace may sink into an upright side: more in a wide blob, less in a slim one.
  const side = Math.min(clamp(0.2 * middle.room, 1.4, 5), 0.45 * laceDepth);
  // The blob above a wall this high, with its lace and the rooms inside.
  const carved = (wall, { low = dip, laced = false } = {}) => {
    const tops = round.map((u, k) => (edge[k] > 0 ? u + wall(k) : 0)), floors = tops.map((z, k) => Math.min(z, Math.max(need[k], z - laceDepth)));
    if (!laceDepth) return { rooms: [], surface: tops, seen: tops, tops };
    const calm = low && blur(low, nx, ny, 0.6 / s);
    return { tops, ...geode(frame, area, { tops, floors, draw, cell, middle, along, low: calm, ...(laced ? { rim: side + 1.3 } : {}) }) };
  };
  // How far in from a point on the rim the blob is still wider than it is deep there.
  // Lace from both sides of a narrow part would meet and leave bits hanging.
  const at = (x, y) => { const i = clamp((x - x0) / s, 0, nx - 1.001), j = clamp((y - y0) / s, 0, ny - 1.001), p = Math.floor(i), q = Math.floor(j), a = i - p, b = j - q, k = q * nx + p; return (edge[k] * (1 - a) + edge[k + 1] * a) * (1 - b) + (edge[k + nx] * (1 - a) + edge[k + nx + 1] * a) * b; };
  const inward = ({ x, y }) => {
    const gx = at(x + s, y) - at(x - s, y), gy = at(x, y + s) - at(x, y - s), long = Math.hypot(gx, gy) || 1;
    let far = 0;
    while (far < side + 2 && at(x + ((far + 0.5) * gx) / long, y + ((far + 0.5) * gy) / long) > far - 0.4) far += 0.5;
    return clamp(far - 1.5, 0, side);
  };
  return { carved, round, tall, cell, middle, draw, along, inward };
}

// The same lace on an upright wall. It starts above the pins, fades out near the rim, and a
// whole number of repeats fits around, so it closes on itself. Going up, the wall
// may only come back out 1 mm for every mm of height, so every opening gets a
// sloping roof and nothing hangs.
export function wallLace({ cell, draw, along, inward }) {
  const step = 0.4, columns = new Map();
  return (around, z, p, long) => {
    const id = Math.round(around * long * 4);
    let column = columns.get(id);
    if (!column) {
      const deep = inward(p), repeats = Math.max(1, Math.round(long / cell)), count = Math.ceil(p.z / step) + 2, u = 2 * repeats * around;
      column = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const h = i * step, fade = clamp((h - PIN_DEPTH - ROOF) / 3, 0, 1) * clamp((p.z - 2 - h) / 3, 0, 1);
        if (!fade) continue;
        const away = (draw(u, (2 * h) / cell, along(p.x))[1] * cell) / 2, fine = (draw(1.6 * u + 0.4, (3.2 * h) / cell, along(p.x))[1] * cell) / 3.2;
        // Two ledges, then the back of the opening with a finer lace of its own.
        const back = deep * (0.72 + 0.28 * clamp((fine - 0.5) / 0.9, 0, 1));
        column[i] = fade * (away < 1.1 ? 0 : away < 1.7 ? 0.22 * deep : away < 2.3 ? 0.44 * deep : back);
      }
      for (let i = count - 2; i >= 0; i--) column[i] = Math.min(column[i], column[i + 1] + 0.95 * step);
      columns.set(id, column);
    }
    const at = Math.min(column.length - 1.001, z / step), i = Math.floor(at);
    return column[i] + (column[i + 1] - column[i]) * (at - i);
  };
}

// Pins go where there is the most room, and the number goes beside them. Slim
// shapes get thinner pins.
export function pinsAndNumber(frame, area, { diameter, most = 2 }) {
  const place = (wide) => roomiest(frame, area.edge, most, Math.max(12, 0.1 * frame.width), wide / 2 + 1.2).map((p) => ({ ...p, wide }));
  let pins = place(diameter);
  if (!pins.length) pins = place(SLIM);
  if (!pins.length) pins = roomiest(frame, area.edge, 1, 0, 1).map((p) => ({ ...p, wide: SLIM }));
  const free = Float32Array.from(area.edge, (e, k) => {
    const x = frame.x0 + (k % frame.nx) * frame.spacing, y = frame.y0 + Math.floor(k / frame.nx) * frame.spacing;
    return pins.reduce((room, p) => Math.min(room, Math.hypot(p.x - x, p.y - y) - p.wide / 2 - 0.8), e);
  });
  return { pins, number: roomiest(frame, free, 1, 0, 2.6)[0] || null };
}

export const numberTall = (room) => clamp(1.15 * room, 4, 9);
