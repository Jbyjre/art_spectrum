// Every slider pushed to its ends, in random company, and many changes in a row.

import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMITS, START } from '../site/js/sculpture.js';
import { engine, look } from '../site/js/worker.js';
import { mapOf, NONE, paintingMap, SHARES, sound, wasm } from './helpers.js';

test('20 random sculptures with sliders at their ends', async () => {
  let seed = 77;
  const random = (most = 1) => { seed = (seed * 48271) % 2147483647; return (most * seed) / 2147483647; };
  for (let n = 0; n < 20; n++) {
    const set = { shape: random() < 0.5 ? 'puffy' : 'hills', backs: random() < 0.5, title: ['', 'Lake', '🎨 sun', 'ÄÖ ñ', 'WWWWWWWWWWWWWWWWWW'][Math.floor(random(5))], pin: { diameter: random() < 0.3 ? 1.75 : 4, most: 2 } };
    for (const [key, [low, high]] of Object.entries(LIMITS)) { const u = random(); set[key] = u < 0.35 ? low : u < 0.7 ? high : low + random(high - low); }
    set.blobs = Math.round(set.blobs);
    const colors = 1 + Math.floor(random(7)), aspect = 0.25 + random(3), spots = Array.from({ length: 2 * colors }, (_, i) => [random(), random(), 0.05 + random(0.3), i % colors]), reach = random() < 0.5 ? 9 : 1;
    const nearest = (x, y) => spots.reduce((best, [a, b, size, color]) => { const far = Math.hypot(x - a, y - b) / size; return far < best[0] ? [far, color] : best; }, [reach, NONE])[1];
    const map = n % 4 ? mapOf(nearest, 160, Math.round(160 / aspect)) : paintingMap(), count = n % 4 ? colors : 4, must = Array.from({ length: count }, (_, i) => i).filter((c) => random() < 0.4 && map.labels.includes(c));
    try { assert.ok(await sound(map, count, set, must)); } catch (problem) { assert.fail(`${n}: ${problem.message}, ${count} colors, tapped ${must}, ${JSON.stringify(set)}`); }
  }
});

test('many changes in a row do not use up the memory', async () => {
  const map = mapOf(() => 0, 80, 60), before = process.memoryUsage().rss;
  for (let n = 0; n < 15; n++) look(await engine(wasm), { map, readings: [SHARES], outlines: [null], marks: [], must: [], set: { ...START, puff: 1 + n / 200, backs: false } });
  assert.ok(process.memoryUsage().rss - before < 5e8, `${Math.round((process.memoryUsage().rss - before) / 1e6)} MB more`);
});
