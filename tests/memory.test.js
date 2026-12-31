// The page reshapes the sculpture after every change, so nothing may pile up.

import assert from 'node:assert/strict';
import test from 'node:test';
import { START } from '../site/js/sculpture.js';
import { engine, look } from '../site/js/worker.js';
import { mapOf, SHARES, wasm } from './helpers.js';

test('many changes in a row do not use up the memory', async () => {
  const map = mapOf(() => 0, 80, 60), before = process.memoryUsage().rss, used = [];
  for (let n = 0; n < 15; n++) {
    look(await engine(wasm), { map, readings: [SHARES], marks: [], must: [], set: { ...START, puff: 1 + n / 200, backs: false } });
    used.push((process.memoryUsage().rss - before) / 1e6);
  }
  // A few engines are alive at once until the browser clears the old ones, about 100 MB each. More rounds must not add to that.
  const early = Math.max(...used.slice(3, 9)), late = Math.max(...used.slice(9));
  assert.ok(late < early + 200, `it keeps growing: ${used.map(Math.round).join(', ')} MB`);
  assert.ok(late < 700, `${Math.round(late)} MB more`);
});
