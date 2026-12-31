// The inside of a blob. Its lace is a shell with a room below it, then a second,
// finer lace with another room, down to a pattern on the floor.
//
// Printers can't print in thin air, but they can lean out by 45 degrees. So every
// line of lace grows out of columns as pointed arches. The page puts a column
// wherever a line would otherwise hang too far from the last one.

import { blur, depth, distanceTo, nearestTo, opened } from './grid.js';

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

// One entry for each layer from the outside in. Sizes in mm: `size` next to the
// outer lace, half a line's width, how many ledges step down into an opening, how
// wide and tall each is, the solid left under them, and the room below.
const LAYERS = [
  { size: 1, turn: 0, half: 0.85, ledges: 2, wide: 0.5, step: 1, under: 1.2, room: 7 },
  { size: 0.7, turn: Math.PI / 4, half: 0.75, ledges: 1, wide: 0.5, step: 0.9, under: 1.2, room: 6 },
  { size: 0.55, turn: 0, half: 0.7, ledges: 1, wide: 0.45, step: 0.8, under: 1.2, room: 5 },
];
const COLUMN = 1.3;             // mm, radius
const RIM = 1.7;                // mm of solid wall around every blob
const HOLE = 1.1;               // mm, openings with less room than this close
const SOLID = 1.35;             // mm past a line's edge where it counts as solid ground
const LOW = 1.6;                // mm, rooms lower than this fill in
const EDGE = 0.45;              // mm over which an upright side leans, so it comes out smooth
const past = (mm) => clamp(0.5 + mm / EDGE, 0, 1);

// A small heap for spreading out from the columns, lowest first.
class Heap {
  constructor() { this.keys = []; this.cells = []; }
  push(key, cell) { const { keys, cells } = this; let i = keys.length; keys.push(key); cells.push(cell); while (i) { const up = (i - 1) >> 1; if (keys[up] <= key) break; keys[i] = keys[up]; cells[i] = cells[up]; i = up; } keys[i] = key; cells[i] = cell; }
  pop() {
    const { keys, cells } = this, out = [keys[0], cells[0]], key = keys.pop(), cell = cells.pop(), n = keys.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && keys[c + 1] < keys[c]) c++; if (keys[c] >= key) break; keys[i] = keys[c]; cells[i] = cells[c]; i = c; } keys[i] = key; cells[i] = cell; }
    return out;
  }
  get size() { return this.keys.length; }
}

// tops: the height of the smooth blob at every grid point. floors: how low the
// lace may reach there. draw: the blob's lace. low: 0 where the art is smooth to 1
// where it dips, or null for lace everywhere. The answer holds the surface seen
// from above, the rooms to cut out, and how far down it all goes. `rim` is how
// much wall the rooms leave, which is more where the wall has lace of its own.
export function geode({ nx, ny, spacing: s, x0, y0 }, { edge, mask }, { tops, floors, draw, cell, middle, along, low = null, layers = LAYERS.length, rim = RIM }) {
  const n = nx * ny, around = [-1, 1, -nx, nx, -nx - 1, -nx + 1, nx - 1, nx + 1], far = around.map((_, i) => (i < 4 ? s : s * Math.SQRT2));
  const rooms = [];
  let top = Float32Array.from(tops), held = null, seen = null, shares = null, first = null, sunk = 0;
  for (let level = 0; level < layers; level++) {
    const L = LAYERS[level], size = cell * L.size, cos = Math.cos(L.turn), sin = Math.sin(L.turn), reach = L.half + L.ledges * L.wide;
    // Where this lace is open.
    const open = new Uint8Array(n);
    let any = false;
    for (let k = 0; k < n; k++) {
      if (!mask[k] || edge[k] < RIM + 0.4 || (low && low[k] < 0.5) || (held && held[k]) || top[k] - floors[k] < L.step + 0.6) continue;
      const x = x0 + (k % nx) * s - middle.x, y = y0 + Math.floor(k / nx) * s - middle.y;
      if ((draw((2 * (x * cos - y * sin)) / size, (2 * (x * sin + y * cos)) / size, along(x + middle.x))[1] * size) / 2 > reach) open[k] = 1;
    }
    const holes = opened(open, nx, ny, HOLE / s);
    for (let k = 0; k < n && !any; k++) any = !!holes[k];
    if (!any) break;
    const into = blur(depth(holes, nx, ny), nx, ny, Math.min(1.1, 0.5 / s)).map((d) => d * s);     // mm inside an opening, or outside when negative
    const thick = L.ledges * L.step + L.under, share = into.map(past), surface = new Float32Array(n), below = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let down = 0;
      for (let i = 1; i <= L.ledges; i++) down += past(into[k] + i * L.wide);
      surface[k] = top[k] - Math.min(L.step * down, Math.max(0, top[k] - floors[k] - 0.4));
      below[k] = Math.max(floors[k], top[k] - thick - L.room);
    }

    // Lines that rest on solid ground: at the rim, on wide smooth parts, where there
    // is no height for a room, and under the columns of the lace above.
    const solid = new Uint8Array(n), rest = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      if (!mask[k] || into[k] > 0) continue;
      solid[k] = 1;
      if (edge[k] < rim || into[k] < -reach - SOLID || top[k] - thick - below[k] < LOW || (held && held[k])) rest[k] = 1;
    }
    const roof = new Float32Array(n).fill(Infinity), heap = new Heap();
    const spread = () => {
      while (heap.size) {
        const [z, k] = heap.pop();
        if (z > roof[k]) continue;
        for (let i = 0; i < 8; i++) { const q = k + around[i]; if (solid[q] && z + far[i] < roof[q] - 1e-6) { roof[q] = z + far[i]; heap.push(roof[q], q); } }
      }
    };
    for (let k = 0; k < n; k++) if (rest[k]) { roof[k] = below[k]; heap.push(below[k], k); }
    spread();
    const reachable = Math.ceil(COLUMN / s);
    for (let turn = 0; turn < 600; turn++) {
      let worst = -1, most = 1e-3;
      for (let k = 0; k < n; k++) {
        if (!solid[k] || rest[k]) continue;
        const over = roof[k] === Infinity ? 1000 - into[k] : roof[k] - (top[k] - thick);
        if (over > most) { most = over; worst = k; }
      }
      if (worst < 0) break;
      // Move to the middle of the line, then stand a column there.
      for (let step = 0; step < 6; step++) { let better = worst; for (const a of around) if (solid[worst + a] && into[worst + a] < into[better] - 1e-4) better = worst + a; if (better === worst) break; worst = better; }
      const ci = worst % nx, cj = Math.floor(worst / nx);
      for (let j = cj - reachable; j <= cj + reachable; j++) for (let i = ci - reachable; i <= ci + reachable; i++) {
        const k = j * nx + i;
        if (!solid[k] || Math.hypot(i - ci, j - cj) * s > COLUMN || into[k] > -0.25) continue;
        rest[k] = 1;
        roof[k] = below[k];
        heap.push(below[k], k);
      }
      rest[worst] = 1; roof[worst] = below[worst]; heap.push(below[worst], worst);
      spread();
    }

    // The room itself: under the lines up to their arches, and open to above between them.
    const { from } = nearestTo(solid, nx, ny), space = new Uint8Array(n), ceiling = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      if (!mask[k] || edge[k] < rim || rest[k]) continue;
      if (into[k] > 0 && top[k] - below[k] < 0.6) continue;
      space[k] = 1;
    }
    for (let k = 0; k < n; k++) {
      const under = from[k] >= 0 && roof[from[k]] < Infinity ? Math.min(roof[from[k]], top[k] - L.under) : top[k];
      ceiling[k] = under + (top[k] + (level ? 0.55 : 3) - under) * share[k];
    }
    const bottom = into.reduce((most, d, k) => (d > 0 ? Math.max(most, tops[k] - below[k]) : most), 0);
    rooms.push({ space: blur(depth(space, nx, ny), nx, ny, Math.min(1, 0.45 / s)).map((d) => d * s), ceiling, floor: below, share, into, cuts: [...Array.from({ length: L.ledges }, (_, i) => ({ reach: (L.ledges - i) * L.wide, depth: sunk + (i + 1) * L.step })), { reach: 0, depth: bottom }] });
    sunk = bottom;
    if (seen) seen.forEach((_, k) => { seen[k] += (surface[k] - top[k]) * shares[k]; }); else { seen = Float32Array.from(surface); first = surface; }
    shares = shares ? shares.map((v, k) => v * share[k]) : share;
    for (let k = 0; k < n; k++) seen[k] += (below[k] - surface[k]) * shares[k];
    if (level) rooms[level - 1].floor = surface;
    // The next lace has to be solid where these columns land.
    held = Uint8Array.from(distanceTo(rest, nx, ny), (d, k) => (mask[k] && d * s < 0.9 ? 1 : 0));
    top = below;
  }
  if (rooms.length) {
    // The last floor gets a pattern too, standing up in two steps.
    const last = rooms.at(-1), L = LAYERS[Math.min(rooms.length, LAYERS.length - 1)], size = cell * L.size * 0.8, raised = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      if (last.space[k] <= 0) continue;
      const x = x0 + (k % nx) * s - middle.x, y = y0 + Math.floor(k / nx) * s - middle.y, away = (draw((2 * x) / size, (2 * y) / size, along(x + middle.x))[1] * size) / 2, height = Math.max(0, last.ceiling[k] - last.floor[k] - 2.4);
      raised[k] = Math.min(height, 0.8 * past(1.5 - away) + 0.8 * past(0.75 - away)) * clamp((last.space[k] - 0.4) / 0.6, 0, 1);
    }
    last.floor = last.floor.map((v, k) => v + raised[k]);
    for (let k = 0; k < n; k++) seen[k] += raised[k] * shares[k];
  }
  return { rooms, seen: seen || top, surface: first || Float32Array.from(tops) };
}
