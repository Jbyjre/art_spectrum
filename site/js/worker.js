// Shapes the sculpture away from the page, so the page never freezes.

import init from '../vendor/manifold.js';
import { Problem } from './bands.js';
import { roomiest } from './areas.js';
import { triangles } from './files3d.js';
import { artIn, deepIn, twice, warmUp } from './eye.js';
import { closer, find, prepare, shapeAt } from './find.js';
import { dipsFor, owner, rowsFor } from './marks.js';
import { shaded, shadedSkin } from './mesh.js';
import { flatLayers, toDXF, toSVG } from './outlines.js';
import { partsList } from './parts-list.js';
import { betterStand, planFor } from './plates.js';
import { facts, fileName, namePlates, partsToPrint, printSet } from './print-set.js';
import { carried, reach } from './reach.js';
import { fine, quick, sculpt } from './sculpture.js';
import { within } from './shapemap.js';
import { fullName } from './spools.js';
import { pictures } from './pictures.js';
import { tileFrom } from './tile-file.js';
import { packTile } from './tiles.js';
import { trouble } from './trouble.js';
import { VERSION } from './version.js';

const EMPTY = 'No shape is big enough to print yet. In step 2, open Fix the shapes and draw one, or press Find them again.';
const NARROW = 'That part of the photo is too long and narrow to print. In step 1, crop it to something closer to a square.';
const STUCK = "This shape can't be cut into parts. Move one of the sliders in step 4 a little, or change the crop.";

// The 3D library never gives memory back, and after some sixty shapes it would
// run out. So each shape gets a fresh copy, which takes a few milliseconds.
let compiled = null;
export async function engine(wasm = async () => (await fetch(new URL('../vendor/manifold.wasm', import.meta.url))).arrayBuffer()) {
  compiled ||= wasm().then((bytes) => WebAssembly.compile(bytes));
  compiled.catch(() => { compiled = null; });
  const code = await compiled, K = await init({ instantiateWasm: (parts, done) => { WebAssembly.instantiate(code, parts).then((one) => done(one, code)); return {}; } });
  K.setup();
  return K;
}

let last = null;                // the shape on screen, for redoing one blob of it
let finest = { mark: '' };       // the flat outlines of the last one with all its detail, so they don't need it made again
const markOfPlan = ({ map, readings, marks, must, set, mine }) => JSON.stringify([markOf({ width: map.width, height: map.height, data: map.labels }), readings, marks, must, set, mine]);

// The outline to show on the photo, without the pin holes.
const area = (ring) => ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) / 2;
const shown = (solid) => solid.slice(1).simplify(0.2).toPolygons().filter((ring) => area(ring) > 0 || area(ring) < -40);

// Once in a while a shape has a spot the 3D library can't close. A slightly
// different grid gets around it.
function shape(K, { map, readings, marks, must, set, mine }, spacing, hint = false) {
  if (Math.max(map.width / map.height, map.height / map.width) > 5) throw new Problem(NARROW);
  for (const stretch of [1, 1.05, 0.93]) {
    try {
      const made = sculpt(K, map, readings, set, spacing * stretch, { marks, must, hint, mine });
      if (!made) throw new Problem(EMPTY);
      if (made.parts.every((p) => p.solid.status() === 'NoError' && !p.solid.isEmpty())) return made;
    } catch (problem) {
      if (problem instanceof Problem) throw problem;
    }
  }
  throw new Problem(STUCK);
}

// A quick shape by default, or with `sharp` the same detail as the print files,
// with all the rooms inside.
export function look(K, plan) {
  const { set, sharp } = plan, made = shape(K, plan, sharp ? fine(set.size) : quick(set.size), !sharp);
  const parts = made.parts.map(({ solid, ...part }) => ({
    ...part, ...facts(solid, sharp), mesh: shaded(triangles(solid)),
    outline: part.color >= 0 && part.side !== 'back' ? shown(solid) : null,
  }));
  const { solid, ...pins } = made.pins, { frame } = made;
  const areas = made.areas.map((one, i) => {
    const [middle] = roomiest(frame, one.edge, 1, 0, 0), ring = ({ outline }) => outline.map((o) => o.map(([x, y]) => [x / frame.width, 1 - y / frame.tall]));
    return { color: one.color, part: parts.findIndex((p) => p.blob === i && p.side !== 'back'), middle: [middle.x / frame.width, 1 - middle.y / frame.tall], rows: rowsFor(frame, one, middle), outline: ring(parts.find((p) => p.blob === i && p.outline)) };
  });
  if (sharp) finest = { mark: markOfPlan(plan), layers: flatLayers(made) }; else last = { frame, areas: made.areas };
  // How much of the photo ended up in the sculpture.
  const share = made.areas.reduce((sum, a) => sum + a.mask.reduce((n, v) => n + v, 0), 0) * frame.spacing ** 2 / (frame.width * frame.tall);
  return { parts, areas, share, lost: made.lost, pins: solid ? { ...pins, ...facts(solid, sharp) } : pins, slot: made.slot };
}

// One blob again with new marks, for watching the lace appear under the sensor.
export function blob({ area: which, marks, live }) {
  const mine = last?.areas[which];
  if (!mine) return { mesh: null };
  const { frame, areas } = last, all = live ? [...marks, live] : marks, here = all.filter((m) => m === live || (m.kind !== 'paint' && owner(frame, areas, m) === which));
  return { mesh: shadedSkin(mine.face(dipsFor(frame, mine, here.filter((m) => m.kind !== 'paint'), all.filter((m) => m.kind === 'paint')))) };
}

// What the networks saw in the last few pictures. Asking for more shapes, or drawing a line
// around the piece, needs no new look.
const looks = new Map();
const markOf = ({ width, height, data }) => { let n = 2166136261; for (let k = 0; k < data.length; k++) n = Math.imul(n ^ data[k], 16777619); return `${width} ${height} ${n}`; };
function knownOf(key) {
  const known = looks.get(key) || {};
  looks.delete(key);
  looks.set(key, known);
  if (looks.size > 6) looks.delete(looks.keys().next().value);
  return known;
}

// The same goes for the patches of one color in the picture it worked on last.
let patched = { key: '', ready: null };
function patchesOf(picture) {
  const key = markOf(picture);
  if (patched.key !== key) patched = { key, ready: prepare(picture) };
  return patched.ready;
}

// Where the whole piece is. When the page looks from closer by, it starts with what it found in
// the `wide` picture. A flat piece has no depth to go by, so there the network that spots the
// art looks twice, at the picture and at the mirror image of it.
async function whole(picture, known, { wide, see, deep, key }) {
  if (deep) try {
    const once = { ...known.once, both: known.once.look }, box = wide && Object.values(wide.box).join(), far = wide && (await looked(wide.picture, { how: 'piece', see, deep, key })).seen;
    known.deep ||= await deep(picture);
    if (!known.stands || known.box !== box) Object.assign(known, { stands: reach(far ? carried(once, far, wide.box) : once, known.deep), box });
    if (known.stands.jump) return known.stands;
  } catch (problem) { console.error(problem); }
  return known.twice ||= await twice(picture, known.once, see);
}

// What is art in a picture. `how` is empty until someone says which one it is, so then the
// network decides.
async function looked(picture, { how, wide = null, see, deep, key }) {
  const known = key ? knownOf(markOf(picture)) : {};
  let blind = false, seen = null;
  try { known.once ||= await see(picture); } catch (problem) { console.error(problem); blind = true; }
  const kind = how || (known.once && known.once.whole <= 0 ? 'piece' : 'whole');
  if (known.once && kind === 'piece') try { seen = await whole(picture, known, { wide, see, deep, key }); } catch (problem) { console.error(problem); }
  return { kind, seen: seen || known.once || null, blind };
}

// Finds the art in a picture and the shapes in the art. With `zoom` the answer can be only a
// crop around the piece, to look at again from closer by.
export async function seek({ picture, wide = null, how = '', ring = null, most, zoom = false }, see = artIn, deep = see === artIn ? deepIn : null) {
  const { kind, seen, blind } = await looked(picture, { how, wide, see, deep, key: see === artIn });
  const near = zoom && seen && !ring && kind === 'piece' && closer(seen.look, seen.both);
  if (near) return { closer: near, sure: Math.abs(seen.whole) > 0.8 };
  const ready = patchesOf(picture), found = find(picture, { seen: seen?.look, both: seen?.both, height: seen?.height, how: kind, ring: ring && within(picture, ring), most, ready });
  const { width, height, labels, shapes, lost } = found;
  return { width, height, labels, shapes, lost, how: ring ? 'ring' : found.how, sure: !!how || !!ring || Math.abs(seen?.whole ?? 0) > 0.8, blind, trouble: trouble(ready, found) };
}
export const grow = ({ picture, at }) => ({ runs: shapeAt(patchesOf(picture), at) });

// Prusa's own settings for the MK4. Without them the plates still open, with the settings of whoever prints.
const mk4 = async () => { try { const got = await fetch(new URL('../vendor/mk4.txt', import.meta.url)); return got.ok ? await got.text() : ''; } catch { return ''; } };

export async function files(K, plan, now = () => {}) {
  const { set, printer, rolls, baseRoll, title, names, picture, project, guessed } = plan, made = shape(K, plan, fine(set.size));
  const known = new Map(), know = (solid) => known.get(solid) || known.set(solid, facts(solid, true)).get(solid);
  const { plates, tooBig } = planFor(partsToPrint(made, rolls, baseRoll, { printed: set.pin.diameter > 2 }).map((i) => ({ ...i, ...know(i.solid) })), printer);
  if (tooBig.length) throw new Problem(`${tooBig.map((t) => t.name).join(', ')} won't fit on that printer. Make the sculpture smaller.`);
  const named = namePlates(plates, fullName);
  const extras = [['parts-list.html', partsList({ title, made, plates: named, names, rolls, baseRoll, printer, picture, set, guessed })]];
  if (project) extras.push(['project.json', project]);
  if (project) { const layers = flatLayers(made); extras.push(['outlines.svg', toSVG(layers, (l) => rolls[l.color].hex)], ['outlines.dxf', toDXF(layers)]); }
  return { name: `${fileName(title)}.zip`, bytes: await printSet({ title, plates: named, extras, settings: named.some((p) => p.printer === 'mk4') ? await mk4() : '', now }) };
}

// Only the flat outlines, in 'dxf' or 'svg'.
export function flat(K, plan) {
  const mark = markOfPlan(plan);
  if (finest.mark !== mark) finest = { mark, layers: flatLayers(shape(K, plan, fine(plan.set.size))) };
  const { layers } = finest;
  return { words: plan.kind === 'dxf' ? toDXF(layers) : toSVG(layers, (l) => plan.hexes[l.color]) };
}

if (typeof WorkerGlobalScope !== 'undefined') {
  const JOBS = { look: async (plan) => look(await engine(), plan), files: async (plan, now) => files(await engine(), plan, now), plates: ({ items, printer }) => planFor(items, printer), stand: ({ items, printer, now }) => betterStand(items, printer, now), flat: async (plan) => flat(await engine(), plan), blob, find: (plan) => seek(plan), grow, pictures, tile: async ({ file }) => { const got = await tileFrom(file); return got.ok ? { ...got, tile: packTile(got.tile) } : got; } };
  // Big answers move to the page instead of being copied.
  const heavy = { look: ({ parts }) => parts.map((p) => p.mesh.buffer), files: ({ bytes }) => [bytes.buffer], blob: ({ mesh }) => (mesh ? [mesh.buffer] : []), find: ({ labels }) => (labels ? [labels.buffer] : []), pictures: ({ small, own }) => [...small, own].filter(Boolean).map((p) => p.buffer) };
  const run = async ({ id, job, plan }) => {
    try {
      const answer = await JOBS[job](plan, (now) => self.postMessage({ id, now }));
      self.postMessage({ id, answer }, heavy[job]?.(answer) || []);
    } catch (problem) {
      self.postMessage({ id, problem: problem.message, known: problem instanceof Problem });
    }
  };
  self.postMessage({ version: VERSION });
  // Have everything ready, also for when the internet drops. Finders look for the art, the others make shapes.
  if (!self.name.startsWith('finder')) engine().catch(() => {}); else if (!navigator.connection?.saveData) warmUp();
  let before = Promise.resolve();
  self.onmessage = ({ data }) => { before = before.then(() => run(data)); };
}
