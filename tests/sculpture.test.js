import assert from 'node:assert/strict';
import test from 'node:test';
import { openEdges, triangles } from '../site/js/files3d.js';
import { layPlates, PRINTERS } from '../site/js/plates.js';
import { fileName, namePlates, partsToPrint, printSet, sortPlates } from '../site/js/print-set.js';
import { whole } from '../site/js/solids.js';
import { quick, sculpt, START } from '../site/js/sculpture.js';
import { BLACK, SPOOLS } from '../site/js/spools.js';
import { pinsAndNumber } from '../site/js/blobs.js';
import { drooping, hanging, library, mapOf, middleOf, NONE, painting, paintingMap, PAINTS, placed, readingsFor, SHARES, sunkIn, thinLines } from './helpers.js';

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
    assert.equal(holes, made.pins.count + made.pins.slim);
  }
});

test('the plate closes around every pin, also in a slim shape at the edge', async () => {
  // A round shape with an ear on each side, slimmer than a printed pin.
  const K = await library(), ears = mapOf((x, y) => { const d = Math.hypot(x - 0.5, 0.75 * (y - 0.55)); return d < 0.25 ? 0 : d < 0.262 && Math.abs(y - 0.55) < 0.14 ? (x < 0.5 ? 1 : 2) : NONE; }, 640, 480);
  for (const size of [170, 100]) {
    const set = { ...START, size, laceDepth: 0 }, made = sculpt(K, ears, [0, 1, 2].map(() => SHARES), set, quick(size), { must: [0, 1, 2] }), plate = made.parts.find((p) => p.id === 'plate');
    for (const a of made.areas) for (const p of pinsAndNumber(a.drawn, set.pin).pins) {
      const hole = (p.wide + set.fit) / 2, ring = K.Manifold.cylinder(2, hole + 0.7, hole + 0.7, 32).subtract(K.Manifold.cylinder(2, hole + 0.1, hole + 0.1, 32)).translate([p.x, p.y, 0.5]);
      assert.ok(ring.intersect(plate.solid).volume() > 0.97 * ring.volume(), `a ${p.wide} mm pin with ${p.room.toFixed(1)} mm of room`);
    }
  }
});

test('lace lines are thick enough to print, step down, and open into deeper layers', async () => {
  const made = sculpt(await library(), map, readings, START);
  for (const one of made.areas) assert.ok(thinLines(made.frame, one) < 0.02, `${(100 * thinLines(made.frame, one)).toFixed(1)}% of the lines are under 0.8 mm`);
  // Two ledges of 1 mm in the outer lace, then open rooms, down to a finer lace.
  assert.ok(Math.abs(Math.max(...made.areas.map((one) => sunkIn(one).reduce((m, v) => Math.max(m, v), 0))) - 2) < 0.01);
  const [big] = made.areas, deepest = big.carved.tops.reduce((most, z, k) => Math.max(most, z - big.carved.seen[k]), 0);
  assert.ok(big.carved.rooms.length >= 2 && deepest > 14, `${big.carved.rooms.length} layers, ${deepest.toFixed(1)} mm deep`);

});

test('the foot of the plate fits the slot in the base', async () => {
  const K = await library(), made = await build({ fit: 0.3 }), part = (id) => made.parts.find((p) => p.id === id);
  const plate = placed(part('plate')), base = placed(part('base')), foot = plate.intersect(K.Manifold.cube([400, 400, 12], true).translate([0, 0, 6.5])).boundingBox();
  assert.ok(made.slot.wide - (foot.max[0] - foot.min[0]) > 0.3 && made.slot.wide - (foot.max[0] - foot.min[0]) < 0.9);
  assert.ok(Math.abs(made.slot.thick - (foot.max[1] - foot.min[1]) - 0.6) < 0.05);
  assert.ok(foot.min[2] >= 2.6 && foot.min[2] < 3.3, 'it reaches the bottom of the slot');
  assert.ok(base.volume() > 1000);
});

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

test('parts print without supports: every layer rests on the one below', async () => {
  for (const set of [{}, { shape: 'hills', size: 150 }]) for (const p of (await build(set)).parts) {
    const { most, all, floating } = hanging(p.solid);
    assert.ok(most < 12 && all < 60 && floating === 0, `${set.shape || 'puffy'} part ${p.id}: ${most.toFixed(1)} mm² hangs in one layer, ${all.toFixed(1)} in all, ${floating} floating`);
    assert.ok(drooping(p.solid) < 0.04, `part ${p.id}: ${(100 * drooping(p.solid)).toFixed(1)}% faces down`);
  }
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

test('every file is in the download once, also when the pins need two plates', async () => {
  const made = await build({ size: 95 }), items = partsToPrint(made, [BLACK, BLACK, BLACK, BLACK], BLACK), half = items.length >> 1, pins = items.filter((i) => i.name === 'pin');
  const plates = [[...items.slice(0, half), pins[0]], [...items.slice(half), pins[0]]].map((list) => ({ roll: BLACK, items: list.map((i) => ({ ...i, box: i.solid.boundingBox(), at: [100, 100], turned: false })) }));
  const bytes = await printSet({ title: 'twice', plates: namePlates(plates, () => 'Black') }), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), names = [];
  for (let at = bytes.length - 22, n = view.getUint16(at + 10, true), k = view.getUint32(at + 16, true); n--; k += 46 + view.getUint16(k + 28, true) + view.getUint16(k + 30, true) + view.getUint16(k + 32, true)) names.push(new TextDecoder().decode(bytes.subarray(k + 46, k + 46 + view.getUint16(k + 28, true))));
  assert.equal(new Set(names).size, names.length, names.join('\n'));
  assert.equal(names.filter((n) => n.endsWith('.stl')).length, new Set(items.map((i) => i.name)).size);
});

test('a crumb that comes loose is left out', async () => {
  const { Manifold } = await library(), got = whole(Manifold.cube([20, 20, 3]).add(Manifold.cube([1, 1, 1]).translate([30, 0, 0])));
  assert.equal(got.decompose().length, 1);
  assert.ok(Math.abs(got.volume() - 1200) < 0.01);
});

test('a part that is too big for the bed is reported', () => {
  const box = { min: [0, 0, 0], max: [300, 50, 10] };
  assert.equal(layPlates([{ roll: BLACK, box }], PRINTERS.u1).tooBig.length, 1);
});

test('the painting helper has the size it says', () => assert.equal(painting().data.length, 4 * 240 * 180));

test('names of any kind become names every computer accepts', () => {
  const names = { 'Sun: 50% <red>': 'Sun 50% red', '../../etc': 'etc', '...': 'sculpture', '': 'sculpture', '🎨 sun. ': '🎨 sun', CON: 'CON_', 'a\nb\u0000': 'ab' };
  for (const [from, to] of Object.entries(names)) assert.equal(fileName(from), to);
  assert.equal([...fileName('🌞'.repeat(200))].length, 60);
  assert.equal(fileName('..', 'roll'), 'roll');
});
