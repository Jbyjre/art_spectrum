// Every kind of picture has to end in files that print. These run through the
// real page code, a few at a time.

import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import test, { before } from 'node:test';
import { Worker } from 'node:worker_threads';
import { PHOTOS } from './photos.js';

const jobs = Object.keys(PHOTOS).flatMap((name, i) => (i % 3 ? [{ name, shape: 'puffy' }] : [{ name, shape: 'puffy' }, { name, shape: 'hills' }])), told = new Map(), crews = Math.min(4, availableParallelism());
const id = ({ name, shape }) => `${name}, ${shape}`;

before(() => Promise.all(Array.from({ length: crews }, (_, n) => new Promise((done, fail) => {
  const worker = new Worker(new URL('./photo-worker.js', import.meta.url), { workerData: jobs.filter((_, i) => i % crews === n) });
  worker.on('message', (m) => told.set(id(m), m)).on('error', fail).on('exit', done);
}))));

for (const job of jobs) {
  test(`${id(job)}: blobs that print`, (t) => {
    const r = told.get(id(job)), { u1, mk4, both } = r.plates;
    t.diagnostic(`${r.blobs} blobs, found in ${(r.looking / 1000).toFixed(1)} s, ${u1.hours.toFixed(1)} h on the U1, ${mk4.hours.toFixed(1)} h on the MK4, ${Math.round(u1.grams)} g, ${r.pins} pins, narrowest blob ${(2 * r.room).toFixed(0)} mm, ${(100 * r.thin).toFixed(1)}% thin lines`);
    assert.ok(r.blobs >= 1 && r.blobs <= 17, `${r.blobs} blobs`);
    assert.deepEqual(r.broken, [], 'every part is one closed piece');
    assert.ok(r.room > 1.9, `the narrowest blob is ${(2 * r.room).toFixed(1)} mm wide`);
    assert.equal(r.loose, 0);
    assert.ok(r.pins >= r.blobs, 'every blob is pinned');
    assert.ok(r.thin < 0.02, `${(100 * r.thin).toFixed(1)}% of the lace is under 0.8 mm`);
    assert.ok(r.most < 12 && r.floating === 0, `${r.most.toFixed(1)} mm² hangs, ${r.floating} parts start in the air`);
    assert.ok(r.steady, 'it stands');
    for (const p of [u1, mk4, both]) assert.ok(p.tooBig === 0 && p.plates <= Math.max(14, r.shapes + 2) && p.hours < 40, JSON.stringify(p));
  });
}
