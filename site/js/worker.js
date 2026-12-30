// Shapes the sculpture away from the page, so the page never freezes.

import init from '../vendor/manifold.js';
import { Problem } from './bands.js';
import { triangles } from './files3d.js';
import { shaded } from './mesh.js';
import { partsList } from './parts-list.js';
import { PRINTERS } from './plates.js';
import { namePlates, partsToPrint, printSet, sortPlates } from './print-set.js';
import { quick, sculpt } from './sculpture.js';
import { fullName } from './spools.js';

const EMPTY = 'No area is big enough to print yet. Tap a color that covers more of the picture, or make the sculpture bigger.';
const facts = (solid) => ({ box: solid.boundingBox(), volume: solid.volume(), area: solid.surfaceArea() });

// A quick shape by default, or with `sharp` the same detail as the print files.
export function look(K, { map, readings, set, sharp }) {
  const made = sculpt(K, map, readings, set, sharp ? undefined : quick(set.size));
  if (!made) throw new Problem(EMPTY);
  const parts = made.parts.map(({ solid, ...part }) => ({
    ...part, ...facts(solid), mesh: shaded(triangles(solid)),
    outline: part.color >= 0 && part.side !== 'back' ? solid.slice(1).simplify(0.2).toPolygons() : null,
  }));
  const { solid, ...pins } = made.pins;
  return { parts, pins: solid ? { ...pins, ...facts(solid) } : pins, slot: made.slot };
}

export async function files(K, { map, readings, set, printer, rolls, baseRoll, title, names, picture, project, guessed }) {
  const made = sculpt(K, map, readings, set);
  if (!made) throw new Problem(EMPTY);
  const { plates, tooBig } = sortPlates(partsToPrint(made, rolls, baseRoll, { printed: set.pin.diameter > 2 }), PRINTERS[printer]);
  if (tooBig.length) throw new Problem(`${tooBig.map((t) => t.name).join(', ')} won't fit on that printer. Make the sculpture smaller.`);
  const named = namePlates(plates, fullName);
  const extras = [['parts-list.html', partsList({ title, made, plates: named, names, rolls, baseRoll, printer, picture, set, guessed })]];
  if (project) extras.push(['project.json', project]);
  return { name: `${title || 'sculpture'}.zip`, bytes: await printSet({ title, plates: named, extras }) };
}

if (typeof WorkerGlobalScope !== 'undefined') {
  const ready = init().then((K) => { K.setup(); return K; });
  self.onmessage = async ({ data: { id, job, plan } }) => {
    try {
      const answer = await { look, files }[job](await ready, plan);
      const heavy = job === 'look' ? answer.parts.map((p) => p.mesh.buffer) : [answer.bytes.buffer];
      self.postMessage({ id, answer }, heavy);
    } catch (problem) {
      self.postMessage({ id, problem: problem.message, known: problem instanceof Problem });
    }
  };
}
