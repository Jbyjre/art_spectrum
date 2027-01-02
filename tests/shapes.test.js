// Pictures with awkward shapes in them.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Problem } from '../site/js/bands.js';
import { fine, quick, sculpt, START } from '../site/js/sculpture.js';
import { engine, flat, look } from '../site/js/worker.js';
import { mapOf, NONE, SHARES, sound, wasm } from './helpers.js';

const disc = (x, y, cx, cy, r) => Math.hypot(x - cx, 0.75 * (y - cy)) < r;
const river = (x, y, wide) => Math.abs(y - 0.5 - 0.15 * Math.sin(6 * x)) < wide;

// How many colors there are, the picture, and which colors were tapped by hand.
const SHAPES = {
  'one color': [1, (x, y) => (disc(x, y, 0.5, 0.5, 0.35) ? 0 : NONE)],
  'one color from edge to edge': [1, () => 0],
  'thirty colors': [30, (x, y) => Math.floor(y * 5) * 6 + Math.floor(x * 6)],
  'a tiny sun in an empty sky': [2, (x, y) => (y > 0.6 && y < 0.95 && x > 0.1 && x < 0.9 ? 0 : disc(x, y, 0.8, 0.15, 0.015) ? 1 : NONE), [1]],
  'a tiny window in a wall': [2, (x, y) => (disc(x, y, 0.5, 0.4, 0.012) ? 1 : disc(x, y, 0.5, 0.5, 0.35) ? 0 : NONE), [1]],
  'a single tapped dot': [2, (x, y) => (Math.abs(x - 0.7) < 0.0016 && Math.abs(y - 0.1) < 0.0021 ? 1 : y > 0.5 ? 0 : NONE), [1]],
  'a ring with a hole': [1, (x, y) => (disc(x, y, 0.5, 0.5, 0.35) && !disc(x, y, 0.5, 0.5, 0.18) ? 0 : NONE)],
  'a long thin river': [3, (x, y) => (river(x, y, 0.015) ? 2 : y < 0.5 + 0.15 * Math.sin(6 * x) ? 0 : 1), [2]],
  'a cross that touches every edge': [2, (x, y) => (Math.abs(x - 0.5) < 0.12 || Math.abs(y - 0.5) < 0.12 ? 0 : 1)],
  'two shapes far apart': [2, (x, y) => (disc(x, y, 0.15, 0.5, 0.1) ? 0 : disc(x, y, 0.85, 0.5, 0.1) ? 1 : NONE), [0, 1]],
  'five islands': [5, (x, y) => { const i = [[0.12, 0.2], [0.5, 0.15], [0.88, 0.2], [0.3, 0.8], [0.7, 0.8]].findIndex(([a, b]) => disc(x, y, a, b, 0.07)); return i < 0 ? NONE : i; }, [0, 1, 2, 3, 4]],
  'a bridge on two feet': [1, (x, y) => (y < 0.4 || x < 0.2 || x > 0.8 ? 0 : NONE)],
  'a checkerboard': [2, (x, y) => (Math.floor(x * 8) + Math.floor(y * 6)) % 2],
  'thin stripes': [7, (x) => Math.floor(x * 21) % 7],
  'dust': [3, (x, y) => { const r = Math.sin(x * 991 + y * 7717) * 43758; return Math.floor((r - Math.floor(r)) * 3); }],
};
for (const [name, [colors, color, must]] of Object.entries(SHAPES)) {
  test(`${name}: every part is whole and pinned`, async () => {
    const made = await sound(mapOf(color), colors, {}, must);
    assert.ok(made.areas.length >= 1 && made.areas.length <= 70, `${made.areas.length} blobs`);
  });
}

test('more tapped colors than the most blobs: the taps win', async () => {
  const made = await sound(mapOf(SHAPES['five islands'][1]), 5, { blobs: 3 }, [0, 1, 2, 3, 4]);
  assert.equal(made.areas.length, 5);
});

test('a crowd of tiny colors in one corner of a small sculpture stays inside the picture', async () => {
  const many = 16, corner = mapOf((x, y) => { const i = Math.floor((x - 0.02) / 0.03), j = Math.floor((0.99 - y) / 0.04); return i >= 0 && j >= 0 && i < 4 && j < 4 ? i + 4 * j : disc(x, y, 0.55, 0.45, 0.3) ? many : NONE; }), must = Array.from({ length: many + 1 }, (_, i) => i);
  for (const set of [{ shape: 'hills', size: 80 }, { size: 80 }]) {
    const crowd = sculpt(await engine(wasm), corner, must.map(() => SHARES), { ...START, ...set }, quick(80), { must });
    for (const a of crowd.areas) a.mask.forEach((v, k) => { if (!v) return; const x = crowd.frame.x0 + (k % crowd.frame.nx) * crowd.frame.spacing, y = crowd.frame.y0 + Math.floor(k / crowd.frame.nx) * crowd.frame.spacing; assert.ok(x > -6 && y > -6 && x < crowd.frame.width + 6 && y < crowd.frame.tall + 6, `${x.toFixed(1)}, ${y.toFixed(1)} is outside`); });
  }
});

// Eight pairs of circles, each pair joined by a neck one pixel wider than the last. Some count as one shape and some as two.
test('the preview has the same parts, pins and numbers as the print files', async () => {
  const pairs = mapOf((x, y) => {
    const i = Math.floor(x * 2), j = Math.floor(y * 4), u = x * 2 - i, v = y * 4 - j, neck = (i + 2 * j + 1) / 480 / 2;
    return Math.hypot((u - 0.3) / 2, (0.75 * (v - 0.5)) / 4) < 0.07 || Math.hypot((u - 0.7) / 2, (0.75 * (v - 0.5)) / 4) < 0.07 || (Math.abs(u - 0.5) < 0.2 && Math.abs(v - 0.5) / 4 < neck) ? (i + j) % 2 : NONE;
  }, 640, 480);
  for (const [shape, size] of [['puffy', 170], ['puffy', 240], ['hills', 170]]) {
    const set = { ...START, shape, size, laceDepth: 0 }, [page, print] = await Promise.all([quick(size), fine(size)].map(async (spacing) => sculpt(await engine(wasm), pairs, [SHARES, SHARES], set, spacing, { must: [0, 1] })));
    assert.ok(print.areas.length > 8, 'some pairs are two shapes');
    assert.deepEqual(page.parts.map((p) => [p.id, p.color]), print.parts.map((p) => [p.id, p.color]));
    assert.deepEqual([page.pins.count, page.pins.slim, page.pins.long], [print.pins.count, print.pins.slim, print.pins.long]);
    page.parts.forEach((p, i) => { const a = p.solid.volume(), b = print.parts[i].solid.volume(); assert.ok(Math.abs(a - b) < 0.06 * b, `part ${p.id}: ${a.toFixed(0)} and ${b.toFixed(0)} cubic mm`); });
  }
});

test('a picture with nothing big enough, and one that is far too narrow, say what to do', async () => {
  const plan = (map) => ({ map, readings: [SHARES], marks: [], must: [], set: START });
  for (const [map, words] of [[mapOf((x, y) => (disc(x, y, 0.5, 0.5, 0.004) ? 0 : NONE)), /No shape is big enough/], [mapOf(() => 0, 320, 20), /too long and narrow/], [mapOf(() => 0, 60, 900), /too long and narrow/]]) {
    await assert.rejects(async () => look(await engine(wasm), plan(map)), (problem) => problem instanceof Problem && words.test(problem.message));
  }
});

test('the flat outlines of a finished sculpture are there right away, and a change brings new ones', async () => {
  const plan = { map: mapOf(SHAPES['a ring with a hole'][1]), readings: [SHARES], marks: [], must: [0], set: { ...START, size: 110 }, mine: null, kind: 'svg', hexes: ['#d9483b'] };
  const fresh = flat(await engine(wasm), plan).words;
  look(await engine(wasm), { ...plan, set: { ...plan.set, size: 120 }, sharp: true });
  assert.notEqual(flat(null, { ...plan, set: { ...plan.set, size: 120 } }).words, fresh);      // without the 3D library it can only remember
  look(await engine(wasm), { ...plan, sharp: true });
  assert.equal(flat(null, plan).words, fresh);
  assert.throws(() => flat(null, { ...plan, set: { ...plan.set, size: 111 } }));
});
