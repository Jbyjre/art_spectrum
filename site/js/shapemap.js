// The map of shapes: which shape every spot of the cropped photo belongs to. It is
// saved as a short text, and every edit makes a new map, so undo only has to put
// the old one back.

import { islands, nearestTo } from './grid.js';

export const NONE = 255;
export const ROOM = 60;         // shapes a map can hold

// Runs of one shape, line by line: "3.1c" is 48 spots of shape 3, ".9" is 9 spots of nothing.
export function pack({ width, height, labels }) {
  const runs = [];
  for (let k = 0, n; k < labels.length; k = n) {
    n = k + 1;
    while (n < labels.length && labels[n] === labels[k]) n++;
    runs.push(`${labels[k] === NONE ? '' : labels[k].toString(36)}.${(n - k).toString(36)}`);
  }
  return { width, height, runs: runs.join(' ') };
}

// The map again, or null when the text is damaged.
export function unpack(packed) {
  const { width, height, runs } = packed || {};
  if (!(width >= 8 && width <= 1000 && height >= 8 && height <= 4000) || typeof runs !== 'string') return null;
  const labels = new Uint8Array(width * height).fill(NONE);
  let k = 0;
  for (const run of runs.split(' ')) {
    const [label, long] = run.split('.'), n = parseInt(long, 36), v = label ? parseInt(label, 36) : NONE;
    if (!(n > 0) || !(v <= ROOM || v === NONE)) return null;
    labels.fill(v, k, k + n);
    k += n;
  }
  return k === labels.length ? { width, height, labels } : null;
}

export const at = ({ width: w, height: h, labels }, { x, y }) => (x < 0 || y < 0 || x >= 1 || y >= 1 ? NONE : labels[Math.floor(y * h) * w + Math.floor(x * w)]);

// Every spot within `r` of a line. Places go from 0 to 1, `r` is a share of the width.
function along({ width: w, height: h }, points, r, each) {
  const wide = Math.max(0.6, r * w), spots = points.map(({ x, y }) => [x * w - 0.5, y * h - 0.5]);
  spots.forEach(([x1, y1], i) => {
    const [x0, y0] = spots[Math.max(0, i - 1)], dx = x1 - x0, dy = y1 - y0, long = dx * dx + dy * dy || 1;
    for (let j = Math.max(0, Math.ceil(Math.min(y0, y1) - wide)); j <= Math.min(h - 1, Math.max(y0, y1) + wide); j++) {
      for (let q = Math.max(0, Math.ceil(Math.min(x0, x1) - wide)); q <= Math.min(w - 1, Math.max(x0, x1) + wide); q++) {
        const t = Math.min(1, Math.max(0, ((q - x0) * dx + (j - y0) * dy) / long));
        if (Math.hypot(q - x0 - t * dx, j - y0 - t * dy) <= wide) each(j * w + q);
      }
    }
  });
}

export function brushed(map, points, r, label) {
  const labels = Uint8Array.from(map.labels);
  along(map, points, r, (k) => { labels[k] = label; });
  return { ...map, labels };
}

export const joined = (map, from, into) => ({ ...map, labels: map.labels.map((v) => (v === from ? into : v)) });

// Puts a set of spots, saved as runs, into a shape.
export function placed(map, runs, label) {
  const spots = unpack({ ...map, runs });
  return spots && { ...map, labels: map.labels.map((v, k) => (spots.labels[k] === NONE ? v : label)) };
}

// Cuts one shape along a line. What the line cuts off becomes `fresh`. Null when
// the line doesn't cut anything off.
export function split(map, label, points, fresh) {
  if (points.length < 2) return null;
  // People stop just short of the edge, so the line runs on a little at both ends.
  const on = (a, b) => { const long = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: b.x + (0.05 * (b.x - a.x)) / long, y: b.y + (0.05 * (b.y - a.y)) / long }; };
  const near = Math.min(3, points.length - 1), line = [on(points[near], points[0]), ...points, on(points.at(-1 - near), points.at(-1))];
  const { width: w, height: h } = map, cut = new Uint8Array(w * h), labels = Uint8Array.from(map.labels), done = new Uint8Array(w * h);
  along(map, line, 0.8 / w, (k) => { cut[k] = 1; });
  let any = false;
  for (const whole of islands(Uint8Array.from(labels, (v) => (v === label ? 1 : 0)), w, h)) {
    const parts = islands(whole.mask.map((v, k) => (v && !cut[k] ? 1 : 0)), w, h);
    parts.forEach((part, i) => part.mask.forEach((v, k) => { if (v) { done[k] = 1; if (i) { labels[k] = fresh; if (part.size > 5) any = true; } } }));
  }
  if (!any) return null;
  const { from } = nearestTo(done, w, h);
  cut.forEach((v, k) => { if (v && map.labels[k] === label && from[k] >= 0) labels[k] = labels[from[k]]; });
  return { ...map, labels };
}

// Takes out shapes nobody can see any more. `order` says which old shape each new one was.
export function tidy(map) {
  const n = new Map();
  map.labels.forEach((v) => { if (v !== NONE) n.set(v, (n.get(v) || 0) + 1); });
  const order = [...n.keys()].sort((a, b) => a - b), place = new Map(order.map((v, i) => [v, i]));
  return { map: { ...map, labels: map.labels.map((v) => (v === NONE ? NONE : place.get(v))) }, order };
}

// The same shapes after the crop has changed.
export function moved(map, from, to, height) {
  const { width: w } = map, labels = new Uint8Array(w * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < w; i++) {
    const x = to.left + ((i + 0.5) / w) * (to.right - to.left), y = to.top + ((j + 0.5) / height) * (to.bottom - to.top);
    labels[j * w + i] = at(map, { x: (x - from.left) / (from.right - from.left), y: (y - from.top) / (from.bottom - from.top) });
  }
  return { width: w, height, labels };
}

// 1 inside a line drawn around something, 0 outside.
export function within({ width: w, height: h }, ring) {
  const mask = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) / h, cross = [];
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (a.y <= y !== b.y <= y) cross.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)); });
    cross.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cross.length; c += 2) for (let i = Math.max(0, Math.ceil(cross[c] * w - 0.5)); i < Math.min(w, cross[c + 1] * w - 0.5); i++) mask[j * w + i] = 1;
  }
  return mask;
}
