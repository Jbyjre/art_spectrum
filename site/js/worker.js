// Shapes the sculpture away from the page, so the page never freezes.

import init from '../vendor/manifold.js';
import { Problem } from './bands.js';
import { roomiest } from './areas.js';
import { triangles } from './files3d.js';
import { find } from './find.js';
import { dipsFor, owner, rowsFor } from './marks.js';
import { shaded, shadedSkin } from './mesh.js';
import { toDXF, toSVG } from './outlines.js';
import { partsList } from './parts-list.js';
import { PRINTERS } from './plates.js';
import { namePlates, partsToPrint, printSet, sortPlates } from './print-set.js';
import { quick, sculpt } from './sculpture.js';
import { fullName } from './spools.js';

const EMPTY = 'No area is big enough to print yet. In step 2, tap a color that covers more of the picture, or press Find them again.';
const facts = (solid) => ({ box: solid.boundingBox(), volume: solid.volume(), area: solid.surfaceArea() });

let last = null;                // the shape on screen, for redoing one blob of it

// The outline to show on the photo, without the pin holes.
const area = (ring) => ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) / 2;
const shown = (solid) => solid.slice(1).simplify(0.2).toPolygons().filter((ring) => area(ring) > 0 || area(ring) < -40);

// A quick shape by default, or with `sharp` the same detail as the print files.
export function look(K, { map, readings, outlines, marks, set, sharp }) {
  const made = sculpt(K, map, readings, set, sharp ? undefined : quick(set.size), { outlines, marks });
  if (!made) throw new Problem(EMPTY);
  const parts = made.parts.map(({ solid, ...part }) => ({
    ...part, ...facts(solid), mesh: shaded(triangles(solid)),
    outline: part.color >= 0 && part.side !== 'back' ? shown(solid) : null,
  }));
  const { solid, ...pins } = made.pins, { frame } = made;
  const areas = made.areas.map((one, i) => {
    const [middle] = roomiest(frame, one.edge, 1, 0, 0), ring = ({ outline }) => outline.map((o) => o.map(([x, y]) => [x / frame.width, 1 - y / frame.tall]));
    return { color: one.color, part: parts.findIndex((p) => p.blob === i && p.side !== 'back'), middle: [middle.x / frame.width, 1 - middle.y / frame.tall], rows: rowsFor(frame, one, middle), outline: ring(parts.find((p) => p.blob === i && p.outline)) };
  });
  if (!sharp) last = made;
  return { parts, areas, pins: solid ? { ...pins, ...facts(solid) } : pins, slot: made.slot };
}

// One blob again with new marks, for watching the lace appear under the sensor.
export function blob(_, { area: which, marks, live }) {
  const mine = last?.areas[which];
  if (!mine) return { mesh: null };
  const { frame, areas } = last, all = live ? [...marks, live] : marks, here = all.filter((m) => m === live || (m.kind !== 'paint' && owner(frame, areas, m) === which));
  return { mesh: shadedSkin(mine.face(dipsFor(frame, mine, here.filter((m) => m.kind !== 'paint'), all.filter((m) => m.kind === 'paint')))) };
}

export async function files(K, { map, readings, outlines, marks, set, printer, rolls, baseRoll, title, names, picture, project, guessed }) {
  const made = sculpt(K, map, readings, set, undefined, { outlines, marks });
  if (!made) throw new Problem(EMPTY);
  const { plates, tooBig } = sortPlates(partsToPrint(made, rolls, baseRoll, { printed: set.pin.diameter > 2 }), PRINTERS[printer]);
  if (tooBig.length) throw new Problem(`${tooBig.map((t) => t.name).join(', ')} won't fit on that printer. Make the sculpture smaller.`);
  const named = namePlates(plates, fullName);
  const extras = [['parts-list.html', partsList({ title, made, plates: named, names, rolls, baseRoll, printer, picture, set, guessed })]];
  if (project) extras.push(['project.json', project]);
  const flat = made.parts.map((p) => ({ ...p, outline: p.color >= 0 && p.side !== 'back' ? p.solid.slice(1).simplify(0.05).toPolygons() : null }));
  if (project) extras.push(['outlines.svg', toSVG(flat, (p) => rolls[p.color].hex)], ['outlines.dxf', toDXF(flat)]);
  return { name: `${title || 'sculpture'}.zip`, bytes: await printSet({ title, plates: named, extras }) };
}

if (typeof WorkerGlobalScope !== 'undefined') {
  const ready = init().then((K) => { K.setup(); return K; });
  self.onmessage = async ({ data: { id, job, plan } }) => {
    try {
      const answer = await { look, blob, files, find: (_, { picture }) => find(picture) }[job](await ready, plan);
      const heavy = { look: () => answer.parts.map((p) => p.mesh.buffer), blob: () => (answer.mesh ? [answer.mesh.buffer] : []), files: () => [answer.bytes.buffer], find: () => [] }[job]();
      self.postMessage({ id, answer }, heavy);
    } catch (problem) {
      self.postMessage({ id, problem: problem.message, known: problem instanceof Problem });
    }
  };
}
