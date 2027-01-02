// Takes a few of the test pictures from photo to print files and reports what came out.

import { parentPort, workerData } from 'node:worker_threads';
import { openEdges, triangles } from '../site/js/files3d.js';
import { find } from '../site/js/find.js';
import { guess, shares } from '../site/js/match.js';
import { planFor } from '../site/js/plates.js';
import { facts, partsToPrint } from '../site/js/print-set.js';
import { fine, sculpt, START } from '../site/js/sculpture.js';
import { BLACK, SPOOLS } from '../site/js/spools.js';
import { hanging, library, middleOf, placed, thinLines } from './helpers.js';
import { photo } from './photos.js';

const K = await library();

for (const { name, shape } of workerData) {
  const picture = photo(name), start = performance.now(), found = find(picture), looking = performance.now() - start;
  const readings = found.shapes.map(({ hex }) => [shares(guess(hex, SPOOLS))]);
  const set = { ...START, shape, ...(shape === 'hills' ? { size: 150 } : {}) }, made = sculpt(K, found, readings, set, fine(set.size), { must: readings.map((_, i) => i) });

  const known = new Map(), items = partsToPrint(made, readings.map((_, i) => SPOOLS[i % SPOOLS.length]), BLACK).map((i) => ({ ...i, ...(known.get(i.solid) || known.set(i.solid, facts(i.solid, true)).get(i.solid)) }));
  const plates = Object.fromEntries(['u1', 'mk4', 'both'].map((id) => { const { plates: laid, tooBig, done } = planFor(items, id); return [id, { plates: laid.length, tooBig: tooBig.length, hours: done / 60, grams: laid.reduce((n, p) => n + p.grams, 0) }]; }));
  const [x, , z] = middleOf(made.parts.map(placed)), base = made.parts.find((p) => p.id === 'base'), box = base && placed(base).boundingBox();
  parentPort.postMessage({
    name, shape, looking, shapes: found.shapes.length, blobs: made.areas.length, plates,
    broken: made.parts.filter((p) => p.solid.status() !== 'NoError' || openEdges(triangles(p.solid)) > 0 || p.solid.decompose().length > 1).map((p) => p.id),
    // A back is its front in a mirror, so one of the two is enough here.
    ...made.parts.filter((p) => !p.id.endsWith('B')).map((p) => hanging(p.solid, 0.3)).reduce((a, b) => ({ most: Math.max(a.most, b.most), floating: a.floating + b.floating })),
    room: Math.min(...made.areas.map((a) => a.edge.reduce((m, v) => Math.max(m, v), 0))),
    thin: Math.max(...made.areas.slice(0, 2).map((a) => thinLines(made.frame, a))),
    loose: made.areas.filter((_, i) => !made.parts.some((p) => p.blob === i)).length, pins: made.pins.count + made.pins.slim,
    steady: !box || Math.abs(x - (box.min[0] + box.max[0]) / 2) + z * Math.tan(Math.PI / 15) < (box.max[0] - box.min[0]) / 2,
  });
}
