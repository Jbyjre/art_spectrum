// 55 real photos of art, from clay and origami to oil paint and embroidery, and six
// drawn views of a clay landscape on a desk. Someone marked the shapes that make each piece what it is, and spots that are only table
// or wall. This scores how many shapes become a blob of the right color in the right
// place, how much of the room gets in, and if a new crop or lamp changes the answer.
// Photo credits are in real/CREDITS.md.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import test, { before } from 'node:test';
import { Worker } from 'node:worker_threads';

const PHOTOS = JSON.parse(await readFile(new URL('real/photos.json', import.meta.url))), names = Object.keys(PHOTOS), told = new Map(), crews = Math.min(4, availableParallelism());
const sum = (key) => [...told.values()].reduce((n, r) => n + r[key], 0), percent = (a, b) => (100 * a) / b;

before(() => Promise.all(Array.from({ length: crews }, (_, n) => new Promise((done, fail) => {
  const jobs = names.map((name, i) => ({ name, info: PHOTOS[name], again: i % 16 === 0 }));
  new Worker(new URL('./real-worker.js', import.meta.url), { workerData: jobs.filter((_, i) => i % crews === n) }).on('message', (m) => told.set(m.name, m)).on('error', fail).on('exit', done);
}))));

test('the shapes that matter are kept, with their colors, in their places', (t) => {
  for (const r of names.map((n) => told.get(n))) t.diagnostic(`${r.name}: ${r.kept} of ${r.shapes} shapes, ${r.leaked} of ${r.room} room spots, ${r.blobs} blobs (${r.how})${r.missing.length ? `: ${r.missing.join(', ')}` : ''}${r.trouble ? ` "${r.trouble}"` : ''}`);
  const kept = percent(sum('kept'), sum('shapes'));
  t.diagnostic(`kept ${sum('kept')} of ${sum('shapes')} shapes, ${kept.toFixed(1)}%, in ${(sum('took') / names.length / 1000).toFixed(1)} s a photo`);
  assert.ok(kept >= 89, `${kept.toFixed(1)}%`);
});

test('the room stays out', (t) => {
  const leaked = percent(sum('leaked'), sum('room'));
  t.diagnostic(`${sum('leaked')} of ${sum('room')} spots on a table or wall got in, ${leaked.toFixed(1)}%`);
  assert.ok(leaked <= 6, `${leaked.toFixed(1)}%`);
});

test('the same art gives the same answer after a new crop or in other light', (t) => {
  const same = percent(sum('same'), sum('all'));
  t.diagnostic(`${same.toFixed(1)}% of the picture stays the same`);
  assert.ok(same >= 91, `${same.toFixed(1)}%`);
});

test('clay mountains on a desk keep all five colors, from every side', (t) => {
  // Gray peaks on a gray desk, a thin blue river, dark green land, a light green hill and a small red barn.
  for (const r of names.filter((n) => n.startsWith('mountains-')).map((n) => told.get(n))) {
    const gone = ['water', 'dark green', 'light green hill', 'barn'].filter((what) => r.missing.some((m) => m.startsWith(what)));
    if (r.missing.filter((m) => /mountain/.test(m)).length > 1) gone.push('mountains');
    t.diagnostic(`${r.name}: ${gone.length ? `without ${gone.join(', ')}` : 'all five'}`);
    assert.deepEqual(gone, [], r.name);
  }
});

test('a photo gives a number of blobs someone can print', () => {
  for (const r of told.values()) assert.ok(r.blobs >= 1 && r.blobs <= 40, `${r.name}: ${r.blobs}`);
  assert.ok(sum('blobs') / names.length < 14, `${(sum('blobs') / names.length).toFixed(1)} on average`);
});
