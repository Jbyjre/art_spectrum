import assert from 'node:assert/strict';
import test from 'node:test';
import { openEdges, triangles } from '../site/js/files3d.js';
import { opened } from '../site/js/grid.js';
import { layPlates, PRINTERS } from '../site/js/plates.js';
import { partsToPrint, sortPlates } from '../site/js/print-set.js';
import { quick, sculpt, START } from '../site/js/sculpture.js';
import { BLACK, SPOOLS } from '../site/js/spools.js';
import { library, painting, paintingMap, PAINTS, placed, readingsFor } from './helpers.js';

const map = paintingMap(), readings = readingsFor(PAINTS);
const build = async (set) => { const full = { ...START, ...set }; return sculpt(await library(), map, readings, full, quick(full.size)); };
const SETS = {
  'puffy blobs': {}, 'puffy blobs, small': { size: 95 }, 'puffy blobs, large and stepped': { size: 240, step: 24, title: 'Lake & house' },
  'puffy blobs, front only': { backs: false, laceDepth: 0 }, 'puffy blobs, filament pins': { pin: { diameter: 1.75, most: 2 } },
  'soft hills': { shape: 'hills', size: 150 }, 'soft hills, small and steep': { shape: 'hills', size: 95, rise: 1.3, laceDepth: 7 },
};

for (const [name, set] of Object.entries(SETS)) {
  test(`${name}: every part is one closed piece, and nothing overlaps when it's together`, async () => {
    const made = await build(set), there = made.parts.map(placed);
    assert.equal(new Set(made.parts.filter((p) => p.color >= 0).map((p) => p.color)).size, 4, 'every color has a part');
    made.parts.forEach((p) => {
      assert.equal(p.solid.status(), 'NoError');
      assert.equal(openEdges(triangles(p.solid)), 0, `part ${p.id} is closed`);
      assert.equal(p.solid.decompose().length, 1, `part ${p.id} is one piece`);
      assert.ok(Math.abs(p.solid.boundingBox().min[2]) < 0.01, `part ${p.id} sits on the bed`);
    });
    for (let a = 0; a < there.length; a++) {
      for (let b = a + 1; b < there.length; b++) {
        const both = there[a].intersect(there[b]).volume();
        // Flat faces that touch can share a film thinner than a thousandth of a mm.
        assert.ok(both < 3, `${made.parts[a].id} and ${made.parts[b].id} share ${both.toFixed(2)} cubic mm`);
      }
    }
  });
}

const area = (ring) => ring.reduce((sum, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return sum + x * v - u * y; }, 0) / 2;

test('pins fit their holes, and solid plastic is left over every hole', async () => {
  const K = await library();
  for (const set of [{}, { size: 95 }, { shape: 'hills', size: 95 }]) {
    const made = await build(set), pin = made.pins.solid.boundingBox(), long = pin.max[0] - pin.min[0], thick = pin.max[1] - pin.min[1];
    assert.ok(Math.abs(long - made.pins.long) < 1e-3 && thick <= 4.001 && thick > 3.95);
    let holes = 0;
    for (const p of made.parts.filter((one) => one.color >= 0 && one.side !== 'back')) {
      // Halfway up a pin hole there is no lace yet, so every gap is a hole.
      for (const ring of p.solid.slice(1.5).toPolygons().filter((r) => area(r) < 0)) {
        const plug = new K.CrossSection([[...ring].reverse()], 'NonZero').extrude(1.4).translate([0, 0, 5.05]);
        assert.ok(plug.subtract(p.solid).volume() < 0.01 * plug.volume(), `part ${p.id}`);
        holes++;
      }
    }
    assert.equal(holes, made.pins.count);
  }
});

test('lace lines are thick enough to print, and sink in steps as deep as asked', async () => {
  const made = await build({}), { frame } = made, s = frame.spacing;
  let deepest = 0;
  made.areas.forEach((one) => {
    const { round, sunk } = one.blob, standing = one.mask.map((v, k) => (v && sunk[k] < 0.5 ? 1 : 0)), ink = standing.reduce((n, v) => n + v, 0);
    const wide = opened(standing, frame.nx, frame.ny, 0.45 / s).reduce((n, v, k) => n + (v && standing[k] ? 1 : 0), 0);
    assert.ok(wide / ink > 0.97, `${(100 * (1 - wide / ink)).toFixed(1)}% of the lines are under 0.9 mm`);
    deepest = Math.max(deepest, ...sunk);
    assert.ok(round.length === sunk.length);
  });
  assert.ok(Math.abs(deepest - 6) < 0.01);
});

test('the foot of the plate fits the slot in the base', async () => {
  const K = await library(), made = await build({ fit: 0.3 }), part = (id) => made.parts.find((p) => p.id === id);
  const plate = placed(part('plate')), base = placed(part('base')), foot = plate.intersect(K.Manifold.cube([400, 400, 12], true).translate([0, 0, 6.5])).boundingBox();
  assert.ok(made.slot.wide - (foot.max[0] - foot.min[0]) > 0.3 && made.slot.wide - (foot.max[0] - foot.min[0]) < 0.9);
  assert.ok(Math.abs(made.slot.thick - (foot.max[1] - foot.min[1]) - 0.6) < 0.05);
  assert.ok(foot.min[2] >= 2.6 && foot.min[2] < 3.3, 'it reaches the bottom of the slot');
  assert.ok(base.volume() > 1000);
});

// The middle of the weight, from the volume under every triangle.
function middleOf(solids) {
  const sum = [0, 0, 0, 0];
  for (const solid of solids) {
    const { points, faces } = triangles(solid);
    for (const f of faces) {
      const [a, b, c] = f.map((v) => points[v]), six = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      sum[3] += six;
      for (let k = 0; k < 3; k++) sum[k] += (six * (a[k] + b[k] + c[k])) / 4;
    }
  }
  return sum.slice(0, 3).map((v) => v / sum[3]);
}

test('it stands steady: the weight stays over the base when tipped 12 degrees any way', async () => {
  // Leaning art: everything heavy is on the right, and only the left touches down.
  const n = 80, lean = { width: n, height: n, labels: Uint8Array.from({ length: n * n }, (_, k) => { const x = k % n, y = Math.floor(k / n); return y < 45 && x > 20 && x < 78 ? 0 : x > 8 && x < 34 && y >= 45 && y < 78 ? 1 : 255; }) };
  const K = await library();
  for (const [art, colors, set] of [[map, readings, {}], [map, readings, { backs: false, size: 100 }], [lean, readings.slice(0, 2), {}], [lean, readings.slice(0, 2), { step: 24, backs: false }]]) {
    const all = { ...START, ...set }, made = sculpt(K, art, colors, all, quick(all.size)), [x, y, z] = middleOf(made.parts.map(placed));
    const { min, max } = placed(made.parts.find((p) => p.id === 'base')).boundingBox(), wide = (max[0] - min[0]) / 2, deep = (max[1] - min[1]) / 2;
    const lean12 = z * Math.tan((12 * Math.PI) / 180), offX = Math.abs(x - (max[0] + min[0]) / 2), offY = Math.abs(y - (max[1] + min[1]) / 2);
    assert.ok(((offX + lean12) / wide) ** 2 + (offY / deep) ** 2 < 1 && (offX / wide) ** 2 + ((offY + lean12 * 0.6) / deep) ** 2 < 1, `${JSON.stringify(set)} weight ${[x, y, z].map(Math.round)} base ${Math.round(wide)} x ${Math.round(deep)} off ${offX.toFixed(1)}, ${offY.toFixed(1)}`);
  }
});

// How much of the skin faces down steeply enough to droop, above the pin holes.
function drooping(solid) {
  const { points, faces } = triangles(solid);
  let steep = 0, all = 0;
  for (const f of faces) {
    const [a, b, c] = f.map((v) => points[v]), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...n);
    all += size;
    if (n[2] < -0.75 * size && Math.max(a[2], b[2], c[2]) > 5.1) steep += size;
  }
  return steep / all;
}

test('parts print without supports: only the shallow lace on upright walls faces down', async () => {
  for (const p of (await build({})).parts) assert.ok(drooping(p.solid) < 0.002, `part ${p.id}`);
  for (const p of (await build({ shape: 'hills', size: 150, laceDepth: 0 })).parts) assert.ok(drooping(p.solid) < 0.002, `part ${p.id}`);
  for (const p of (await build({ shape: 'hills', size: 150 })).parts) assert.ok(drooping(p.solid) < 0.03, `part ${p.id}`);
});

test('nothing is drawn when no color covers enough', async () => {
  const K = await library(), empty = { ...map, labels: map.labels.map(() => 255) };
  assert.equal(sculpt(K, empty, readings, START, quick(170)), null);
});

test('plates hold one filament each, inside the bed, with room between parts', async () => {
  const made = await build({}), rolls = SPOOLS.slice(0, 4), items = partsToPrint(made, rolls, BLACK);
  for (const [id, printer] of Object.entries(PRINTERS)) {
    const { plates, tooBig } = sortPlates(items, printer);
    assert.equal(tooBig.length, 0, id);
    assert.equal(plates.reduce((n, p) => n + p.items.length, 0), items.length);
    for (const plate of plates) {
      const boxes = plate.items.map(({ box: { min, max }, at: [x, y], turned }) => (turned ? [x - max[1], y + min[0], x - min[1], y + max[0]] : [x + min[0], y + min[1], x + max[0], y + max[1]]));
      boxes.forEach((a, i) => {
        assert.ok(a[0] > 5 && a[1] > 5 && a[2] < printer.bed[0] - 5 && a[3] < printer.bed[1] - 5, `${id}: inside the bed`);
        boxes.slice(i + 1).forEach((b) => assert.ok(a[2] + 5 < b[0] || b[2] + 5 < a[0] || a[3] + 5 < b[1] || b[3] + 5 < a[1], `${id}: apart`));
      });
    }
  }
});

test('a part that is too big for the bed is reported', () => {
  const box = { min: [0, 0, 0], max: [300, 50, 10] };
  assert.equal(layPlates([{ roll: BLACK, box }], PRINTERS.u1).tooBig.length, 1);
});

test('the painting helper has the size it says', () => assert.equal(painting().data.length, 4 * 240 * 180));
