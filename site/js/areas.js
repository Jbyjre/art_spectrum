// From a color map to outlines that print: one area for each shape, thin parts
// made wide enough, corners left alone, and everything in one piece.

import { blur, depth, distanceTo, islands, nearestTo } from './grid.js';

const PAD = 14;                 // empty mm around the picture
const GAP = 0.3;                // mm taken off every edge, so neighbors don't touch
const THIN = 2.8;               // mm from the middle to the edge, for the slimmest part that prints well
const TIP = 3.4;                // times that: how far a pointed end may reach from a wide part
const SPECK = 3, LEAST = 26;    // square mm: crumbs from cutting, and the smallest blob
const SLIM = 1.9;               // the same, for a half that came apart at a hair. A pin made of filament still fits
const NECK = 4.5;               // mm from the middle to the edge of a strip that holds a loose shape
const HOLD = 3.2;               // mm: the plate is 2 mm smaller all around, and needs some width left
const NOBODY = -1;

// Every separate patch of a grid of names: the patch each cell is in, and each one's name and size.
function parts(whose, nx, ny) {
  const id = new Int32Array(whose.length).fill(-1), stack = new Int32Array(whose.length), list = [];
  for (let start = 0; start < whose.length; start++) {
    if (id[start] >= 0) continue;
    const name = whose[start], me = list.length;
    let top = 0, size = 0, rim = false;
    stack[top++] = start;
    id[start] = me;
    while (top) {
      const k = stack[--top], i = k % nx;
      size++;
      if (!i || i === nx - 1 || k < nx || k >= whose.length - nx) rim = true;
      if (i && id[k - 1] < 0 && whose[k - 1] === name) { id[k - 1] = me; stack[top++] = k - 1; }
      if (i < nx - 1 && id[k + 1] < 0 && whose[k + 1] === name) { id[k + 1] = me; stack[top++] = k + 1; }
      if (k >= nx && id[k - nx] < 0 && whose[k - nx] === name) { id[k - nx] = me; stack[top++] = k - nx; }
      if (k + nx < whose.length && id[k + nx] < 0 && whose[k + nx] === name) { id[k + nx] = me; stack[top++] = k + nx; }
    }
    list.push({ name, size, rim, first: start });
  }
  return { id, list };
}

const maskOf = (list, test) => { const out = new Uint8Array(list.length); for (let k = 0; k < out.length; k++) out[k] = test(list[k], k) ? 1 : 0; return out; };
const most = (list) => { let top = -Infinity; for (const v of list) if (v > top) top = v; return top; };

// `tall` over `width` can differ from the photo, which is how soft hills squash
// it into a floor plan. The shapes in `must` get a blob even when they are
// too small to print as they are: they grow until they fit a nozzle and a pin.
export function layOut(map, { width, tall, soft = 0.5, spacing: s, must = [] }) {
  const nx = Math.ceil((width + 2 * PAD) / s) + 1, ny = Math.ceil((tall + 2 * PAD) / s) + 1, n = nx * ny, area = s * s;
  const X = (k) => (k % nx) * s - PAD, Y = (k) => Math.floor(k / nx) * s - PAD;

  // Art that fills its whole photo has no outline of its own, so it gets a soft one.
  let covered = 0;
  for (const v of map.labels) if (v < 255) covered++;
  const full = covered / map.labels.length > 0.9, [power, swell] = full ? [4, 1.02] : [9, 1.01];
  let whose = new Int16Array(n).fill(NOBODY);
  for (let k = 0; k < n; k++) {
    const u = X(k) / width, v = 1 - Y(k) / tall;
    if (u < 0 || v < 0 || u >= 1 || v >= 1 || Math.abs(2 * u - 1) ** power + Math.abs(2 * v - 1) ** power > swell ** power) continue;
    const c = map.labels[Math.floor(v * map.height) * map.width + Math.floor(u * map.width)];
    if (c < 255) whose[k] = c;
  }
  const names = [...new Set(whose)].filter((c) => c !== NOBODY).sort((a, b) => a - b), asked = [...new Set(map.labels)].filter((c) => c < 255);
  const nearest = (from, able) => { const { from: near, far } = nearestTo(maskOf(from, able), nx, ny); return { near, far }; };
  // Hands cells without an owner to the closest one, or leaves them out when that is far.
  const settle = (loose, far = 6) => {
    if (!loose.some(Boolean)) return;
    const { near, far: gone } = nearest(whose, (_, k) => !loose[k]), next = Int16Array.from(whose);
    for (let k = 0; k < n; k++) if (loose[k]) next[k] = near[k] >= 0 && Math.sqrt(gone[k]) * s <= far ? whose[near[k]] : NOBODY;
    whose = next;
  };
  {
    const { id, list } = parts(whose, nx, ny), big = new Map();
    for (const p of list) big.set(p.name, Math.max(big.get(p.name) || 0, p.size));
    settle(maskOf(id, (p) => list[p].name !== NOBODY && list[p].size * area < SPECK && list[p].size < big.get(list[p].name)));
  }

  // Thin parts grow until they print. A pointed end that starts from a wide part is
  // fine as it is, so mountains keep their peaks.
  const ridges = new Float32Array(n).fill(Infinity), claim = new Int16Array(n).fill(NOBODY);
  for (const c of names) {
    const inside = distanceTo(maskOf(whose, (v) => v !== c), nx, ny), wide = maskOf(inside, (d) => (d - 0.5) * s > THIN);
    const toWide = wide.some(Boolean) ? distanceTo(wide, nx, ny) : null, ridge = new Uint8Array(n);
    let any = false;
    for (let k = nx; k < n - nx; k++) {
      const d = inside[k];
      if (!d || (toWide && toWide[k] * s < (1 + TIP) * THIN)) continue;
      if (d + 0.3 >= Math.max(inside[k - 1], inside[k + 1]) && d + 0.3 >= Math.max(inside[k - nx], inside[k + nx])) { ridge[k] = 1; any = true; }
    }
    if (!any) continue;
    const near = distanceTo(ridge, nx, ny);
    for (let k = 0; k < n; k++) if (near[k] * s <= THIN && near[k] < ridges[k]) { ridges[k] = near[k]; claim[k] = c; }
  }
  for (let k = 0; k < n; k++) if (claim[k] !== NOBODY) whose[k] = claim[k];

  // Rounds off the pixels, not the corners.
  const round = Math.max(0.45, 0.0118 * soft * width) / s, best = new Float32Array(n), next = new Int16Array(n).fill(NOBODY);
  for (const c of [NOBODY, ...names]) {
    const share = blur(Float32Array.from(whose, (v) => (v === c ? 1 : 0)), nx, ny, round);
    for (let k = 0; k < n; k++) if (share[k] > best[k]) { best[k] = share[k]; next[k] = c; }
  }
  whose = next;

  // Something asked for that got lost grows back around its middle, or right beside it
  // when another small shape already grew there.
  const planted = [], big = 1.75 * THIN;
  const plant = (c) => {
    let sx = 0, sy = 0, count = 0;
    map.labels.forEach((v, k) => { if (v === c) { sx += ((k % map.width) + 0.5) / map.width; sy += (Math.floor(k / map.width) + 0.5) / map.height; count++; } });
    if (!count) return;
    let at = -1, least = Infinity;
    map.labels.forEach((v, k) => { if (v !== c) return; const d = Math.hypot(((k % map.width) + 0.5) / map.width - sx / count, (Math.floor(k / map.width) + 0.5) / map.height - sy / count); if (d < least) { least = d; at = k; } });
    const x0 = (((at % map.width) + 0.5) / map.width) * width, y0 = (1 - (Math.floor(at / map.width) + 0.5) / map.height) * tall;
    let spot = { x: x0, y: y0 };
    const free = ({ x, y }) => planted.every((p) => p.c === c || Math.hypot(p.x - x, p.y - y) > 1.85 * big);
    for (let i = 0; i < 160 && !free(spot); i++) { const far = 0.2 * i, turn = 2.4 * i; spot = { x: x0 + far * Math.cos(turn), y: y0 + far * Math.sin(turn) }; }
    planted.push({ c, ...spot });
    for (let k = 0; k < n; k++) if (Math.hypot(X(k) - spot.x, Y(k) - spot.y) < big) whose[k] = c;
  };
  const roomy = () => {
    const { id, list } = parts(whose, nx, ny), room = new Float32Array(list.length), inside = distanceTo(borders(whose, nx), nx, ny);
    for (let k = 0; k < n; k++) if (inside[k] > room[id[k]]) room[id[k]] = inside[k];
    return { id, list, good: list.map((p, i) => p.name !== NOBODY && p.size * area >= LEAST && room[i] * s > 0.92 * THIN) };
  };
  // What is left of a part once its edges are smooth, one mask for each blob that prints.
  const blobsOf = (id, i) => {
    const mask = maskOf(id, (v) => v === i), edge = edgeOf(mask, nx, ny, s, GAP);
    // Two halves that only touch by a hair come apart here. The smaller one is a blob of its
    // own when a pin fits, and is left out as a crumb when not.
    return islands(maskOf(edge, (v) => v > 0), nx, ny).map(({ size, mask: own }) => ({ size, edge: edge.map((v, k) => (v > 0 && !own[k] ? -v : v)), mask: own })).filter((a, n) => a.size * area >= 0.5 * LEAST && (!n || most(a.edge) > SLIM));
  };
  let now = roomy();
  const there = (c) => now.list.some((p, i) => p.name === c && now.good[i] && (p.size * area > 4 * LEAST || blobsOf(now.id, i).some((a) => most(a.edge) > SLIM)));
  // One that grows can take the last of another, so this goes around until all are there.
  for (let turn = 0, short = true; turn < 4 && short; turn++) {
    short = false;
    for (const c of must) if (!there(c)) { plant(c); now = roomy(); short = true; }
  }
  settle(maskOf(now.id, (p) => now.list[p].name !== NOBODY && !now.good[p]), 4);
  // Pinholes in the art close. Real holes, like the one in a ring, stay open.
  const gaps = parts(whose, nx, ny), room = distanceTo(borders(whose, nx), nx, ny), open = new Float32Array(gaps.list.length);
  for (let k = 0; k < n; k++) open[gaps.id[k]] = Math.max(open[gaps.id[k]], room[k]);
  settle(maskOf(gaps.id, (p) => gaps.list[p].name === NOBODY && !gaps.list[p].rim && (gaps.list[p].size * area < 40 || open[p] * s < 2.4)), 1e6);

  const { id, list } = parts(whose, nx, ny), areas = [];
  list.forEach((p, i) => {
    if (p.name === NOBODY || p.size * area < 0.8 * LEAST) return;
    for (const one of blobsOf(id, i)) areas.push({ color: p.name, ...one });
  });
  if (!areas.length) return null;
  areas.sort((a, b) => a.color - b.color || b.size - a.size);

  const body = new Uint8Array(n);
  for (const a of areas) for (let k = 0; k < n; k++) if (a.mask[k]) body[k] = 1;
  const grown = depth(body, nx, ny);                       // the gaps between neighbors belong to it too
  for (let k = 0; k < n; k++) if (grown[k] * s > -0.7) body[k] = 1;
  const centers = areas.map((a) => a.edge.reduce((best, v, k) => (v > a.edge[best] ? k : best), 0)), necks = tie(body, nx, ny, s, centers);
  return { nx, ny, spacing: s, x0: -PAD, y0: -PAD, width, tall, areas, necks, edge: edgeOf(body, nx, ny, s, 0), lost: asked.filter((c) => !areas.some((a) => a.color === c)) };
}

// Cells right beside another owner.
function borders(whose, nx) {
  const out = new Uint8Array(whose.length);
  for (let k = 0; k < out.length; k++) {
    const v = whose[k], i = k % nx;
    if ((i && whose[k - 1] !== v) || (i < nx - 1 && whose[k + 1] !== v) || (k >= nx && whose[k - nx] !== v) || (k + nx < out.length && whose[k + nx] !== v)) out[k] = 1;
  }
  return out;
}

// Ties shapes that float apart, or hang on by a hair, to the rest with strips, nearest
// first. They end up in the plate or tray behind the blobs, not in the blobs.
function tie(body, nx, ny, s, centers) {
  let count = 0;
  for (let turn = 0; turn < 60; turn++) {
    const core = maskOf(depth(body, nx, ny), (d) => d * s > HOLD);
    for (const k of centers) core[k] = 1;
    const { id, list } = parts(core, nx, ny), solid = list.map((p, i) => ({ ...p, i })).filter((p) => p.name === 1).sort((a, b) => b.size - a.size);
    if (solid.length < 2) break;
    const main = solid[0].i, { from, far } = nearestTo(maskOf(id, (v) => v === main), nx, ny);
    let a = -1;
    for (let k = 0; k < core.length; k++) if (core[k] && id[k] !== main && (a < 0 || far[k] < far[a])) a = k;
    const b = from[a], [x0, y0, x1, y1] = [a % nx, Math.floor(a / nx), b % nx, Math.floor(b / nx)], more = NECK / s, l2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1;
    for (let j = Math.max(0, Math.floor(Math.min(y0, y1) - more)); j <= Math.min(ny - 1, Math.ceil(Math.max(y0, y1) + more)); j++) {
      for (let i = Math.max(0, Math.floor(Math.min(x0, x1) - more)); i <= Math.min(nx - 1, Math.ceil(Math.max(x0, x1) + more)); i++) {
        const t = Math.min(1, Math.max(0, ((i - x0) * (x1 - x0) + (j - y0) * (y1 - y0)) / l2));
        if (Math.hypot(i - x0 - t * (x1 - x0), j - y0 - t * (y1 - y0)) <= more) body[j * nx + i] = 1;
      }
    }
    count++;
  }
  return count;
}

const edgeOf = (mask, nx, ny, s, less) => blur(depth(mask, nx, ny), nx, ny, Math.min(1.3, 0.55 / s)).map((d) => d * s - less);

// The middle of the biggest circle that fits, then the next ones at least `apart` mm away.
export function roomiest({ nx, ny, spacing: s, x0, y0 }, edge, count, apart, least) {
  const out = [];
  for (let turn = 0; turn < count; turn++) {
    let best = -1, top = least;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (edge[k] > top && out.every((p) => Math.hypot(p.x - x0 - i * s, p.y - y0 - j * s) >= apart)) { top = edge[k]; best = k; }
      }
    }
    if (best < 0) break;
    out.push({ x: x0 + (best % nx) * s, y: y0 + Math.floor(best / nx) * s, room: top });
  }
  return out;
}
