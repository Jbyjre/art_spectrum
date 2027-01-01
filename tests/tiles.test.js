// The patterns that repeat, and the ones people make themselves.

import assert from 'node:assert/strict';
import test from 'node:test';
import { stl, triangles } from '../site/js/files3d.js';
import { checkedWork } from '../site/js/checked.js';
import { flatLayers, toDXF, toSVG } from '../site/js/outlines.js';
import { quick, sculpt, START } from '../site/js/sculpture.js';
import { fresh, fromFile, History, toFile } from '../site/js/store.js';
import { tileFrom } from '../site/js/tile-file.js';
import { colorLayers, heightAt, packTile, roundSteps, SIZE, starScreens, stepsOf, tilesFor, unpackTile, whirlpool } from '../site/js/tiles.js';
import { look } from '../site/js/worker.js';
import { library, paintingMap, PAINTS, readingsFor, thinLines } from './helpers.js';

const GRAY = [0.125, 0.145, 0.119, 0.128, 0.131, 0.126, 0.121, 0.106], GREEN = [0.122, 0.064, 0.121, 0.282, 0.196, 0.09, 0.062, 0.062], RED = [0.104, 0, 0.011, 0.003, 0.014, 0.144, 0.353, 0.372], HILL = [0.131, 0.243, 0.222, 0.141, 0.084, 0.057, 0.055, 0.068];
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length, side = (tile) => Math.sqrt(tile.length);

test('the built-in patterns are the ones that were picked', () => {
  for (const [tile, want] of [[starScreens(400), 0.6029], [whirlpool(400), 0.5886], [colorLayers([GRAY, GREEN, RED], [66, 58, 34], 400), 0.714], [colorLayers([GREEN, HILL, GRAY], [76, 66, 34], 400), 0.716], [colorLayers([RED, GRAY, HILL], [44, 60, 44], 400), 0.619]]) assert.ok(Math.abs(mean(tile) - want) < 0.001, `${mean(tile)} instead of ${want}`);
});

test('no pattern shows a seam where it repeats', () => {
  const all = [starScreens(), whirlpool(), ...['layers', 'ripples'].flatMap((name) => tilesFor(name, [GRAY, GREEN, RED, HILL]))];
  for (const tile of all) {
    const n = side(tile), jump = (a, b) => mean(Array.from({ length: n }, (_, k) => Math.abs(tile[a(k)] - tile[b(k)]))), seam = Math.max(jump((k) => k * n, (k) => k * n + n - 1), jump((k) => k, (k) => (n - 1) * n + k)), inside = Math.max(...[45, 75, 130, 165].map((c) => jump((k) => k * n + c, (k) => k * n + c + 1)));
    assert.ok(seam <= inside + 0.01, `${seam.toFixed(3)} at the seam, ${inside.toFixed(3)} inside`);
    for (const at of [[3, 7], [-12, 31]]) assert.ok(Math.abs(heightAt(tile, at[0], at[1]) - heightAt(tile, at[0] + SIZE, at[1] - 2 * SIZE)) < 1e-6);
  }
});

test('every color gets color layers of its own, with any number of colors', () => {
  for (const reads of [[GRAY], [GRAY, RED], [GRAY, GREEN, RED, HILL, GREEN]]) {
    const tiles = tilesFor('layers', reads);
    assert.equal(tiles.length, reads.length);
    for (const tile of tiles) { assert.equal(stepsOf(tile).length, 7); assert.ok(mean(tile) > 0.45 && mean(tile) < 0.85, `${mean(tile)}`); }
    if (reads.length > 1) assert.ok(mean(tiles[0].map((v, k) => Math.abs(v - tiles[1][k]))) > 0.1);
  }
});

test('a tile fits in a project and comes back the same', () => {
  const tile = starScreens(), back = unpackTile(packTile(tile));
  assert.ok(packTile(tile).length < 60000);
  for (let k = 0; k < 900; k++) { const x = (k * 7.3) % 40, y = (k * 3.1) % 40; assert.ok(Math.abs(heightAt(back, x, y) - heightAt(tile, x, y)) < 0.35); }
  assert.ok(Math.abs(mean(back) - mean(tile)) < 0.003);
  for (const bad of ['', 'abc', null, 42, 'A'.repeat(53336), '%%%']) assert.equal(unpackTile(bad), null);
});

// ---------- blocks somebody drew ----------

// Steps of overlapping circles that run over every side, from 2.4 to 12 mm deep.
const STEPS = [[2.4, [[20, 20, 16.6], [0, 0, 8.6], [0, 40, 8.6], [40, 0, 8.6], [40, 40, 8.6], [20, 0, 2.2], [20, 40, 2.2], [0, 20, 2.2], [40, 20, 2.2]]], [4.8, [[20.43, 21.33, 14], [0, 0, 6.8], [0, 40, 6.8], [40, 0, 6.8], [40, 40, 6.8]]], [7.2, [[19.3, 22.15, 11], [0, 0, 5], [0, 40, 5], [40, 0, 5], [40, 40, 5]]], [9.6, [[18.17, 21.33, 8], [0, 0, 3.2], [0, 40, 3.2], [40, 0, 3.2], [40, 40, 3.2]]], [12, [[18.6, 20, 5]]]];
const K = await library(), { Manifold } = K;
const block = (w = 40, d = 40, tall = 14) => Manifold.cube([w, d, tall]), hole = (x, y, r, deep, from = 14) => Manifold.cylinder(deep + 1, r, r, 96).translate([x, y, from - deep]);
const well = () => STEPS.reduce((s, [deep, all]) => s.subtract(Manifold.union(all.map(([x, y, r]) => hole(x, y, r, deep)))), block());
const file = (solid) => stl(triangles(solid)).slice().buffer, words = (bytes) => new TextEncoder().encode(bytes).buffer;
const said = async (solid) => tileFrom(solid instanceof ArrayBuffer ? solid : file(solid));

test('a good block reads without a word, and its steps are where they were drawn', async () => {
  const { ok, notes, tile, size } = await said(well());
  assert.ok(ok);
  assert.deepEqual(notes, []);
  assert.deepEqual(size.map(Math.round), [40, 40, 14]);
  assert.deepEqual(stepsOf(tile).map((v) => +v.toFixed(1)), [1, 0.8, 0.6, 0.4, 0.2, 0]);
});

test('blocks with something wrong say what it is, in plain words', async () => {
  assert.deepEqual((await said(block().subtract(Manifold.union([1, 21].map((x) => Manifold.cube([17, 42, 9]).translate([x, -1, 6])))))).notes, [], 'a wall along one whole side is fine');
  const bars = (wide) => Manifold.union(Array.from({ length: 10 }, (_, i) => Manifold.cube([4 - wide, 42, 9]).translate([i * 4 + wide, -1, 6]))), cases = [
    [block(), false, /top is flat/], [block().subtract(hole(20, 20, 9, 20)), true, /all the way through/], [block().subtract(bars(0.5)), true, /thinner than 0.8 mm/],
    [well().scale(1 / 25.4), true, /another unit/], [well().scale(0.1), true, /another unit/], [well().scale([0.75, 1, 1]), true, /30.0 x 40.0 mm instead of 40 x 40/],
    [block().subtract(hole(3, 20, 9, 8)), true, /sides don't match/], [well().rotate([-90, 0, 0]), true, /lying on its side/], [well().rotate([180, 0, 0]), true, /underside/],
    [well().subtract(Manifold.cube([30, 50, 3]).translate([5, -5, 1])), true, /hollow where you can't see it/], [well().subtract(Manifold.cube([36, 36, 1.4]).translate([2, 2, 0.3])), true, /hollow where you can't see it/],
  ];
  for (const [solid, ok, why] of cases) { const got = await said(solid); assert.equal(got.ok, ok, `${why} ${got.notes}`); assert.match(got.notes.join(' '), why); }
});

test('a file of any size is read in parts, and a copy that stopped halfway says so', async () => {
  // Two million triangles, like a wavy top saved with the finest setting: 105 MB.
  const n = 1024, view = new DataView(new ArrayBuffer(84 + 50 * (2 * n * n + 2))), at = (i, j) => [(40 * i) / n, (40 * j) / n, 9 + 5 * Math.sin((6 * Math.PI * i) / n) * Math.sin((4 * Math.PI * j) / n)];
  let k = 0;
  const put = (...corners) => { corners.forEach((c, i) => c.forEach((v, j) => view.setFloat32(84 + 50 * k + 12 + 12 * i + 4 * j, v, true))); k++; };
  put([0, 0, 0], [40, 40, 0], [40, 0, 0]);
  put([0, 0, 0], [0, 40, 0], [40, 40, 0]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { put(at(i, j), at(i + 1, j), at(i + 1, j + 1)); put(at(i, j), at(i + 1, j + 1), at(i, j + 1)); }
  view.setUint32(80, k, true);
  const got = await tileFrom(new Blob([view.buffer]));
  assert.ok(got.ok);
  assert.ok(Math.abs(mean(got.tile) - 0.5) < 0.01, `${mean(got.tile)}`);
  const small = new Uint8Array(file(well()));
  const half = await tileFrom(small.slice(0, small.length / 2).buffer);
  assert.equal(half.ok, false);
  assert.match(half.notes[0], /Part of this file is missing/);
  const wordy = `solid well\n${'facet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\n'.repeat(60000)}endsolid`;
  assert.match((await tileFrom(words(wordy))).notes[0], /flat/, 'written-out files are read in parts too');
  await assert.rejects(tileFrom(Object.assign(new Blob(['x']), { slice: () => ({ arrayBuffer: () => Promise.reject(new Error('gone')) }) })), /can't be read right now/);
});

test('turning, flipping and other units give the same pattern', async () => {
  const good = (await said(well())).tile;
  for (const solid of [well().scale(0.1), well().scale(1 / 25.4), well().translate([-300, 50, 7])]) assert.ok(mean((await said(solid)).tile.map((v, k) => Math.abs(v - good[k]))) < 0.01);
  for (const solid of [well().rotate([-90, 0, 0]), well().rotate([0, 90, 0]), well().rotate([180, 0, 0])]) assert.ok(Math.abs(mean((await said(solid)).tile) - mean(good)) < 0.01);
});

test('3MF, OBJ and written-out STL files work too, and other files say what to do', async () => {
  const { points, faces } = triangles(well()), good = (await said(well())).tile, same = async (bytes) => { const got = await tileFrom(bytes); assert.deepEqual(got.notes, []); assert.ok(mean(got.tile.map((v, k) => Math.abs(v - good[k]))) < 0.002); };
  await same(words(`# made by hand\n${points.map((p) => `v ${p.join(' ')}`).join('\n')}\n${faces.map((f) => `f ${f.map((i) => i + 1).join(' ')}`).join('\n')}\n`));
  await same(words(`solid well\n${faces.map((f) => `facet normal 0 0 0\nouter loop\n${f.map((i) => `vertex ${points[i].join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid well\n`));
  const { threeMF } = await import('../site/js/files3d.js');
  await same((await threeMF('well', [{ name: 'well', mesh: triangles(well()), at: [0, 0] }])).slice().buffer);
  for (const [bytes, why] of [['ISO-10303-21;\nHEADER;', /Save As Mesh/], ['PK\x03\x04 a fusion file', /Fusion project/], ['hello', /no shape/], ['', /no shape/], [`solid x\nfacet\nvertex 0 0 nan\nvertex 1 0 0\nvertex 0 1 0`, /no shape/], ['v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9\n', /no shape/], ['v 0 0 0\nv 40 0 0\nv 0 40 0\nf 1 2 3\n', /flat/]]) { const got = await tileFrom(words(bytes)); assert.ok(!got.ok && why.test(got.notes[0]), `${bytes.slice(0, 20)}: ${got.notes}`); }
});

// ---------- on a sculpture ----------

const map = paintingMap(), readings = readingsFor(PAINTS), mine = packTile(roundSteps()), PHOTO = 'data:image/png;base64,AA';
const build = async (set, marks = [], spacing = quick(START.size)) => sculpt(await library(), map, readings, { ...START, ...set }, spacing, { marks, mine });

test('lines stay thick enough to print, in big blobs and in slim ones', async () => {
  for (const pattern of ['layers', 'ripples', 'stars', 'whirlpool', 'mine']) {
    const made = await build({ pattern }, [], 0.45);
    for (const one of made.areas) assert.ok(thinLines(made.frame, one) < 0.05, `${pattern}: ${(100 * thinLines(made.frame, one)).toFixed(1)}% of the lines are under 0.8 mm`);
  }
});

test('smooth stays plain, rough gets the pattern, and rougher goes deeper', async () => {
  const { areas } = look(await library(), { map, readings, marks: [], set: START }), which = areas.findIndex((a) => a.color === 1), { from, to } = areas[which].rows[0];
  for (const pattern of ['lace', 'stars', 'mine']) {
    const deep = async (felt) => { const { tops, seen } = (await build({ pattern }, [{ kind: 'slide', from, to, dips: Array(64).fill(felt) }])).areas[which].carved; return tops.reduce((sum, z, k) => sum + z - seen[k], 0); };
    const [smooth, rough, rougher] = await Promise.all([0, 68, 95].map(deep));
    assert.equal(smooth, 0, pattern);
    assert.ok(rough > 1000 && rougher > 1.25 * rough, `${pattern}: ${rough.toFixed(0)} and ${rougher.toFixed(0)}`);
  }
});

test('the files for Fusion have a layer for every step of a pattern', async () => {
  const layers = flatLayers(await build({ pattern: 'stars' })), names = layers.map((l) => l.name), svg = toSVG(layers, () => '#112233'), dxf = toDXF(layers);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((n) => /^P\d+F?_(OUTLINE|PATTERN_\d+-\dMM)$/.test(n)), names.join(' '));
  assert.ok(names.filter((n) => /^P1F_PATTERN/.test(n)).length === 4, 'four screens, so four depths');
  assert.equal(svg.match(/<g id=/g).length, layers.length);
  assert.equal(new Set(dxf.split('\r\n').filter((l) => /^P\d/.test(l))).size, layers.length);
});

test('a pattern somebody made is saved with the project, and can be taken back', () => {
  const work = { ...fresh(), photo: PHOTO, mine: { name: 'Waves', tile: mine, notes: ['One note.'] }, set: { ...START, pattern: 'mine' } };
  const back = fromFile(JSON.stringify(JSON.parse(toFile(work, { mine: [], off: [] }, []))), 'a.json').pieces[0].work;
  assert.deepEqual([back.mine, back.set.pattern], [work.mine, 'mine']);
  const history = new History();
  history.note(work);
  history.note({ ...work, set: { ...work.set, pattern: 'lace' } });
  assert.deepEqual([history.back().set.pattern, history.back().mine], ['mine', null]);
  assert.deepEqual(history.forward().mine, work.mine);
});

test('a damaged pattern falls back to the deep lace', () => {
  for (const [pattern, own, want] of [['mine', null, 'lace'], ['mine', { name: 'x', tile: 'AAAA' }, 'lace'], ['mine', { name: 7, tile: mine, notes: 'no' }, 'mine'], ['holes', null, 'lace'], ['toString', null, 'lace'], ['stars', null, 'stars']]) {
    const work = checkedWork({ ...fresh(), mine: own, set: { ...START, pattern } });
    assert.equal(work.set.pattern, want);
    assert.ok(work.mine === null || (work.mine.name === '' && !work.mine.notes.length));
  }
});
