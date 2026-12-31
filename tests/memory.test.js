// The page reshapes the sculpture after every change, so nothing may pile up.

import assert from 'node:assert/strict';
import test from 'node:test';
import { START } from '../site/js/sculpture.js';
import { engine, look } from '../site/js/worker.js';
import { mapOf, SHARES, wasm } from './helpers.js';

test('many changes in a row do not use up the memory', async () => {
  const map = mapOf(() => 0, 80, 60), before = process.memoryUsage().rss;
  for (let n = 0; n < 15; n++) look(await engine(wasm), { map, readings: [SHARES], marks: [], must: [], set: { ...START, puff: 1 + n / 200, backs: false } });
  assert.ok(process.memoryUsage().rss - before < 5e8, `${Math.round((process.memoryUsage().rss - before) / 1e6)} MB more`);
});
