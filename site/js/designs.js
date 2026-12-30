// The four things you can print from one scan.
//
//   stamps   a sheet of postage stamps. The left half is the art, the right half
//            its photo. They snap apart, and the answer is on the back.
//   cards    paint cards, one for each spot: the art on top, its photo below.
//   panel    all the patterns side by side as one square.
//   numbers  every number of the scan: spots down, colors of light across. The
//            art is above each diagonal, the photo below.

import { Problem } from './bands.js';
import { bolder } from './pattern.js';
import { plasticFor } from './spools.js';

export const SIDE = 203.2;          // 8 inches
export const CELL = SIDE / 4;
export const BASE = 1.0, FLOOR = 0.4, STEP = 0.6;
export const TALL = BASE + FLOOR + 3 * STEP;
const LETTER = 0.6;
export const STAMP_ART = 39, STAMP_TOP = 4.4;
export const HOLES = 12, HOLE = 2.3;
const TEAR = 0.4;                   // plastic left along a tear line
export const CARD = { w: 48, h: 101, art: 40, top: 3.4, gap: 1 };

export const DESIGNS = {
  stamps: { name: 'Stamp sheet', what: 'Stamps that snap apart. Art on the left, its photo on the right, the answer on the back.' },
  cards: { name: 'Paint cards', what: 'One card for each color, like the ones at the paint store. Art on top, its photo below.' },
  panel: { name: 'Panel', what: 'Every pattern side by side in one square, ready to hang.' },
  numbers: { name: 'All the numbers', what: 'One square for every number in the scan. Art above each diagonal, photo below.' },
};

export const PRINTERS = {
  four: { name: 'Four filaments at once (Snapmaker U1)', slots: 4, bed: [270, 270] },
  one: { name: 'One filament at a time (Prusa MK4 and most others)', slots: 1, bed: [250, 210] },
};

// Where each pattern goes: spots in reading order, two to a row, and the photo
// half as a mirror image of the art half.
export function tiles(scan, spools) {
  const out = [];
  scan.spots.forEach((spot, i) => {
    const row = Math.floor(i / 2), col = i % 2, turns = (row + col) % 2;
    for (const side of ['art', 'photo']) {
      const reading = scan[side][spot];
      out.push({ spot, side, row, col: side === 'art' ? col : 3 - col, turns, reading, shares: bolder(reading), spool: spools[spot] });
    }
  });
  return out;
}

const colorsOf = (list, base) => [...new Map(list.map((t) => [t.spool.id, t.spool])).values()].filter((s) => s.id !== base.id);

// Splits a design into prints that each fit the printer's bed and filaments.
// No shapes are made here, so it is quick enough to run on every click.
export function plan({ design, scan, spools, base, title, printer = 'four', loose = false }) {
  if (!DESIGNS[design]) throw new Problem(`There is no design called ${design}.`);
  const { slots, bed } = PRINTERS[printer];
  const all = tiles(scan, spools), rows = Math.ceil(scan.spots.length / 2);
  const plates = [];
  const single = slots === 1;
  if (single && (design === 'panel' || design === 'numbers')) {
    throw new Problem(`${DESIGNS[design].name} mixes colors in every row, so it needs a printer that holds several filaments. Paint cards and loose stamps work on yours.`);
  }
  const add = (plate) => plates.push({ design, base, title, loose, single, ...plate, colors: plate.colors ?? colorsOf(plate.tiles, base) });

  if (design === 'cards' || (design === 'stamps' && (loose || single))) {
    const card = design === 'cards';
    const w = (card ? CARD.w : CELL) + 3, h = (card ? CARD.h : CELL) + 3;
    // Leave a strip for the color change tower when there is one.
    const across = Math.floor((bed[0] - 4) / w), down = Math.floor((bed[1] - (single ? 2 : 42)) / h);
    const room = across * down;
    const items = card
      ? scan.spots.map((s) => all.filter((t) => t.spot === s))
      : all.map((t) => [t]);
    const most = single ? 1 : slots - 1;
    let now = [], held = new Set();
    // Keep each color together, so there are as few prints as possible.
    const bySpool = [...items].sort((a, b) => a[0].spool.id.localeCompare(b[0].spool.id) || a[0].spot - b[0].spot);
    const flush = () => { if (now.length) add({ tiles: now.flat(), items: now, across, w, h }); now = []; held = new Set(); };
    for (const item of bySpool) {
      const id = item[0].spool.id, isNew = id !== base.id && !held.has(id);
      if (now.length >= room || (isNew && held.size >= most) || (single && now.length && now[0][0].spool.id !== id)) flush();
      now.push(item);
      if (id !== base.id) held.add(id);
    }
    flush();
  } else {
    // Whole rows. Start a new print when the next row needs too many colors.
    let from = 0;
    const inRows = (a, b) => (design === 'numbers' ? all.filter((t) => t.spot >= 0 && scan.spots.indexOf(t.spot) >= a && scan.spots.indexOf(t.spot) < b) : all.filter((t) => t.row >= a && t.row < b));
    const total = design === 'numbers' ? scan.spots.length : rows;
    for (let to = 1; to <= total; to++) {
      if (to < total && colorsOf(inRows(from, to + 1), base).length <= slots - 1) continue;
      add({ tiles: inRows(from, to), from, to });
      from = to;
    }
  }
  plates.forEach((p, i) => {
    p.number = i + 1;
    p.file = plates.length === 1 ? design : `${design}-${i + 1}-of-${plates.length}`;
    p.load = [p.base, ...p.colors];
  });
  return plates;
}

// ------------------------------------------------------------ solid shapes

// The answer and the eight numbers as bars, sunk into the back of a pattern.
function backOf(S, tile, x, y) {
  const cuts = [
    S.sunk(S.word(tile.side === 'art' ? 'THE ART' : 'ITS PHOTO', 4.6, 33), x, y + 11, LETTER - 0.2),
    S.sunk(S.word(`No. ${tile.spot}`, 4), x, y + 3.5, LETTER - 0.2),
  ];
  const tall = 14 / Math.max(...tile.reading);
  tile.reading.forEach((r, i) => cuts.push(S.box(2.8, Math.max(0.5, r * tall), 0.5, x + 12.6 - i * 4, y - 14.5, -0.1)));
  return cuts;
}

function stamps(S, plate) {
  const { K } = S, cuts = [], color = [], bodies = [];
  const pitch = CELL / HOLES, spots = new Map();
  const dot = (x, y) => spots.set(`${x.toFixed(2)},${y.toFixed(2)}`, [x, y]);
  const stamp = (t, x0, y0) => {
    const x = x0 + CELL / 2, left = x - STAMP_ART / 2;
    const number = S.word(t.spot, 4.6), name = S.word(plate.title.toUpperCase(), 3, STAMP_ART - number.length - 3);
    color.push([t.spool.id, S.relief(t.shares, t.turns, STAMP_ART, BASE, FLOOR, STEP).translate([x, y0 + CELL - STAMP_TOP - STAMP_ART / 2, 0])]);
    if (plate.title) color.push([t.spool.id, S.raised(name, left, y0 + 2.9, BASE, LETTER)]);
    color.push([t.spool.id, S.raised(number, left + STAMP_ART - number.length, y0 + 2.2, BASE, LETTER)]);
    cuts.push(...backOf(S, t, x, y0 + CELL / 2));
    for (let i = 0; i <= HOLES; i++) {
      dot(x0 + i * pitch, y0); dot(x0 + i * pitch, y0 + CELL);
      dot(x0, y0 + i * pitch); dot(x0 + CELL, y0 + i * pitch);
    }
  };
  let size;
  if (plate.items) {
    const down = Math.ceil(plate.items.length / plate.across);
    plate.items.forEach(([t], i) => {
      const x0 = (i % plate.across) * plate.w, y0 = (down - 1 - Math.floor(i / plate.across)) * plate.h;
      bodies.push(S.box(CELL, CELL, BASE, x0, y0));
      stamp(t, x0, y0);
    });
    size = [Math.min(plate.items.length, plate.across) * plate.w, down * plate.h];
  } else {
    const rows = plate.to - plate.from;
    bodies.push(S.box(SIDE, CELL * rows, BASE));
    for (const t of plate.tiles) stamp(t, t.col * CELL, (plate.to - 1 - t.row) * CELL);
    for (let i = 1; i < 4; i++) cuts.push(S.box(1, CELL * rows + 1, BASE, i * CELL - 0.5, -0.5, TEAR));
    for (let j = 1; j < rows; j++) cuts.push(S.box(SIDE + 1, 1, BASE, -0.5, j * CELL - 0.5, TEAR));
    size = [SIDE, CELL * rows];
  }
  const hole = K.Manifold.cylinder(BASE + 1, HOLE / 2, HOLE / 2, 20).translate([0, 0, -0.5]);
  for (const [x, y] of spots.values()) cuts.push(hole.translate([x, y, 0]));
  return { base: S.union(bodies).subtract(S.union(cuts)), color, size };
}

function panel(S, plate) {
  const rows = plate.to - plate.from, cuts = [], color = [];
  for (const t of plate.tiles) {
    const x = (t.col + 0.5) * CELL, y = (plate.to - t.row - 0.5) * CELL;
    color.push([t.spool.id, S.relief(t.shares, t.turns, CELL - 1.6, BASE, FLOOR, STEP).translate([x, y, 0])]);
    cuts.push(...backOf(S, t, x, y));
  }
  return { base: S.box(SIDE, CELL * rows, BASE).subtract(S.union(cuts)), color, size: [SIDE, CELL * rows] };
}

function numbers(S, plate) {
  const { CrossSection } = S.K, rows = plate.to - plate.from, cell = SIDE / 8, size = cell - 1.2, s = size / 2;
  const half = {
    art: new CrossSection([[[-s, s], [-s, -s + 0.5], [s - 0.5, s]]]),
    photo: new CrossSection([[[s, -s], [s, s - 0.5], [-s + 0.5, -s]]]),
  };
  const color = [], spots = [...new Set(plate.tiles.map((t) => t.spot))];
  for (const t of plate.tiles) {
    const y = (rows - spots.indexOf(t.spot) - 0.5) * cell;
    t.reading.forEach((share, band) => {
      const x = (band + 0.5) * cell;
      color.push([t.spool.id, half[t.side].extrude(FLOOR).translate([x, y, BASE])]);
      if (share < 0.004) return;            // no light in this band, so no lines
      const wide = Math.max(0.8, Math.min(2.2, 6.8 * share + 0.44));
      const drawn = S.withoutSpecks(S.opened(S.bandLines(band, size, wide), 0.7).intersect(half[t.side]), 0.6).simplify(0.05);
      const tall = FLOOR + STEP * (1 + Math.min(2, Math.floor(share / 0.12)));
      if (!drawn.isEmpty()) color.push([t.spool.id, drawn.extrude(tall).translate([x, y, BASE])]);
    });
  }
  return { base: S.box(SIDE, cell * rows, BASE), color, size: [SIDE, cell * rows] };
}

function cards(S, plate) {
  const { w, h, art, top, gap } = CARD, cuts = [], color = [], bodies = [];
  const outline = S.square(w - 4, h - 4).offset(2, 'Round', 2, 48).translate([w / 2, h / 2])
    .subtract(S.K.CrossSection.circle(2.2, 40).translate([w - 6.5, 6.8]));
  const down = Math.ceil(plate.items.length / plate.across);
  plate.items.forEach((pair, i) => {
    const x0 = (i % plate.across) * plate.w, y0 = (down - 1 - Math.floor(i / plate.across)) * plate.h;
    const left = x0 + (w - art) / 2, id = pair[0].spool.id;
    bodies.push(outline.extrude(BASE).translate([x0, y0, 0]));
    pair.forEach((t, k) => {
      const y = y0 + h - top - art / 2 - k * (art + gap);
      color.push([id, S.relief(t.shares, t.turns, art, BASE, FLOOR, STEP).translate([x0 + w / 2, y, 0])]);
      cuts.push(...backOf(S, t, x0 + w / 2, y));
    });
    color.push([id, S.raised(S.word(pair[0].spool.name, 4.2, art), left, y0 + 9.6, BASE, LETTER)]);
    const line = [plate.title, `no. ${pair[0].spot}`].filter(Boolean).join(', ');
    color.push([id, S.raised(S.word(line, 2.9, art - 8), left, y0 + 3.8, BASE, LETTER)]);
  });
  const size = [Math.min(plate.items.length, plate.across) * plate.w, down * plate.h];
  return { base: S.union(bodies).subtract(S.union(cuts)), color, size };
}

// One print as solid parts: [{ name, slot, color, solid }]. Slot 1 is the base.
export function build(S, plate) {
  const { base, color, size } = { stamps, panel, numbers, cards }[plate.design](S, plate);
  const parts = [{ name: `Base, ${plate.base.name}`, slot: 1, color: plate.base.hex, solid: base }];
  for (const spool of new Set(plate.tiles.map((t) => t.spool))) {
    const slot = plate.load.findIndex((s) => s.id === spool.id) + 1;
    parts.push({ name: plasticFor(spool), slot, color: spool.hex, solid: S.union(color.filter(([id]) => id === spool.id).map(([, s]) => s)) });
  }
  return { parts, size };
}
