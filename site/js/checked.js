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
const picture = (v) => (typeof v === 'string' && /^data:image\//.test(v) ? v : null);
const taps = (v) => list(v).filter((t) => near(t?.x) && near(t?.y)).map(({ x, y }) => ({ x, y }));

export const VIEWS = 60;         // other photos of one piece
export const steady = (v) => (number(v) && v > 0 && v < 0.1 ? v : null);

const MARKS = {
  slide: (m) => point(m.from) && point(m.to) && numbers(m.dips, m.dips?.length) && m.dips.length > 1 && numbers(m.light, 8) && number(m.swing),
  rubbing: (m) => point(m.from) && point(m.to) && m.size > 1 && numbers(m.dips, m.size * m.size),
  paint: (m) => number(m.r) && list(m.points).length > 0 && m.points.every(point),
};

// What belongs to one photo. Projects from before have taps and no map yet.
function checkedView({ smooth, outs, ...view }) {
  const { left, top, right, bottom } = view.crop || {}, crop = [left, top, right, bottom].every((v) => v >= 0 && v <= 1) && right - left > 0.05 && bottom - top > 0.05;
  const map = unpack(view.map), most = map ? map.labels.reduce((a, v) => (v === 255 ? a : Math.max(a, v)), -1) : -1, old = !map && list(view.colors).some((c) => taps(c?.taps).length);
  const colors = list(view.colors).slice(0, ROOM).map((c) => {
    const reads = list(c?.reads).filter((r) => numbers(r, 8)), name = words(c?.name, 30);
    return { ...(old ? { taps: taps(c?.taps) } : {}), roll: words(c?.roll, 60) || null, ...(name ? { name } : {}), ...(c?.mine === true ? { mine: true } : {}), ...(reads.length ? { reads } : {}) };
  }).filter((c) => !old || c.taps.length);
  while (!old && colors.length <= most) colors.push({ roll: null });
  const lost = map ? list(view.lost).slice(0, 12).filter((l) => /^#[0-9a-f]{6}$/i.test(l?.hex) && unpack({ width: map.width, height: map.height, runs: l.runs })).map(({ hex, back, runs }) => ({ hex, back: back === true, runs })) : [];
  const ring = list(view.ring).filter((t) => near(t?.x) && near(t?.y)).slice(0, 500).map(({ x, y }) => ({ x, y }));
  return {
    piece: words(view.piece, 60) || newId(), photo: picture(view.photo), thumb: picture(view.thumb) || '', stamp: words(view.stamp, 80), crop: crop ? { left, top, right, bottom } : { left: 0, top: 0, right: 1, bottom: 1 },
    found: words(view.found, 20000), how: ['piece', 'whole'].includes(view.how) ? view.how : '', kept: ['piece', 'whole', 'ring'].includes(view.kept) ? view.kept : '', sure: view.sure !== false, near: view.near === true, ring: ring.length > 2 ? ring : null, advice: words(view.advice, 400), hint: words(view.hint, 400), example: view.example === true,
    ...(old ? { smooth: between(smooth, [0, 8], 2), outs: taps(outs) } : {}),
    map: map ? { width: map.width, height: map.height, runs: view.map.runs } : null, colors: map || old ? colors : [], lost,
    looks: list(view.looks).slice(0, ROOM).filter((l) => /^#[0-9a-f]{6}$/i.test(l?.hex) && number(l.share)).map(({ hex, share }) => ({ hex, share })), helped: view.helped === true,
    marks: list(view.marks).filter((m) => Object.hasOwn(MARKS, m?.kind) && MARKS[m.kind](m)).map((m) => (m.rough && !numbers(m.rough, m.dips?.length) ? { ...m, rough: undefined } : m)),
  };
}

export function checkedWork({ smooth, outs, ...work }) {
  const set = { ...START };
  for (const [key, other] of Object.entries(START)) {
    const v = work.set?.[key];
    if (LIMITS[key]) set[key] = between(v, LIMITS[key], other);
    else if (typeof v === typeof other && typeof v !== 'object') set[key] = v;
  }
  const mine = unpackTile(work.mine?.tile) ? { name: words(work.mine.name, 40), tile: work.mine.tile, notes: list(work.mine.notes).slice(0, 8).map((v) => words(v, 300)).filter(Boolean) } : null;
  const pattern = Object.hasOwn(PATTERNS, set.pattern) && (set.pattern !== 'mine' || mine) ? set.pattern : START.pattern;
  // Two photos of one piece can't be the same one, or the page couldn't tell them apart.
  const first = checkedView({ smooth, outs, ...work }), used = new Set([first.piece]);
  const views = list(work.views).slice(0, VIEWS).filter((v) => v && typeof v === 'object' && picture(v.photo)).map((v) => { const { smooth: _, outs: __, ...view } = checkedView(v); return used.has(view.piece) ? { ...view, piece: newId() } : view; }).filter((v) => used.add(v.piece));
  return {
    ...work, ...first, views, set: { ...set, shape: Object.hasOwn(SHAPES, set.shape) ? set.shape : START.shape, pattern, title: words(set.title, 18), pin: { ...START.pin, diameter: work.set?.pin?.diameter === 1.75 ? 1.75 : 4 } },
    title: words(work.title, 60), picked: ['page', 'hand'].includes(work.picked) ? work.picked : '', hand: steady(work.hand), mine,
    paper: Object.fromEntries(['white', 'black'].map((k) => [k, numbers(work.paper?.[k], 8) ? work.paper[k] : null])),
    printer: Object.hasOwn(PRINTERS, work.printer) ? work.printer : 'u1', baseRoll: words(work.baseRoll, 60) || 'black', oneColor: work.oneColor === true,
  };
}

export const checkedRolls = (rolls) => list(rolls).filter((r) => /^mine-/.test(r?.id) && /^#[0-9a-f]{6}$/i.test(r.hex) && typeof r.name === 'string' && r.name && numbers(r.light, 8)).map((r) => ({ id: r.id, brand: '', name: words(r.name, 40), hex: r.hex, light: r.light, read: r.read === true }));
