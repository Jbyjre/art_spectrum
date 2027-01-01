// Soft hills: the picture laid down as a floor plan, low in front and tall in
// back, standing in a shallow tray.

import { layOut, roomiest } from './areas.js';
import { blobTop, numberTall, PIN_DEPTH, pinsAndNumber, wallLace } from './blobs.js';
import { blur } from './grid.js';
import { dipsFor, owner } from './marks.js';
import { skin } from './skin.js';
import { hollow, post, solidFrom, stampBelow, whole, word } from './solids.js';

const SQUASH = 0.74;            // depth of the floor plan against the photo's height
const FLOOR = 4.2, RIM = 3, WALL = 3.2;
const PIN_IN_TRAY = 3.4;
const UP = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function hills(K, map, readings, set, spacing, { marks, must, hint, tiles, grid }) {
  let width = set.size, deep = (SQUASH * set.size * map.height) / map.width;
  if (deep > 0.93 * set.size) { width *= (0.93 * set.size) / deep; deep = 0.93 * set.size; }
  const frame = layOut(map, { width, tall: deep, soft: set.soft, spacing, grid, must });
  if (!frame) return null;
  const { nx, ny, y0, edge, areas } = frame, s = frame.spacing, inside = edge.map((e) => (e > 0 ? 1 : 0));
  const low = 0.105 * set.size, high = 0.61 * set.size * set.rise;

  // The ground climbs from front to back, smoothed so tops lean gently.
  const sum = blur(inside, nx, ny, 6 / s), climb = blur(inside.map((v, k) => v * Math.min(1, Math.max(0, (y0 + Math.floor(k / nx) * s) / deep))), nx, ny, 6 / s).map((v, k) => v / Math.max(sum[k], 1e-3));

  const parts = [], pins = [], numbers = [], move = [-width / 2, -deep / 2, FLOOR], owners = marks.map((m) => (m.kind === 'paint' ? null : owner(frame, areas, m)));
  areas.forEach((area, i) => {
    const spots = pinsAndNumber(area.drawn, set.pin);
    const round = blobTop(frame, area, readings[area.color], { ...set, tile: tiles[area.color], most: 0.147 * width, pins: spots.pins, dip: dipsFor(frame, area, marks.filter((_, m) => owners[m] === i), marks.filter((m) => m.kind === 'paint')) });
    area.blob = round;
    let rows = 0, cells = 0;
    area.mask.forEach((v, k) => { if (v) { cells++; rows += y0 + Math.floor(k / nx) * s; } });
    const place = rows / cells / deep;
    const rim = climb.map((f) => Math.max(10, low + (high - low) * (0.72 * place + 0.28 * f) - 0.04 * set.size));
    const laced = (round.tile ? set.tileDepth : set.laceDepth) > 0;
    area.face = (dip) => skin(frame, area.edge, round.carved((k) => rim[k], { low: dip, laced }).seen, rim);
    const made = round.carved((k) => rim[k], { laced });
    area.carved = made;
    let solid = hollow(K, solidFrom(K, skin(frame, area.edge, hint ? made.seen : made.surface, rim, laced ? wallLace(round) : null)), frame, hint ? [] : made.rooms);
    if (spots.pins.length) solid = solid.subtract(K.Manifold.union(spots.pins.map((p) => post(K, p.x, p.y, -1, PIN_DEPTH + 1, (p.wide + set.fit) / 2))));
    pins.push(...spots.pins);
    if (spots.number) {
      const mark = { section: word(K, String(i + 1), numberTall(spots.number.room)).section, x: spots.number.x, y: spots.number.y };
      numbers.push(mark);
      solid = stampBelow(solid, [mark]);
    }
    const [center] = roomiest(frame, area.edge, 1, 0, 0);
    parts.push({ id: `${i + 1}`, blob: i, color: area.color, side: '', label: center, solid, turn: UP, move, pull: [(1.1 * (center.x - width / 2)) / width, (1.1 * (center.y - deep / 2)) / deep, 0.25] });
  });
  parts.push({ id: 'tray', color: -1, solid: trayFor(K, frame, pins, numbers, set), turn: UP, move: [-width / 2, -deep / 2, 0], pull: [0, 0, -0.6] });
  return { parts, areas, frame, pins: { count: pins.filter((p) => p.wide > 2).length, slim: pins.filter((p) => p.wide < 2).length, long: PIN_DEPTH + PIN_IN_TRAY - 0.4 }, slot: null };
}

function trayFor(K, frame, pins, numbers, set) {
  const level = (h) => new Float32Array(frame.edge.length).fill(h), smooth = blur(frame.edge, frame.nx, frame.ny, 1.5 / frame.spacing);
  const outer = solidFrom(K, skin(frame, smooth.map((e) => e + WALL + set.fit), level(FLOOR + RIM), level(FLOOR + RIM)));
  const inner = solidFrom(K, skin(frame, frame.edge.map((e) => e + set.fit), level(RIM + 1), level(RIM + 1))).translate([0, 0, FLOOR]);
  const cuts = [inner, ...pins.map((p) => post(K, p.x, p.y, FLOOR - PIN_IN_TRAY, FLOOR, (p.wide + set.fit) / 2)),
    ...numbers.map((n) => n.section.translate([n.x, n.y]).extrude(2).translate([0, 0, FLOOR - 0.6]))];
  return whole(outer.subtract(K.Manifold.union(cuts)));
}
