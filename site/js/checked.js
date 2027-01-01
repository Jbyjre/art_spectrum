// A saved project can be old, cut off, or changed by hand. Only the parts that
// make sense get in, and the rest is left out.

import { PRINTERS } from './plates.js';
import { newId } from './readings.js';
import { LIMITS, PATTERNS, SHAPES, START } from './sculpture.js';
import { ROOM, unpack } from './shapemap.js';
import { unpackTile } from './tiles.js';

const number = Number.isFinite, list = (v) => (Array.isArray(v) ? v : []), words = (v, most) => (typeof v === 'string' ? v.slice(0, most) : '');
const near = (v) => number(v) && Math.abs(v) < 20;
const between = (v, [low, high], other) => (number(v) ? Math.min(high, Math.max(low, v)) : other);
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(near);
const numbers = (v, long) => Array.isArray(v) && v.length === long && v.every(number);
const taps = (v) => list(v).filter((t) => near(t?.x) && near(t?.y)).map(({ x, y }) => ({ x, y }));

export const steady = (v) => (number(v) && v > 0 && v < 0.1 ? v : null);

const MARKS = {
  slide: (m) => point(m.from) && point(m.to) && numbers(m.dips, m.dips?.length) && m.dips.length > 1 && numbers(m.light, 8) && number(m.swing),
  rubbing: (m) => point(m.from) && point(m.to) && m.size > 1 && numbers(m.dips, m.size * m.size),
  paint: (m) => number(m.r) && list(m.points).length > 0 && m.points.every(point),
};

export function checkedWork({ smooth, outs, ...work }) {
  const { left, top, right, bottom } = work.crop || {}, crop = [left, top, right, bottom].every((v) => v >= 0 && v <= 1) && right - left > 0.05 && bottom - top > 0.05;
  const set = { ...START };
  for (const [key, other] of Object.entries(START)) {
    const v = work.set?.[key];
    if (LIMITS[key]) set[key] = between(v, LIMITS[key], other);
    else if (typeof v === typeof other && typeof v !== 'object') set[key] = v;
  }
  const map = unpack(work.map), most = map ? map.labels.reduce((a, v) => (v === 255 ? a : Math.max(a, v)), -1) : -1, old = !map && list(work.colors).some((c) => taps(c?.taps).length);
  const colors = list(work.colors).slice(0, ROOM).map((c) => {
    const reads = list(c?.reads).filter((r) => numbers(r, 8)), name = words(c?.name, 30);
    return { ...(old ? { taps: taps(c?.taps) } : {}), roll: words(c?.roll, 60) || null, ...(name ? { name } : {}), ...(c?.mine === true ? { mine: true } : {}), ...(reads.length ? { reads } : {}) };
  }).filter((c) => !old || c.taps.length);
  while (!old && colors.length <= most) colors.push({ roll: null });
  const lost = map ? list(work.lost).slice(0, 12).filter((l) => /^#[0-9a-f]{6}$/i.test(l?.hex) && unpack({ width: map.width, height: map.height, runs: l.runs })).map(({ hex, back, runs }) => ({ hex, back: back === true, runs })) : [];
  const mine = unpackTile(work.mine?.tile) ? { name: words(work.mine.name, 40), tile: work.mine.tile, notes: list(work.mine.notes).slice(0, 8).map((v) => words(v, 300)).filter(Boolean) } : null;
  const pattern = Object.hasOwn(PATTERNS, set.pattern) && (set.pattern !== 'mine' || mine) ? set.pattern : START.pattern;
  const ring = list(work.ring).filter((t) => near(t?.x) && near(t?.y)).slice(0, 500).map(({ x, y }) => ({ x, y }));
  return {
    ...work, piece: words(work.piece, 60) || newId(), set: { ...set, shape: Object.hasOwn(SHAPES, set.shape) ? set.shape : START.shape, pattern, title: words(set.title, 18), pin: { ...START.pin, diameter: work.set?.pin?.diameter === 1.75 ? 1.75 : 4 } },
    title: words(work.title, 60), photo: /^data:image\//.test(work.photo) ? work.photo : null, crop: crop ? { left, top, right, bottom } : { left: 0, top: 0, right: 1, bottom: 1 },
    found: words(work.found, 20000), how: ['piece', 'whole'].includes(work.how) ? work.how : '', kept: ['piece', 'whole', 'ring'].includes(work.kept) ? work.kept : '', sure: work.sure !== false, near: work.near === true, ring: ring.length > 2 ? ring : null,
    ...(old ? { smooth: between(smooth, [0, 8], 2), outs: taps(outs) } : {}),
    map: map ? { width: map.width, height: map.height, runs: work.map.runs } : null, colors: map || old ? colors : [], lost,
    marks: list(work.marks).filter((m) => Object.hasOwn(MARKS, m?.kind) && MARKS[m.kind](m)).map((m) => (m.rough && !numbers(m.rough, m.dips?.length) ? { ...m, rough: undefined } : m)),
    hand: steady(work.hand), mine,
    paper: Object.fromEntries(['white', 'black'].map((k) => [k, numbers(work.paper?.[k], 8) ? work.paper[k] : null])),
    printer: Object.hasOwn(PRINTERS, work.printer) ? work.printer : 'u1', baseRoll: words(work.baseRoll, 60) || 'black', oneColor: work.oneColor === true, example: work.example === true,
  };
}

export const checkedRolls = (rolls) => list(rolls).filter((r) => /^mine-/.test(r?.id) && /^#[0-9a-f]{6}$/i.test(r.hex) && typeof r.name === 'string' && r.name && numbers(r.light, 8)).map((r) => ({ id: r.id, brand: '', name: words(r.name, 40), hex: r.hex, light: r.light, read: r.read === true }));
