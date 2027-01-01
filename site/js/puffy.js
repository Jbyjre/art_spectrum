// Puffy blobs: round halves pinned to the front and back of a thin standing plate.

import { layOut, roomiest } from './areas.js';
import { blobTop, numberTall, PIN_DEPTH, pinsAndNumber, wallLace } from './blobs.js';
import { dipsFor, owner } from './marks.js';
import { skin } from './skin.js';
import { box, hollow, oval, post, solidFrom, stampBelow, whole, word } from './solids.js';

const PLATE = 3.2, HALF = PLATE / 2;
const SIDE = 3.6;               // mm of upright edge under each round top
const BASE_TALL = 13, SLOT_FLOOR = 2.6;

// Picture x, y and height become across, up and towards you (or away).
const FRONT = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
const BACK = [[-1, 0, 0], [0, 0, 1], [0, 1, 0]];

export function puffy(K, map, readings, set, spacing, { marks, must, hint, tiles, grid }) {
  let width = set.size, tall = (set.size * map.height) / map.width;
  if (tall > 1.03 * set.size) { width *= (1.03 * set.size) / tall; tall = 1.03 * set.size; }
  const frame = layOut(map, { width, tall, soft: set.soft, spacing, grid, must });
  if (!frame) return null;
  const { nx, ny, x0, y0, areas, edge } = frame, s = frame.spacing;
  const X = (k) => x0 + (k % nx) * s, Y = (k) => y0 + Math.floor(k / nx) * s;

  // Where the lowest blob ends, which is mostly between two grid points.
  const lowest = areas.reduce((low, { edge: e, mask }) => {
    const first = mask.indexOf(1);
    for (let k = first; k < first - (first % nx) + nx; k++) if (e[k] > 0) low = Math.min(low, Y(k) - (s * e[k]) / (e[k] - e[k - nx]));
    return low;
  }, Infinity);
  const lift = BASE_TALL + 0.6 - lowest, middle = width / 2;
  const parts = [], pins = [], numbers = [], owners = marks.map((m) => (m.kind === 'paint' ? null : owner(frame, areas, m)));
  let reach = 0, weight = 0, pullX = 0;
  areas.forEach((area, i) => {
    const spots = pinsAndNumber(area.drawn, set.pin);
    const round = blobTop(frame, area, readings[area.color], { ...set, tile: tiles[area.color], most: 0.176 * width, pins: spots.pins, dip: dipsFor(frame, area, marks.filter((_, m) => owners[m] === i), marks.filter((m) => m.kind === 'paint')) });
    area.blob = round;
    spots.pins.forEach((p) => pins.push(p));
    if (spots.number) numbers.push({ text: String(i + 1), ...spots.number });
    const [center] = roomiest(frame, area.edge, 1, 0, 0);
    const make = (side) => {
      const wall = SIDE + side, laced = wall > 12 && (round.tile ? set.tileDepth : set.laceDepth) > 0, made = round.carved(() => wall, { laced }), rim = new Float32Array(made.surface.length).fill(wall);
      area.carved ||= made;
      made.tops.forEach((h, k) => { if (area.edge[k] > 0) { weight += h; pullX += h * X(k); } });
      return drill(K, hollow(K, solidFrom(K, skin(frame, area.edge, hint ? made.seen : made.surface, rim, laced ? wallLace(round) : null)), frame, hint ? [] : made.rooms), spots, set, `${i + 1}`);
    };
    const step = set.step * Math.max(0, 1 - center.y / tall), front = make(step);
    area.face = (dip) => { const wall = SIDE + step; return skin(frame, area.edge, round.carved(() => wall, { low: dip }).seen, new Float32Array(area.edge.length).fill(wall)); };
    reach = Math.max(reach, front.boundingBox().max[2]);
    parts.push({ id: `${i + 1}F`, blob: i, color: area.color, side: 'front', label: center, solid: front, turn: FRONT, move: [-middle, -HALF, lift], pull: [0, -1, 0] });
    if (set.backs) parts.push({ id: `${i + 1}B`, blob: i, color: area.color, side: 'back', solid: (step ? make(0) : front).mirror([1, 0, 0]), turn: BACK, move: [-middle, HALF, lift], pull: [0, 1, 0] });
  });
  if (!set.backs) parts.forEach((p) => { p.id = p.id.slice(0, -1); p.side = ''; });

  const foot = footOf(edge, lowest, { nx, X, Y }), tab = Math.min(40, Math.max(26, 0.24 * set.size));
  const plate = plateFor(K, frame, { foot, tab, bottom: SLOT_FLOOR + 0.4 - lift, X, Y, pins, numbers, set });
  parts.push({ id: 'plate', color: -1, solid: plate, turn: FRONT, move: [-middle, HALF, lift], pull: [0, 0, 0] });

  // The base reaches well past the middle of the weight on both sides, so an
  // uneven piece doesn't tip over.
  const heavy = pullX / weight, hold = 0.2 * set.size, ends = [Math.min(foot.x - tab / 2 - 8, heavy - hold), Math.max(foot.x + tab / 2 + 8, heavy + hold)];
  const back = set.backs ? reach : 0.65 * reach, under = (ends[0] + ends[1]) / 2;
  parts.push({ id: 'base', color: -1, solid: baseFor(K, { slot: foot.x - under, least: Math.max(ends[1] - ends[0], 0.84 * foot.wide), tab, front: HALF + reach + 4, back: HALF + back + 4, set }), turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], move: [under - middle, 0, 0], pull: [0, 0, -0.6] });
  return {
    parts, areas, frame,
    pins: { count: pins.filter((p) => p.wide > 2).length, slim: pins.filter((p) => p.wide < 2).length, long: (set.backs ? 2 * PIN_DEPTH : PIN_DEPTH) + PLATE - 0.4 },
    slot: { wide: tab + 0.5, thick: PLATE + 2 * set.fit, deep: BASE_TALL - SLOT_FLOOR },
  };
}

function drill(K, solid, { pins, number }, set, text) {
  const holes = pins.map((p) => post(K, p.x, p.y, -1, PIN_DEPTH + 1, (p.wide + set.fit) / 2));
  const out = holes.length ? solid.subtract(K.Manifold.union(holes)) : solid;
  if (out !== solid) solid.delete();
  return number ? stampBelow(out, [{ section: word(K, text, numberTall(number.room)).section, x: number.x, y: number.y }]) : out;
}

// Where the sculpture touches down: the middle and width of its lowest few mm.
function footOf(edge, lowest, { nx, X, Y }) {
  let left = Infinity, right = -Infinity;
  const under = new Float32Array(nx).fill(Infinity);
  for (let k = 0; k < edge.length; k++) {
    if (edge[k] <= 0) continue;
    under[k % nx] = Math.min(under[k % nx], Y(k));
    if (Y(k) < lowest + 7) { left = Math.min(left, X(k)); right = Math.max(right, X(k)); }
  }
  // Between two feet with nothing above, the plate goes as high as beside it.
  for (const way of [under, under.toReversed()]) {
    let last = Infinity;
    const near = way.map((v) => { if (v < Infinity) last = v; return last; });
    if (way !== under) near.reverse();
    near.forEach((v, i) => { if (under[i] === Infinity) under[i] = v; });
  }
  return { x: (left + right) / 2, wide: right - left, under };
}

function plateFor(K, frame, { foot, tab, bottom, X, Y, pins, numbers, set }) {
  const shape = frame.edge.map((e, k) => Math.max(e - 2, Math.min(tab / 2 - Math.abs(X(k) - foot.x), Y(k) - bottom, foot.under[k % frame.nx] + 6 - Y(k))));
  // Around a pin close to the edge the plate comes further out, so the hole stays closed. It still hides behind the blob.
  for (const p of pins) {
    const round = (p.wide + set.fit) / 2 + 1.4, { nx, ny, spacing: s } = frame, i = Math.round((p.x - frame.x0) / s), j = Math.round((p.y - frame.y0) / s), far = Math.ceil(round / s) + 2;
    for (let b = Math.max(1, j - far); b < Math.min(ny - 1, j + far); b++) for (let a = Math.max(1, i - far); a < Math.min(nx - 1, i + far); a++) { const k = b * nx + a; shape[k] = Math.max(shape[k], Math.min(frame.edge[k] - 0.5, round - Math.hypot(X(k) - p.x, Y(k) - p.y))); }
  }
  const flat = new Float32Array(shape.length).fill(PLATE);
  let plate = solidFrom(K, skin(frame, shape, flat, flat));
  if (pins.length) plate = plate.subtract(K.Manifold.union(pins.map((p) => post(K, p.x, p.y, -1, PLATE + 2, (p.wide + set.fit) / 2))));
  const words = numbers.map((n) => ({ section: word(K, n.text, numberTall(n.room)).section, x: n.x, y: n.y }));
  if (words.length) plate = plate.subtract(K.Manifold.union(words.map((w) => w.section.translate([w.x, w.y]).extrude(2).translate([0, 0, PLATE - 0.6]))));
  return whole(set.backs ? stampBelow(plate, words) : plate);
}

function baseFor(K, { slot, least, tab, front, back, set }) {
  const title = set.title ? word(K, set.title, 6) : null, room = title && title.section ? 11 : 0;
  const deep = front + room + back, wide = Math.max(least, title ? title.wide + 34 : 0), y = (back - front - room) / 2;
  const base = K.Manifold.hull([
    oval(K, wide, deep).extrude(BASE_TALL - 1.6),
    oval(K, wide - 3.2, deep - 3.2).extrude(BASE_TALL),
  ]).translate([0, y, 0]).subtract(box(K, tab + 0.5, PLATE + 2 * set.fit, BASE_TALL, slot, 0, SLOT_FLOOR));
  if (!room) return base;
  return base.subtract(title.section.extrude(2).translate([0, -front - 3.5, BASE_TALL - 0.8]));
}
