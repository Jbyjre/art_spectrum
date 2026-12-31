// What every blob needs, whichever sculpture it ends up in: a round top with
// lace sunk into it, a place for its pins and a place for its number.

import { roomiest } from './areas.js';
import { balloon } from './balloon.js';
import { blur } from './grid.js';
import { lace } from './pattern.js';

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const RIM = 1.4;                // mm of plain edge, which keeps the outline crisp
const LINE = 1.2;               // mm, the thinnest line left standing
const LEDGE = 0.8, SLOPE = 0.5; // mm, the thinnest ledge on the way down, and how wide each step's side is
const CUTS = [0.68, 0.38, 0.12]; // line strength where each step down starts
const FLOOR = 2.4, ROOF = 1.6;  // mm of solid plastic under the lace and over a pin

export const PIN_DEPTH = 5;

// `readings` holds the blob's eight shares from left to right. `dip`, if there
// is one, says for each grid point how low the art is there: 0 on a bump, which
// stays smooth, to 1 in a dip, where the lace goes all the way down.
// The answer's `sink` does that part again for other dips, quick enough to watch.
export function blobTop(frame, area, readings, { puff, most, laceSize, laceDepth, pins = [], pin = 0, dip = null }) {
  const { nx, ny, spacing: s, x0, y0 } = frame, { mask, edge } = area;
  const [middle] = roomiest(frame, edge, 1, 0, 0);
  const cell = clamp(3 * middle.room, 0.48 * frame.width, 0.72 * frame.width) * laceSize, draw = lace(readings);
  let left = Infinity, right = -Infinity;
  mask.forEach((v, k) => { if (v) { const x = x0 + (k % nx) * s; left = Math.min(left, x); right = Math.max(right, x); } });
  const along = (x) => (x - left) / (right - left || 1);
  const X = (k) => x0 + (k % nx) * s, Y = (k) => y0 + Math.floor(k / nx) * s;

  const round = balloon(mask, edge, nx, ny, s), peak = round.reduce((a, b) => Math.max(a, b), 0);
  const tall = puff * Math.min(most, 1.2 * peak + 3), deep = Math.min(laceDepth, 0.3 * tall + 1);
  round.forEach((v, k) => { round[k] = (v / peak) * tall; });

  const strong = new Float32Array(mask.length), away = new Float32Array(mask.length), cuts = new Float32Array(mask.length);
  if (deep > 0) {
    for (let k = 0; k < mask.length; k++) if (edge[k] > -2 * s) {
      const [line, far] = draw((2 * (X(k) - middle.x)) / cell, (2 * (Y(k) - middle.y)) / cell, along(X(k)));
      strong[k] = line;
      away[k] = (far * cell) / 2;
    }
    // Each step goes down over a little distance, so its edge comes out smooth.
    const past = (mm) => clamp(0.5 + mm / SLOPE, 0, 1);
    for (let k = 0; k < mask.length; k++) if (mask[k]) {
      const slope = Math.max(1e-3, Math.hypot(strong[k + 1] - strong[k - 1], strong[k + nx] - strong[k - nx]) / (2 * s));
      let steps = 0;
      CUTS.forEach((cut, i) => { steps += Math.min(past((cut - strong[k]) / slope), past(away[k] - (LINE + SLOPE) / 2 - i * LEDGE)); });
      cuts[k] = steps * past(edge[k] - RIM - SLOPE / 2);
    }
  }
  const sink = (low) => blur(cuts.map((c, k) => (deep / CUTS.length) * (low ? Math.min(c, CUTS.length * clamp((low[k] - 0.2) / 0.6, 0, 1)) : c)), nx, ny, 0.2 / s);
  const sunk = sink(dip);
  const nearPin = (k) => pins.some((p) => Math.hypot(p.x - X(k), p.y - Y(k)) < pin / 2 + ROOF);
  // The top of the blob above a wall this high, with something solid left under it.
  const top = (wall, lower = sunk) => round.map((u, k) => {
    if (edge[k] <= 0) return 0;
    const z = u + wall(k), least = Math.min(z, nearPin(k) ? PIN_DEPTH + ROOF : FLOOR);
    return Math.max(least, z - lower[k]);
  });
  return { top, sink, round, sunk, tall, deep, cell, middle, draw, along };
}

// The same lace on an upright wall. It fades out near the floor and the rim,
// and a whole number of repeats fits around, so it closes on itself.
export function wallLace({ cell, draw, along }, laceDepth) {
  const deep = Math.min(1.4, 0.38 * laceDepth);           // any deeper would need supports
  return (around, z, p, long) => {
    const repeats = Math.max(1, Math.round(long / cell)), fade = clamp((z - 2.5) / 4, 0, 1) * clamp((p.z - 1 - z) / 4, 0, 1);
    return fade && deep * fade * (1 - draw(2 * repeats * around, (2 * z) / cell, along(p.x))[0]);
  };
}

// Pins go where there is the most room, and the number goes beside them.
export function pinsAndNumber(frame, area, { diameter, most = 2 }) {
  const pins = roomiest(frame, area.edge, most, Math.max(12, 0.1 * frame.width), diameter / 2 + 1.2);
  const free = Float32Array.from(area.edge, (e, k) => {
    const x = frame.x0 + (k % frame.nx) * frame.spacing, y = frame.y0 + Math.floor(k / frame.nx) * frame.spacing;
    return pins.reduce((room, p) => Math.min(room, Math.hypot(p.x - x, p.y - y) - diameter / 2 - 0.8), e);
  });
  return { pins, number: roomiest(frame, free, 1, 0, 2.6)[0] || null };
}

export const numberTall = (room) => clamp(1.15 * room, 4, 9);
