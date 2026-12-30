// What every blob needs, whichever sculpture it ends up in: a round top with
// lace on it, a place for its pins and a place for its number.

import { roomiest } from './areas.js';
import { balloon } from './balloon.js';
import { soften } from './grid.js';
import { lace } from './pattern.js';

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const RIM = 1.6;                // mm of plain edge, which keeps the outline crisp

// `touches` holds the readings of the blob's color from left to right.
export function blobTop(frame, area, touches, { puff, most, laceSize, laceDepth }) {
  const { nx, ny, spacing: s, x0, y0 } = frame, { mask, edge } = area;
  const [middle] = roomiest(frame, edge, 1, 0, 0);
  const cell = clamp(2 * middle.room, 0.34 * frame.width, 0.48 * frame.width) * laceSize, draw = lace(touches);
  let left = Infinity, right = -Infinity;
  mask.forEach((v, k) => { if (v) { const x = x0 + (k % nx) * s; left = Math.min(left, x); right = Math.max(right, x); } });
  const along = (x) => (x - left) / (right - left || 1);
  const X = (k) => x0 + (k % nx) * s, Y = (k) => y0 + Math.floor(k / nx) * s;
  const lines = soften(edge.map((e, k) => (e > 0 && laceDepth ? draw((2 * (X(k) - middle.x)) / cell, (2 * (Y(k) - middle.y)) / cell, along(X(k))) : 0)), nx, ny);

  const round = balloon(mask, edge, nx, ny, s), peak = round.reduce((a, b) => Math.max(a, b), 0);
  const tall = puff * Math.min(most, 1.2 * peak + 3), carve = Math.min(laceDepth, 0.2 * tall);
  const top = round.map((v, k) => {
    if (edge[k] <= 0) return 0;
    const u = (v / peak) * tall;
    return u - carve * clamp((edge[k] - RIM) / 2.5, 0, 1) * clamp(u / (2.4 * carve || 1), 0, 1) * (1 - lines[k]);
  });
  return { top, tall, cell, middle, draw, along };
}

// The same lace on an upright wall. It fades out near the floor and the rim,
// and a whole number of repeats fits around, so it closes on itself.
export function wallLace({ cell, draw, along }, deep) {
  return (around, z, p, long) => {
    const repeats = Math.max(1, Math.round(long / cell)), fade = clamp((z - 2.5) / 4, 0, 1) * clamp((p.z - 1 - z) / 4, 0, 1);
    return fade && deep * fade * (1 - draw(2 * repeats * around, (2 * z) / cell, along(p.x)));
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
