import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { test } from 'node:test';
import { BASE, DESIGNS, FLOOR, PRINTERS, SIDE, STEP, TALL, build, plan, tiles } from '../docs/js/designs.js';
import { openEdges, stl, threeMF, triangles, zip } from '../docs/js/files3d.js';
import { lineStrength, outlines, ringArea } from '../docs/js/pattern.js';
import { read } from '../docs/js/readings.js';
import { Shapes } from '../docs/js/shapes.js';
import { BLACK, WHITE, choose } from '../docs/js/spools.js';
import { FOOT, foot } from '../tools/make-foot.js';
import { kernelReady, madeUpScan } from './helpers.js';

const scan8 = read(madeUpScan()), scan4 = read(madeUpScan({ spots: 4 }));
const options = (scan, more) => ({ design: 'stamps', scan, spools: choose(scan, more.most ?? Infinity), base: WHITE, title: 'Test', ...more });

test('outlines of a disk have the right area and direction', () => {
  const n = 101, grid = new Float64Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) grid[j * n + i] = 30 - Math.hypot(i - 50, j - 50);
  const [ring, ...rest] = outlines(grid, n, 0, 50);
  assert.equal(rest.length, 0);
  assert.ok(Math.abs(ringArea(ring) - Math.PI * 900) < 5);
});

test('a pattern keeps its left and right, top and bottom the same', () => {
  const n = 61, g = lineStrength(scan8.art[1], n);
  for (let j = 0; j < n; j += 7) for (let i = 0; i < n; i += 7) assert.ok(Math.abs(g[j * n + i] - g[(n - 1 - j) * n + n - 1 - i]) < 1e-9);
});

test('every design prints every pattern once and never needs too many filaments', () => {
  for (const design of Object.keys(DESIGNS)) for (const scan of [scan8, scan4]) for (const base of [WHITE, BLACK]) for (const loose of [false, true]) for (const printer of Object.keys(PRINTERS)) {
    if (printer === 'one' && (design === 'panel' || design === 'numbers')) {
      assert.throws(() => plan(options(scan, { design, printer })), /several filaments/);
      continue;
    }
    const plates = plan(options(scan, { design, base, loose, printer }));
    const seen = plates.flatMap((p) => p.tiles.map((t) => t.side + t.spot)).sort();
    assert.deepEqual(seen, tiles(scan, choose(scan)).map((t) => t.side + t.spot).sort());
    for (const p of plates) assert.ok(p.load.length <= Math.max(2, PRINTERS[printer].slots), `${design} loads ${p.load.length}`);
  }
});

test('four filaments make one print', () => {
  for (const design of Object.keys(DESIGNS)) assert.equal(plan(options(scan8, { design, most: 3 })).length, 1);
});

// One row or one card of each, which has every feature and stays quick.
for (const design of [...Object.keys(DESIGNS), 'loose stamps']) {
  test(`${design}: closed shapes of the right size, standing on the bed`, async () => {
    const S = new Shapes(await kernelReady()), loose = design === 'loose stamps';
    const [plate] = plan(options(scan4, { design: loose ? 'stamps' : design, loose }));
    if (plate.items) { plate.items = plate.items.slice(0, 1); plate.tiles = plate.items[0]; }
    else if (design === 'numbers') { plate.tiles = plate.tiles.filter((t) => t.spot === 1); plate.to = plate.from + 1; }
    const { parts, size } = build(S, plate);
    for (const p of parts) {
      const mesh = triangles(p.solid);
      assert.equal(openEdges(mesh), 0, `${p.name} has open edges`);
      const { min, max } = p.solid.boundingBox();
      assert.ok(p.slot === 1 && min[2] > -1e-6 || Math.abs(min[2] - BASE) < 1e-6);
      assert.ok(max[2] <= TALL + 1e-6);
      assert.ok(min[0] > -1e-6 && max[0] <= Math.max(size[0], SIDE) + 1e-6);
      if (p.slot > 1) assert.ok(max[2] >= BASE + FLOOR + STEP);
    }
    const [base, ...colors] = parts;
    for (const c of colors) assert.ok(base.solid.intersect(c.solid).volume() < 1e-6, 'color overlaps the base');
  });
}

test('the two halves of a stamp sheet stay joined until they are snapped', async () => {
  const S = new Shapes(await kernelReady()), [plate] = plan(options(scan4, { most: 3 }));
  assert.equal(build(S, plate).parts[0].solid.decompose().length, 1);
});

test('files hold what went in', async () => {
  const K = await kernelReady(), mesh = triangles(K.Manifold.cube([10, 20, 30]));
  const raw = stl(mesh);
  assert.equal(new DataView(raw.buffer).getUint32(80, true), 12);
  assert.equal(raw.length, 84 + 12 * 50);
  const file = Buffer.from(await threeMF({ title: 'A & "B"', at: [5, 6], parts: [{ name: 'one', slot: 1, mesh }, { name: 'two', slot: 3, mesh }] }));
  const names = [], bodies = {};
  for (let at = 0; file.readUInt32LE(at) === 0x04034b50;) {
    const packed = file.readUInt32LE(at + 18), long = file.readUInt16LE(at + 26), name = file.toString('utf8', at + 30, at + 30 + long);
    names.push(name);
    bodies[name] = inflateRawSync(file.subarray(at + 30 + long, at + 30 + long + packed)).toString();
    at += 30 + long + packed;
  }
  assert.deepEqual(names, ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model', 'Metadata/model_settings.config']);
  assert.equal(bodies['3D/3dmodel.model'].match(/<triangle /g).length, 24);
  assert.match(bodies['3D/3dmodel.model'], /A &amp; &quot;B&quot;/);
  assert.match(bodies['Metadata/model_settings.config'], /key="extruder" value="3"/);
  assert.ok((await zip([['a.txt', 'hello']])).length > 100);
});

test('the sensor board, its plug and the lid fit in the foot', async () => {
  const K = await kernelReady(), { body, lid, eye, middle, size } = foot(K), f = FOOT;
  const box = (x, y, z, w, d, h) => K.Manifold.cube([w, d, h]).translate([x, y, z]);
  const x = f.end + f.play;
  const things = {
    board: box(x, f.wall + f.play, f.rails + 0.01, ...f.board),
    lights: box(eye - 1.5, middle - 4.5, f.rails - 1, 3, 9, 1),
    plug: box(x + f.board[0] - 11, middle - 8.5, f.rails - 6, 12, 17, 6),
    view: K.Manifold.cylinder(f.rails - 1, 4.9, 0.6, 48).translate([eye, middle, 0]),
  };
  const closed = lid.mirror([0, 1, 0]).mirror([0, 0, 1]).translate([0, 0, size[2] + f.lid]);
  for (const [name, thing] of Object.entries(things)) {
    assert.ok(thing.intersect(body).volume() < 1e-6, `${name} hits the foot`);
    assert.ok(thing.intersect(closed).volume() < 1e-6, `${name} hits the lid`);
  }
  assert.ok(closed.intersect(body).volume() < 1e-6);
});
