// Every pattern, cut into both sculptures: does it print?

import assert from 'node:assert/strict';
import test from 'node:test';
import { openEdges, triangles } from '../site/js/files3d.js';
import { PATTERNS, quick, sculpt, START } from '../site/js/sculpture.js';
import { packTile, roundSteps } from '../site/js/tiles.js';
import { drooping, hanging, library, paintingMap, PAINTS, readingsFor, sunkIn } from './helpers.js';

const map = paintingMap(), readings = readingsFor(PAINTS), mine = packTile(roundSteps());
const build = async (set) => sculpt(await library(), map, readings, { ...START, ...set }, quick(set.size || START.size), { mine });

for (const pattern of Object.keys(PATTERNS)) {
  for (const [name, set] of [['puffy blobs', {}], ['small soft hills', { shape: 'hills', size: 95 }]]) {
    test(`${PATTERNS[pattern]} on ${name}: whole, closed, and every layer rests on the one below`, async () => {
      const made = await build({ ...set, pattern });
      for (const p of made.parts) {
        assert.equal(openEdges(triangles(p.solid)), 0, `part ${p.id} is closed`);
        assert.equal(p.solid.decompose().length, 1, `part ${p.id} is one piece`);
        const { most, all, floating } = hanging(p.solid);
        assert.ok(most < 12 && all < 60 && floating === 0, `part ${p.id}: ${most.toFixed(1)} mm² hangs in one layer, ${all.toFixed(1)} in all, ${floating} floating`);
        assert.ok(drooping(p.solid) < 0.04, `part ${p.id}: ${(100 * drooping(p.solid)).toFixed(1)}% faces down`);
      }
      if (pattern !== 'lace') assert.ok(made.areas.some((a) => sunkIn(a).some((v) => v > 9)), 'the pattern goes deep');
    });
  }
}
