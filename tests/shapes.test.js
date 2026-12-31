// Pictures with awkward shapes in them.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Problem } from '../site/js/bands.js';
import { START } from '../site/js/sculpture.js';
import { engine, look } from '../site/js/worker.js';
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

test('a picture with nothing big enough, and one that is far too narrow, say what to do', async () => {
  const plan = (map) => ({ map, readings: [SHARES], marks: [], must: [], set: START });
  for (const [map, words] of [[mapOf((x, y) => (disc(x, y, 0.5, 0.5, 0.004) ? 0 : NONE)), /No shape is big enough/], [mapOf(() => 0, 320, 20), /too long and narrow/], [mapOf(() => 0, 60, 900), /too long and narrow/]]) {
    await assert.rejects(async () => look(await engine(wasm), plan(map)), (problem) => problem instanceof Problem && words.test(problem.message));
  }
});
