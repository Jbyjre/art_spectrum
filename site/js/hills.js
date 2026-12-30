// Soft hills: the picture laid down as a floor plan, low in front and tall in
// back, standing in a shallow tray.

import { layOut, roomiest } from './areas.js';
import { blobTop, numberTall, pinsAndNumber, wallLace } from './blobs.js';
import { blur } from './grid.js';
import { skin } from './skin.js';
import { post, solidFrom, stampBelow, word } from './solids.js';

const SQUASH = 0.74;            // depth of the floor plan against the photo's height
const FLOOR = 4.2, RIM = 3, WALL = 3.2;
const PIN_DEPTH = 5, PIN_IN_TRAY = 3.4;
const UP = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function hills(K, map, readings, set, spacing) {
  let width = set.size, deep = (SQUASH * set.size * map.height) / map.width;
  if (deep > 0.93 * set.size) { width *= (0.93 * set.size) / deep; deep = 0.93 * set.size; }
  const frame = layOut(map, readings.map((r) => r[r.length >> 1]), { width, tall: deep, round: 0.042 * set.soft, spacing });
  if (!frame) return null;
  const { nx, ny, y0, edge, areas } = frame, s = frame.spacing, inside = edge.map((e) => (e > 0 ? 1 : 0));
  const low = 0.105 * set.size, high = 0.61 * set.size * set.rise;

  // The ground climbs from front to back, smoothed so tops lean gently.
  const sum = blur(inside, nx, ny, 6 / s), climb = blur(inside.map((v, k) => v * Math.min(1, Math.max(0, (y0 + Math.floor(k / nx) * s) / deep))), nx, ny, 6 / s).map((v, k) => v / Math.max(sum[k], 1e-3));

  const parts = [], pins = [], numbers = [], move = [-width / 2, -deep / 2, FLOOR];
  areas.forEach((area, i) => {
    const touches = readings[area.color];
    const round = blobTop(frame, area, touches, { puff: set.puff, most: 0.147 * width, laceSize: set.laceSize, laceDepth: set.laceDepth });
    let rows = 0, cells = 0;
    area.mask.forEach((v, k) => { if (v) { cells++; rows += y0 + Math.floor(k / nx) * s; } });
    const place = rows / cells / deep;
    const rim = climb.map((f) => Math.max(10, low + (high - low) * (0.72 * place + 0.28 * f) - 0.04 * set.size));
    const top = round.top.map((u, k) => u + rim[k]);
    let solid = solidFrom(K, skin(frame, area.edge, top, rim, set.laceDepth ? wallLace(round, 0.38 * set.laceDepth) : null));
    const spots = pinsAndNumber(frame, area, set.pin);
    if (spots.pins.length) solid = solid.subtract(K.Manifold.union(spots.pins.map((p) => post(K, p.x, p.y, -1, PIN_DEPTH + 1, (set.pin.diameter + set.fit) / 2))));
    pins.push(...spots.pins);
    if (spots.number) {
      const mark = { section: word(K, String(i + 1), numberTall(spots.number.room)).section, x: spots.number.x, y: spots.number.y };
      numbers.push(mark);
      solid = stampBelow(solid, [mark]);
    }
    const [center] = roomiest(frame, area.edge, 1, 0, 0);
    parts.push({ id: `${i + 1}`, color: area.color, side: '', label: center, solid, turn: UP, move, pull: [(1.1 * (center.x - width / 2)) / width, (1.1 * (center.y - deep / 2)) / deep, 0.25] });
  });
  parts.push({ id: 'tray', color: -1, solid: trayFor(K, frame, pins, numbers, set), turn: UP, move: [-width / 2, -deep / 2, 0], pull: [0, 0, -0.6] });
  return { parts, areas, frame, pins: { count: pins.length, long: PIN_DEPTH + PIN_IN_TRAY - 0.4 }, slot: null };
}

function trayFor(K, frame, pins, numbers, set) {
  const level = (h) => new Float32Array(frame.edge.length).fill(h), smooth = blur(frame.edge, frame.nx, frame.ny, 1.5 / frame.spacing);
  const outer = solidFrom(K, skin(frame, smooth.map((e) => e + WALL + set.fit), level(FLOOR + RIM), level(FLOOR + RIM)));
  const inner = solidFrom(K, skin(frame, frame.edge.map((e) => e + set.fit), level(RIM + 1), level(RIM + 1))).translate([0, 0, FLOOR]);
  const cuts = [inner, ...pins.map((p) => post(K, p.x, p.y, FLOOR - PIN_IN_TRAY, FLOOR, (set.pin.diameter + set.fit) / 2)),
    ...numbers.map((n) => n.section.translate([n.x, n.y]).extrude(2).translate([0, 0, FLOOR - 0.6]))];
  return outer.subtract(K.Manifold.union(cuts));
}
