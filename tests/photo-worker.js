// Takes a few of the test pictures from photo to print files and reports what came out.

import { parentPort, workerData } from 'node:worker_threads';
import { colorMap, paintColors } from '../site/js/colormap.js';
import { openEdges, triangles } from '../site/js/files3d.js';
import { find } from '../site/js/find.js';
import { guess, shares } from '../site/js/match.js';
import { estimate, PRINTERS } from '../site/js/plates.js';
import { partsToPrint, sortPlates } from '../site/js/print-set.js';
import { sculpt, START } from '../site/js/sculpture.js';
import { BLACK, SPOOLS } from '../site/js/spools.js';
import { drooping, library, middleOf, placed, thinLines } from './helpers.js';
import { photo } from './photos.js';

const K = await library();

for (const { name, shape } of workerData) {
  const picture = photo(name), start = performance.now(), found = find(picture), looking = performance.now() - start;
  const map = colorMap(picture, [...found.colors.flatMap((places, color) => places.map((p) => ({ ...p, color }))), ...found.outs.map((p) => ({ ...p, color: null }))], found.smooth);
  const readings = paintColors(picture, map, found.colors.length).map((hex) => [shares(guess(hex, SPOOLS))]);
  const set = { ...START, shape, ...(shape === 'hills' ? { size: 150 } : {}) }, made = sculpt(K, map, readings, set, undefined, { outlines: readings.map(() => null), marks: [] });

  const cost = (laid, id) => laid.map((p) => estimate(p.items.map((i) => ({ ...i, area: i.solid.surfaceArea(), volume: i.solid.volume() })), id));
  const plates = Object.fromEntries(Object.entries(PRINTERS).filter(([id]) => id !== 'other').map(([id, printer]) => { const { plates: laid, tooBig } = sortPlates(partsToPrint(made, readings.map((_, i) => SPOOLS[i % SPOOLS.length]), BLACK), printer); return [id, { plates: laid.length, tooBig: tooBig.length, hours: cost(laid, id).reduce((n, c) => n + c.minutes, 0) / 60, grams: cost(laid, id).reduce((n, c) => n + c.grams, 0) }]; }));
  const [x, , z] = middleOf(made.parts.map(placed)), base = made.parts.find((p) => p.id === 'base'), box = base && placed(base).boundingBox();
  parentPort.postMessage({
    name, shape, looking, note: found.note, blobs: made.areas.length, plates,
    broken: made.parts.filter((p) => p.solid.status() !== 'NoError' || openEdges(triangles(p.solid)) > 0 || p.solid.decompose().length > 1).map((p) => p.id),
    drooping: Math.max(...made.parts.map((p) => drooping(p.solid))),
    room: Math.min(...made.areas.map((a) => a.edge.reduce((m, v) => Math.max(m, v), 0))),
    thin: Math.max(...made.areas.slice(0, 2).map((a) => thinLines(made.frame, a))),
    loose: made.areas.filter((_, i) => !made.parts.some((p) => p.blob === i)).length, pins: made.pins.count,
    steady: !box || Math.abs(x - (box.min[0] + box.max[0]) / 2) + z * Math.tan(Math.PI / 15) < (box.max[0] - box.min[0]) / 2,
  });
}
