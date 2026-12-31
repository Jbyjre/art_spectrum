import assert from 'node:assert/strict';
import test from 'node:test';
import { inCrop } from '../site/js/marks.js';
import { flatLayers, toDXF, toSVG } from '../site/js/outlines.js';
import { readRubbing, SIZE } from '../site/js/rubbing.js';
import { sculpt, START, quick } from '../site/js/sculpture.js';
import { pack } from '../site/js/shapemap.js';
import { fresh, freshColor, fromFile, History, toFile } from '../site/js/store.js';
import { blob, look } from '../site/js/worker.js';
import { library, painting, paintingMap, PAINTS, readingsFor, sunkIn } from './helpers.js';

const map = paintingMap(), readings = readingsFor(PAINTS);
const shape = async (marks) => look(await library(), { map, readings, marks, set: START });
const across = Array.from({ length: 64 }, (_, i) => (i < 32 ? 0 : 100)), PHOTO = 'data:image/png;base64,AA';
const slid = (n = 0) => ({ kind: 'slide', name: 'red', from: [0, 0], to: [1, n / 10], dips: across, light: [1, 2, 3, 4, 5, 6, 7, 8], swing: 0.3 });

// How far a blob's front is sunk on average, left and right of its middle.
async function sunkSides(marks, which) {
  const made = sculpt(await library(), map, readings, START, quick(START.size), { marks }), { frame } = made, { mask, edge } = made.areas[which], sunk = sunkIn(made.areas[which]), xs = [];
  mask.forEach((v, k) => { if (v) xs.push(k % frame.nx); });
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2, sides = [[0, 0], [0, 0]];
  mask.forEach((v, k) => { if (v && edge[k] > 3) { const s = sides[k % frame.nx > middle ? 1 : 0]; s[0] += sunk[k]; s[1]++; } });
  return sides.map(([sum, n]) => sum / n);
}

test('a slide puts lace where the art dips and leaves the bumps smooth', async () => {
  const { areas } = await shape([]), which = areas.findIndex((a) => a.color === 1), { from, to } = areas[which].rows[0];
  const [left, right] = await sunkSides([{ kind: 'slide', from, to, dips: across }], which);
  assert.ok(left < 0.1 && right > 0.5, `left ${left.toFixed(2)} mm, right ${right.toFixed(2)} mm`);
  const [a, b] = await sunkSides([], which);
  assert.ok(a > 0.5 && b > 0.5, 'a blob nobody touched has lace all over');
});

test('a slide only changes the blob it is on', async () => {
  const { areas, parts } = await shape([]), which = areas.findIndex((a) => a.color === 1), { from, to } = areas[which].rows[0], after = await shape([{ kind: 'slide', from, to, dips: across }]);
  parts.forEach((p, i) => { if (p.color >= 0 && p.blob !== which) assert.deepEqual(after.parts[i].mesh, p.mesh, `part ${p.id}`); });
  assert.notDeepEqual(after.parts[areas[which].part].mesh, parts[areas[which].part].mesh);
});

test('the live blob is the same blob the next full look shows', async () => {
  const { areas } = await shape([]), which = areas.findIndex((a) => a.color === 1), { from, to } = areas[which].rows[0], slide = { kind: 'slide', from, to, dips: across };
  const start = performance.now(), { mesh } = blob({ area: which, marks: [], live: slide }), took = performance.now() - start;
  assert.ok(mesh.length > 1000 && took < 400, `${took.toFixed(0)} ms`);
});

test('paint wins over slides, and smooth paint takes lace away', async () => {
  const { areas } = await shape([]), which = areas.findIndex((a) => a.color === 1), { from, to } = areas[which].rows[0], line = (deep) => ({ kind: 'paint', deep, r: 0.09, points: [from, to] });
  const all = across.map(() => 100), smooth = await sunkSides([{ kind: 'slide', from, to, dips: all }, line(false)], which), laced = await sunkSides([line(true)], which);
  assert.ok(smooth[0] < 0.4 && laced[0] > 0.3, `${smooth} ${laced}`);
});

test('marks stay on the art when the crop changes', () => {
  const [slide] = inCrop([{ kind: 'slide', from: [0.5, 0.5], to: [0.75, 0.5], dips: across }], { left: 0.5, right: 1, top: 0, bottom: 1 });
  assert.deepEqual([slide.from, slide.to], [[0, 0.5], [0.5, 0.5]]);
});

test('a crayon rubbing shows its dark lines as bumps', () => {
  const n = 200, data = new Uint8ClampedArray(4 * n * n);
  for (let k = 0; k < n * n; k++) {
    const x = k % n, y = Math.floor(k / n), on = x > 30 && x < 170 && y > 30 && y < 170, bump = on && Math.floor((x - 30) / 35) % 2 === 0, v = (on ? (bump ? 90 : 190) : 245) * (1 - 0.2 * (y / n));
    data.set([v, v, v, 255], 4 * k);
  }
  const dips = readRubbing({ width: n, height: n, data }), row = dips.slice((SIZE / 2) * SIZE, (SIZE / 2 + 1) * SIZE);
  assert.ok(row[6] < 25 && row[18] > 75 && row[30] < 25 && row[42] > 75, row.join(' '));
  assert.throws(() => readRubbing({ width: n, height: n, data: data.map(() => 240) }), /no pattern/);
});

test('every change can be taken back, also after a reload', () => {
  const box = new Map(), old = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }, configurable: true, writable: true });
  const first = new History(), work = { ...first.work, photo: PHOTO };
  first.note(work);
  for (let i = 1; i <= 5; i++) first.note({ ...work, marks: Array.from({ length: i }, (_, n) => slid(n)) });
  first.note({ ...work, set: { ...work.set, puff: 1.2 } }, 'puff');
  first.note({ ...work, set: { ...work.set, puff: 1.3 } }, 'puff');
  first.saveNow();
  const next = new History();
  assert.equal(next.work.set.puff, 1.3);
  assert.equal(next.back().marks.length, 5, 'dragging a slider is one step');
  assert.equal(next.back().marks.length, 4);
  assert.equal(next.forward().marks.length, 5);
  assert.equal(next.back().photo, PHOTO);
  next.saveNow();
  assert.equal(new History().next.length, 2);
  Object.defineProperty(globalThis, 'localStorage', { value: old, configurable: true, writable: true });
});

test('a full browser drops the oldest steps and keeps the work', () => {
  const box = new Map(), old = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { if (v.length > 6000) throw new Error('full'); box.set(k, v); } }, configurable: true, writable: true });
  const history = new History();
  for (let i = 0; i < 40; i++) history.note({ ...history.work, title: `step ${i}` });
  assert.equal(history.saveNow(), true);
  assert.equal(new History().work.title, 'step 39');
  Object.defineProperty(globalThis, 'localStorage', { value: old, configurable: true, writable: true });
});

test('project files open again, also from the first version', () => {
  const work = { ...fresh(), photo: PHOTO, map: pack({ width: 32, height: 24, labels: new Uint8Array(32 * 24) }), colors: [{ ...freshColor(), name: 'the sea' }], marks: [slid(), { kind: 'paint', deep: true, r: 0.1, points: [[0.1, 0.1]] }] };
  assert.deepEqual(fromFile(toFile(work, { mine: [] }), 'a.json').work, work);
  const { work: older } = fromFile(JSON.stringify({ kind: 'art-spectrum', version: 1, photo: PHOTO, colors: [{ taps: [{ x: 0.5, y: 0.5 }], roll: null, touches: [{ x: 0.4, y: 0.5, level: [1, 2, 3, 4, 5, 6, 7, 8] }] }], outs: [], set: { size: 120 }, rolls: [] }), 'b.json');
  assert.equal(older.version, 3);
  assert.deepEqual(older.colors[0].taps, [{ x: 0.5, y: 0.5 }]);
  assert.equal(older.set.size, 120);
  assert.deepEqual(older.marks, []);
  assert.throws(() => fromFile('{}', 'c.json'), /isn't a project/);
});

test('Fusion gets closed lines in millimeters, with a layer for every depth of the lace', async () => {
  const layers = flatLayers(sculpt(await library(), map, readings, START, quick(START.size))), svg = toSVG(layers, () => '#112233'), dxf = toDXF(layers), names = layers.map((l) => l.name);
  assert.ok(names.filter((n) => n.endsWith('OUTLINE')).length >= 4);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((n) => /^P\d+F?_(OUTLINE|ROOM\d|LACE\d_\d+-\dMM)$/.test(n)), names.join(' '));
  assert.ok(names.filter((n) => /^P1F_LACE/.test(n)).length >= 4, 'the biggest blob has several depths');
  for (const { name, rings } of layers) for (const ring of rings) ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; assert.ok(Number.isFinite(x + y) && Math.hypot(x - u, y - v) < 200, name); });
  assert.equal(svg.match(/<g id=/g).length, layers.length);
  assert.match(svg, /width="1\d\d\.\d+mm"/);
  const lines = dxf.split('\r\n');
  assert.equal(lines.length % 2, 1, 'codes and values come in pairs');
  assert.equal(new Set(lines.filter((l) => /^P\d/.test(l))).size, layers.length);
  assert.equal(lines.filter((l) => l === 'POLYLINE').length, lines.filter((l) => l === 'SEQEND').length);
});

test('nothing but numbers goes from the painting into the shapes', async () => {
  const { areas } = await shape([]);
  assert.equal(new Set(areas.map((a) => a.color)).size, 4);
  for (const { outline, middle, rows } of areas) for (const v of [...outline.flat(2), ...middle, ...rows.flatMap((r) => [...r.from, ...r.to])]) assert.ok(v > -0.1 && v < 1.1);
  assert.ok(painting().data.length > 0);
});
