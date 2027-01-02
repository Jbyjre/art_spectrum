import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openEdges, triangles } from '../site/js/files3d.js';
import { opening, startOrder, tipping } from '../site/js/parts-list.js';
import { betterStand, frontFirst, layPlates, planFor, PRINTERS } from '../site/js/plates.js';
import { facts, fileName, namePlates, partsToPrint, printSet } from '../site/js/print-set.js';
import { settingsFor, tips } from '../site/js/slicers.js';
import { whole } from '../site/js/solids.js';
import { quick, sculpt, START } from '../site/js/sculpture.js';
import { BLACK, fullName, SPOOLS } from '../site/js/spools.js';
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

// Where a part lies on its plate, as [left, front, right, back].
const lying = ({ box: { min, max }, at: [x, y], turn }) => {
  const ways = [([a, b]) => [a, b], ([a, b]) => [-b, a], ([a, b]) => [-a, -b], ([a, b]) => [b, -a]], [p, q] = [min, max].map(ways[turn]);
  return [x + Math.min(p[0], q[0]), y + Math.min(p[1], q[1]), x + Math.max(p[0], q[0]), y + Math.max(p[1], q[1])];
};

test('a plan for every printer: all parts once, inside the bed and apart, and no more colors than toolheads', async () => {
  const made = await build({}), rolls = SPOOLS.slice(0, 4), items = partsToPrint(made, rolls, BLACK), known = new Map();
  const ready = items.map((i) => ({ ...i, ...(known.get(i.solid) || known.set(i.solid, facts(i.solid, true)).get(i.solid)) }));
  const done = {};
  for (const id of Object.keys(PRINTERS)) {
    const { plates, tooBig, done: end } = planFor(ready, id);
    done[id] = end;
    assert.equal(tooBig.length, 0, `${id}: everything fits`);
    assert.deepEqual(plates.flatMap((p) => p.items.map((i) => i.name)).sort(), items.map((i) => i.name).sort(), `${id}: every part once`);
    for (const plate of plates) {
      const { bed: [wide, deep], tools } = PRINTERS[plate.printer], used = new Set(plate.items.map((i) => i.roll)), K = plate.items[0].solid;
      assert.ok(used.size <= tools && plate.heads.length === tools && [...used].every((roll) => plate.heads.includes(roll)), `${id}: a toolhead for each color`);
      const shapes = plate.items.map((i) => ({ at: lying(i), flat: i.solid.project().rotate(90 * i.turn).translate(i.at) }));
      shapes.forEach(({ at: [x0, y0, x1, y1], flat }, i) => {
        assert.ok(x0 >= 5 && y0 >= 5 && x1 <= wide - 5 && y1 <= deep - 5, `${id}: ${plate.items[i].name} is inside the bed`);
        if (used.size > 1) assert.ok(x1 <= wide - 55 || y1 <= deep - 55, `${id}: ${plate.items[i].name} leaves the corner for the tower free`);
        const roomy = flat.offset(4, 'Round');
        shapes.slice(i + 1).forEach((other, k) => assert.ok(roomy.intersect(other.flat).area() < 1, `${id}: ${plate.items[i].name} and ${plate.items[i + 1 + k].name} lie apart`));
      });
      assert.ok(K && plate.minutes > 1 && plate.grams > 0.5);
    }
    // Two printers run at the same time, and each has one plate after the other.
    for (const printer of new Set(plates.map((p) => p.printer))) plates.filter((p) => p.printer === printer).reduce((free, p) => { assert.ok(p.start >= free, `${id}: one plate at a time`); return p.start + p.minutes; }, 0);
    assert.ok(Math.abs(end - Math.max(...plates.map((p) => p.start + p.minutes))) < 0.01);
  }
  assert.ok(done.both < 0.75 * Math.min(done.u1, done.mk4), `two printers are faster: ${Object.entries(done).map(([id, m]) => `${id} ${Math.round(m)}`).join(', ')} minutes`);
});

test('the print files carry the settings each printer needs, and name the right toolhead for every part', async () => {
  const made = await build({}), items = partsToPrint(made, SPOOLS.slice(0, 4), BLACK).map((i) => ({ ...i, ...facts(i.solid, true) })), own = readFileSync(new URL('../site/vendor/mk4.txt', import.meta.url), 'utf8');
  const [u1, mk4, other] = ['u1', 'mk4', 'other'].map((id) => { const [plate] = planFor(items, id).plates; return { plate, ...settingsFor({ ...plate, items: plate.items.map((i) => ({ ...i, mesh: triangles(i.solid) })) }, 'Plate 1', own) }; });
  const text = ({ files }, name) => files.find(([file]) => file === `Metadata/${name}`)[1];

  // Snapmaker Orca: one filament for each toolhead, and a list of what differs from its own preset.
  const project = JSON.parse(text(u1, 'project_settings.config')), { heads } = u1.plate;
  for (const key of ['filament_colour', 'filament_settings_id', 'filament_type', 'filament_diameter', 'nozzle_diameter']) assert.equal(project[key].length, 4, key);
  assert.deepEqual(project.filament_colour, heads.map((roll) => (roll?.hex || '#ffffff').toUpperCase()));
  for (const key of project.different_settings_to_system[0].split(';')) assert.ok(key in project, `${key} is set`);
  assert.equal(project.different_settings_to_system.length, 6, 'print, four filaments, printer');
  const tools = [...text(u1, 'model_settings.config').matchAll(/<object id="\d+">\s*<metadata key="name" value="([^"]+)"\/>\s*<metadata key="extruder" value="(\d)"\/>/g)];
  assert.deepEqual(tools.map(([, name, tool]) => [name, heads[tool - 1].id]), u1.plate.items.map((i) => [i.name, i.roll.id]));
  assert.match(u1.metadata.Application, /^BambuStudio-/);

  // PrusaSlicer: the whole list, with the color of this roll, and every triangle accounted for.
  const list = text(mk4, 'Slic3r_PE.config');
  assert.ok(list.includes(`; filament_colour = ${mk4.plate.roll.hex.toUpperCase()}`) && /; printer_model = MK4IS/.test(list) && /; fill_density = 10%/.test(list) && /; support_material = 0/.test(list));
  const ends = [...text(mk4, 'Slic3r_PE_model.config').matchAll(/lastid="(\d+)"/g)].map(([, n]) => +n + 1);
  assert.deepEqual(ends, mk4.plate.items.map((i) => triangles(i.solid).faces.length));

  assert.deepEqual(other.files, [], 'another printer gets the shapes alone');
});

test('a part that could tip over gets a brim on both printers, and the others get none', () => {
  // Blocks that are only as detailed as they have to be: the two triangles on the bed, and one corner at the top.
  const block = (name, wide, long, tall) => ({ name, roll: BLACK, box: { min: [0, 0, 0], max: [wide, long, tall] }, mesh: { points: [[0, 0, 0], [wide, 0, 0], [wide, long, 0], [0, long, 0], [0, 0, tall]], faces: [[0, 1, 2], [0, 2, 3], [0, 1, 4]] }, at: [50, 50], turn: 0 });
  const items = [block('part 1F', 8, 8, 9), block('part 2F', 40, 70, 16), block('part 3F', 18, 44, 12), block('part 4F', 8, 73, 11), block('pin', 4, 5, 5), block('base', 20, 20, 20)], own = readFileSync(new URL('../site/vendor/mk4.txt', import.meta.url), 'utf8');
  const brims = (printer, name) => settingsFor({ printer, items, heads: [BLACK], rolls: [BLACK], roll: BLACK }, 'Plate 1', own).files.find(([file]) => file === `Metadata/${name}`)[1].split('<object ').slice(1).map((one) => +(one.match(/key="brim_width" value="(\d)"/)?.[1] || 0));
  assert.ok(Math.abs(tips(items[2]) - 0.842) < 0.001, `${tips(items[2])}`);
  for (const [printer, name] of [['u1', 'model_settings.config'], ['mk4', 'Slic3r_PE_model.config']]) assert.deepEqual(brims(printer, name), [3, 0, 0, 3, 0, 0], printer);
});

test('the start order names every plate once, and every roll before the plate that needs it', async () => {
  const made = await build({}), items = partsToPrint(made, SPOOLS.slice(0, 6), BLACK).map((i) => ({ ...i, ...facts(i.solid, true) }));
  for (const id of ['u1', 'mk4', 'both', 'other']) {
    const plates = namePlates(planFor(items, id).plates, fullName), lines = startOrder(plates, fullName), last = new Map();
    assert.equal(lines.length, plates.length + 1, `${id}: ${lines.join(' ')}`);
    for (const line of lines.slice(0, -1)) {
      const plate = plates.find(({ title }) => line.includes(`Open ${title} and start it`) || line.endsWith(`start ${title}.`)), { printer, heads } = plate, loaded = last.get(printer) || [];
      heads.forEach((roll, k) => { if (!roll) return; if (line.includes(`${fullName(roll)} in toolhead ${k + 1}`) || (heads.length === 1 && line.toLowerCase().includes(`put in ${fullName(roll).toLowerCase()}`))) loaded[k] = roll; assert.equal(loaded[k], roll, `${id}: ${fullName(roll)} is in before ${plate.title}`); });
      last.set(printer, loaded);
    }
    assert.match(lines.at(-1), /^Everything is printed after about \d+ (h|min)/);
  }
  assert.match(tipping('both'), /pins and the plate.+lie flat.+8 mm brim/);
  assert.match(tipping('u1'), /^Small parts print with a brim.+Peel it off by hand\.$/);
  assert.match(tipping('other'), /4 mm brim/);
});

test('with five rolls on the U1 the longest plate comes first, and a stand in a loaded color saves a roll change', async () => {
  const made = await build({}), rolls = SPOOLS.filter((r) => r !== BLACK).slice(0, 4), items = partsToPrint(made, rolls, BLACK).map((i) => ({ ...i, ...facts(i.solid, true), stand: i.roll === BLACK }));
  const plan = planFor(items, 'u1'), { plates } = plan, tip = betterStand(items, 'u1', plan), changes = (list) => list.slice(1).some((p, k) => p.heads.some((roll, h) => roll && roll !== list[k].heads[h]));
  assert.ok(plates.length > 1 && plates.every((p, k) => !k || p.minutes <= plates[k - 1].minutes), plates.map((p) => Math.round(p.minutes)).join(', '));
  assert.ok(changes(plates) && rolls.includes(tip.roll) && !tip.swaps, JSON.stringify(tip));
  const same = items.map((i) => (i.stand ? { ...i, roll: tip.roll } : i)), after = planFor(same, 'u1');
  assert.ok(after.plates.length === tip.plates && !changes(after.plates) && tip.fewer === after.plates.length < plates.length);
  assert.equal(betterStand(same, 'u1', after), null, 'nothing more to win');
  // With a roll in every toolhead, the first of two plates has the whole front, and the second the back.
  const sides = (list) => list.map((p) => [...new Set(p.items.map((i) => !!i.late))]);
  assert.deepEqual(sides(after.plates), [[false], [true]]);
  assert.ok(tip.front && after.plates.every((p) => p.heads.every(Boolean)));
  assert.match(startOrder(namePlates(after.plates, fullName), fullName)[1], /Plate 1 is done\. The whole front is on it.+ Take its parts off and start Plate 2\.$/);
  assert.ok(!frontFirst(plates) && !/whole front/.test(startOrder(namePlates(plates, fullName), fullName).join()));
  for (const id of ['mk4', 'both', 'other']) assert.equal(betterStand(items, id, planFor(items, id)), null, id);
  // The long one is for the night, but not when there is another printer, or when it is short.
  const long = namePlates(plates.map((p) => ({ ...p, minutes: 4 * p.minutes, start: 4 * p.start })), fullName);
  assert.match(startOrder(long, fullName)[0], /start it\. It takes the longest, so it's a good one for the night\.$/);
  assert.ok(!/night/.test([...startOrder(long.slice(0, 1), fullName), ...startOrder(namePlates(planFor(items, 'both').plates.map((p) => ({ ...p, minutes: 900 })), fullName), fullName)].join()));
  assert.match(opening('u1'), /^In Snapmaker Orca, click File, Open Project/);
  assert.equal(opening('both'), opening('u1'));
  assert.equal(opening('mk4') + opening('other'), '');
});

test('every file is in the download once, also when the pins need two plates', async () => {
  const made = await build({ size: 95 }), items = partsToPrint(made, [BLACK, BLACK, BLACK, BLACK], BLACK), half = items.length >> 1, pins = items.filter((i) => i.name === 'pin');
  const plates = [[...items.slice(0, half), pins[0]], [...items.slice(half), pins[0]]].map((list) => ({ printer: 'other', roll: BLACK, rolls: [BLACK], heads: [BLACK], items: list.map((i) => ({ ...i, box: i.solid.boundingBox(), at: [100, 100], turn: 0 })) }));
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
