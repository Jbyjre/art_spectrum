// Saved work that got damaged, was changed by hand, or comes from a stranger.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Problem } from '../site/js/bands.js';
import { inCrop } from '../site/js/marks.js';
import { LIMITS } from '../site/js/sculpture.js';
import { pack } from '../site/js/shapemap.js';
import { fresh, freshColor, fromFile, History, loadRolls, toFile } from '../site/js/store.js';
import { look } from '../site/js/worker.js';
import { library, paintingMap, PAINTS, readingsFor } from './helpers.js';

const MAP = pack({ width: 32, height: 24, labels: Uint8Array.from({ length: 32 * 24 }, (_, k) => (k % 32 < 12 ? 0 : k % 32 < 26 ? 1 : 255)) });
const PHOTO = 'data:image/png;base64,AA', dips = Array.from({ length: 64 }, (_, i) => i);
const GOOD = {
  ...fresh(), photo: PHOTO, map: MAP, colors: [freshColor(), { ...freshColor(), name: 'the barn', mine: true }], lost: [{ hex: '#aabbcc', back: false, runs: MAP.runs }], ring: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }], kept: 'ring', paper: { white: [1, 1, 1, 1, 1, 1, 1, 1], black: null },
  marks: [{ kind: 'slide', name: 'red', from: [0.2, 0.3], to: [0.5, 0.3], dips, light: [1, 2, 3, 4, 5, 6, 7, 8], swing: 0.3 }, { kind: 'paint', deep: true, r: 0.05, points: [[0.2, 0.2], [0.3, 0.3]] }, { kind: 'rubbing', name: 'gray', size: 8, dips, at: [0.5, 0.5], from: [0.4, 0.4], to: [0.6, 0.6] }],
};
const ROLL = { id: 'mine-1', brand: '', name: 'Blue', hex: '#0000ff', light: [1, 1, 1, 1, 1, 1, 1, 1], read: false };
const file = (work, more = {}) => JSON.stringify({ ...JSON.parse(toFile(work, { mine: [ROLL] })), ...more });

function withStorage(box, job) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } }, configurable: true, writable: true });
  try { return job(); } finally { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; }
}

test('a good project comes back exactly as it was', () => {
  const { work, rolls } = fromFile(file(GOOD), 'a.json');
  assert.deepEqual(work, GOOD);
  assert.deepEqual(rolls, [ROLL]);
});

test('1000 projects with something broken in them either open safely or say why not', async () => {
  let seed = 3;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const JUNK = [null, 0, -1, 1e30, NaN, '', 'x', '<img src=x onerror=alert(1)>', [], {}, [null], true, [[1]], { x: 'a' }, '__proto__'], K = await library();
  // Goes a random way down and breaks what it finds there.
  const spoil = (node) => {
    const keys = Object.keys(node), key = keys[random(keys.length)];
    if (node[key] && typeof node[key] === 'object' && Object.keys(node[key]).length && random(4)) spoil(node[key]);
    else if (random(4)) node[key] = structuredClone(JUNK[random(JUNK.length)]); else if (Array.isArray(node)) node.splice(key, 1); else delete node[key];
  };
  let opened = 0;
  for (let n = 0; n < 1000; n++) {
    const broken = JSON.parse(file(GOOD));
    for (let i = 0; i <= random(4); i++) spoil(broken);
    let got;
    try { got = fromFile(JSON.stringify(broken), 'b.json'); } catch (problem) { assert.ok(problem instanceof Problem, `${n}: ${problem.stack}`); continue; }
    opened++;
    const { work, rolls, slides } = got;
    assert.ok(Array.isArray(slides) && rolls.every((r) => /^#[0-9a-f]{6}$/i.test(r.hex)));
    assert.deepEqual(fromFile(toFile(work, { mine: rolls }), 'c.json').work, work, 'opening it twice changes nothing');
    for (const [key, [low, high]] of Object.entries(LIMITS)) assert.ok(work.set[key] >= low && work.set[key] <= high, `${key} ${work.set[key]}`);
    inCrop(work.marks, work.crop);
    if (n % 60 === 0) assert.ok(look(K, { map: paintingMap(), readings: readingsFor(PAINTS), marks: inCrop(work.marks, work.crop), set: work.set }).parts.length);
  }
  assert.ok(opened > 500, `${opened} opened`);
});

test('files that are something else are turned away in plain words', () => {
  for (const text of ['', 'hello', '[]', 'null', '7', '{"kind":"art-spectrum"}', '{"kind":"other"}', file(GOOD).slice(0, 400), '\u0000\u0001']) assert.throws(() => fromFile(text, 'x.json'), /x\.json isn't a project/, text.slice(0, 30));
  assert.throws(() => fromFile(file(GOOD, { version: 99 }), 'x.json'), /newer version/);
  assert.throws(() => fromFile(file(GOOD, { photo: 'https://example.com/a.png' }), 'x.json'), /photo in x\.json is damaged/);
});

test('damaged storage starts the page fresh instead of stopping it', () => {
  for (const saved of ['', '{', 'null', '[]', '{"photos":[],"now":"{"}', '{"photos":{},"now":"{}"}', '{"photos":[null],"past":["{",5,null],"next":7,"now":"{\\"version\\":2,\\"photo\\":0}"}']) {
    withStorage({ 'art-spectrum-piece': saved, 'art-spectrum-rolls': saved }, () => {
      const history = new History();
      assert.equal(history.work.photo, null, saved);
      history.back();
      history.forward();
      assert.deepEqual(loadRolls(), { mine: [], off: [] });
    });
  }
});

test('a browser that blocks storage says the work is not saved, and carries on', () => {
  const told = [], old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('denied'); }, configurable: true });
  try {
    const history = new History();
    history.told = (ok) => told.push(ok);
    history.note({ ...history.work, title: 'a' });
    history.saveNow();
    assert.equal(history.back().title, '');
    history.saveNow();
  } finally { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; }
  assert.deepEqual([...new Set(told)], [false]);
});
