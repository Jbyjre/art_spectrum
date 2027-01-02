// How far a piece reaches, tried on made-up scenes: a table with a wall behind it and things on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { carried, reach } from '../site/js/reach.js';
import { find } from '../site/js/find.js';
import { inLight } from '../site/js/regions.js';
import { toLab } from '../site/js/color.js';

const W = 150, H = 200, SIZE = 320;

// A camera looks down at a table. Each thing says how tall it is at a spot on the table, or 0.
// Gives how close everything is and the name of what shows at each pixel.
function scene(things, { wall = 2.3, eye = 1 } = {}) {
  const data = new Float32Array(W * H), names = new Array(W * H).fill('wall');
  for (let i = 0; i < W; i++) {
    let low = H;
    for (let z = 0.75; low > 0 && z <= wall; z += 0.004) {
      const x = ((i + 0.5) / W - 0.5) * 0.9 * z;
      let tall = 0, name = 'table';
      for (const t of things) { const v = t.tall(x, z); if (v > tall) { tall = v; name = t.name; } }
      if (z + 0.004 > wall) { tall = 9; name = 'wall'; }
      const top = Math.max(0, Math.round(H * (0.02 + (0.72 * (eye - tall)) / z)));
      for (let j = Math.min(low, H) - 1; j >= top; j--) { data[j * W + i] = 1 / z; names[j * W + i] = name; }
      low = Math.min(low, top);
    }
  }
  return { depth: { width: W, height: H, data }, names };
}
const look = (names, ...seen) => Float32Array.from({ length: SIZE * SIZE }, (_, k) => (seen.includes(names[Math.floor(((Math.floor(k / SIZE) + 0.5) * H) / SIZE) * W + Math.floor((((k % SIZE) + 0.5) * W) / SIZE)]) ? 0.95 : 0.01));
const share = (names, name, { look }) => { let n = 0, all = 0; for (let k = 0; k < SIZE * SIZE; k++) if (names[Math.floor(((Math.floor(k / SIZE) + 0.5) * H) / SIZE) * W + Math.floor((((k % SIZE) + 0.5) * W) / SIZE)] === name) { all++; if (look[k] > 0.5) n++; } return n / all; };
const saw = (one) => ({ look: one, both: one, whole: -2 });

const round = (name, x0, z0, r, tall) => ({ name, tall: (x, z) => { const d = Math.hypot(x - x0, z - z0) / r; return d < 1 ? tall * Math.sqrt(1 - d * d) : 0; } });
const slab = (name, x0, z0, r, tall) => ({ name, tall: (x, z) => (Math.hypot(x - x0, (z - z0) / 1.1) < r ? tall : 0) });
const clay = [slab('ground', 0, 1.3, 0.3, 0.05), round('barn', 0.04, 1.14, 0.12, 0.2), round('peaks', 0, 1.47, 0.16, 0.3)], cup = { name: 'cup', tall: (x, z) => (Math.hypot(x - 0.2, z - 1.95) < 0.08 ? 0.3 : 0) };

test('a gray part that the first network missed comes in with the rest of the piece', () => {
  const { depth, names } = scene(clay), got = reach(saw(look(names, 'ground', 'barn')), depth);
  assert.ok(got.jump, 'it found a piece that stands up');
  for (const part of ['ground', 'barn', 'peaks']) assert.ok(share(names, part, got) > 0.9, `${part}: ${share(names, part, got)}`);
  for (const room of ['table', 'wall']) assert.ok(share(names, room, got) < 0.03, `${room}: ${share(names, room, got)}`);
});

test('a cup behind the piece stays out, also when the first network saw it', () => {
  const { depth, names } = scene([...clay, cup]);
  assert.ok(names.filter((n) => n === 'cup').length > 200, 'the cup shows');
  const got = reach(saw(look(names, 'ground', 'barn', 'cup')), depth);
  assert.ok(share(names, 'cup', got) < 0.1, `cup: ${share(names, 'cup', got)}`);
  assert.ok(share(names, 'peaks', got) > 0.9, `peaks: ${share(names, 'peaks', got)}`);
});

test('another piece that only touches this one stays out', () => {
  const beside = round('other', 0.43, 1.22, 0.15, 0.12), { depth, names } = scene([...clay, beside]), got = reach(saw(look(names, 'ground', 'barn')), depth);
  assert.ok(share(names, 'other', got) < 0.1, `other: ${share(names, 'other', got)}`);
  assert.ok(share(names, 'peaks', got) > 0.9, `peaks: ${share(names, 'peaks', got)}`);
});

test('a flat sheet has no depth to go by, so nothing changes', () => {
  const sheet = { name: 'sheet', tall: (x, z) => (Math.abs(x) < 0.3 && Math.abs(z - 1.3) < 0.25 ? 0.001 : 0) }, { depth, names } = scene([sheet]), seen = saw(look(names, 'sheet'));
  assert.equal(reach(seen, depth), seen);
  const nothing = saw(new Float32Array(SIZE * SIZE));
  assert.equal(reach(nothing, depth), nothing);
});

test('you can see through a hole, and a bowl has none', () => {
  // An upright frame with a gap in the middle. Behind it is the table.
  const { depth, names } = scene([slab('ground', 0, 1.2, 0.26, 0.04)]), near = 1 / 1.25;
  for (let j = 40; j < 110; j++) for (let i = 45; i < 105; i++) if (!(j > 55 && j < 90 && i > 60 && i < 90)) { depth.data[j * W + i] = near; names[j * W + i] = 'frame'; } else names[j * W + i] = 'hole';
  const framed = reach(saw(look(names, 'ground', 'frame', 'hole')), depth);
  assert.ok(share(names, 'hole', framed) < 0.1, `hole: ${share(names, 'hole', framed)}`);
  assert.ok(share(names, 'frame', framed) > 0.95, `frame: ${share(names, 'frame', framed)}`);
  const bowl = { name: 'bowl', tall: (x, z) => { const d = Math.hypot(x, z - 1.3) / 0.28; return d < 1 ? 0.02 + 0.14 * d ** 3 : 0; } }, dish = scene([bowl]), kept = reach(saw(look(dish.names, 'bowl')), dish.depth);
  assert.ok(share(dish.names, 'bowl', kept) > 0.95, `bowl: ${share(dish.names, 'bowl', kept)}`);
});

test('the closer look starts with what the whole photo showed, but keeps its holes', () => {
  const grid = (inside) => Float32Array.from({ length: SIZE * SIZE }, (_, k) => (inside(((k % SIZE) + 0.5) / SIZE, (Math.floor(k / SIZE) + 0.5) / SIZE) ? 0.9 : 0)), box = { left: 0.25, top: 0.25, right: 0.75, bottom: 0.75 };
  const far = saw(grid((x, y) => x > 0.35 && x < 0.65 && y > 0.3 && y < 0.7)), near = saw(grid((x, y) => x > 0.2 && x < 0.8 && y > 0.5 && y < 0.9 && !(x > 0.4 && x < 0.6 && y > 0.6 && y < 0.8)));
  const { look: got } = carried(near, far, box), at = (x, y) => got[Math.floor(y * SIZE) * SIZE + Math.floor(x * SIZE)];
  assert.ok(at(0.5, 0.3) > 0.8, 'the upper half only showed in the whole photo');
  assert.ok(at(0.3, 0.8) > 0.8, 'the lower half shows in both');
  assert.ok(at(0.5, 0.7) < 0.1, 'the hole only shows from close by');
  assert.ok(at(0.05, 0.05) < 0.1, 'outside of both is no art');
});

test('the shady side of a shape is the same paint, and another paint is not', () => {
  const far = (a, b, rough = 0) => inLight(toLab(...a), toLab(...b), undefined, rough).d;
  assert.ok(far([200, 20, 40], [120, 10, 22]) < 0.75 * 0.62 * Math.abs(toLab(200, 20, 40)[0] - toLab(120, 10, 22)[0]), 'red in the shade');
  assert.ok(far([160, 220, 130], [30, 110, 35]) > 20, 'light and dark green');
  assert.ok(far([163, 125, 105], [246, 200, 166]) > 15, 'brown and beige');
  const light = [205, 200, 196], dark = [145, 141, 138];
  assert.ok(far(light, dark, 1) < 0.6 * far(light, dark), 'crumpled gray clay has light and dark spots of its own');
  assert.equal(far([163, 125, 105], [246, 200, 166], 1), far([163, 125, 105], [246, 200, 166]), 'only gray');
});

test('the shadow under a piece is left out, and a dark part that stands up stays', () => {
  const w = 160, h = 160, data = new Uint8ClampedArray(4 * w * h), put = (k, c) => data.set([...c, 255], 4 * k);
  for (let k = 0; k < w * h; k++) {
    const x = (k % w) / w, y = Math.floor(k / w) / h;
    put(k, x > 0.25 && x < 0.75 && y > 0.3 && y < 0.7 ? (x < 0.5 ? [40, 140, 50] : [70, 150, 210]) : x > 0.3 && x < 0.7 && y >= 0.7 && y < 0.72 ? [44, 33, 22] : [120, 96, 72]);
  }
  const grid = (f) => Float32Array.from({ length: SIZE * SIZE }, (_, k) => f(((k % SIZE) + 0.5) / SIZE, (Math.floor(k / SIZE) + 0.5) / SIZE)), seen = grid((x, y) => (x > 0.25 && x < 0.75 && y > 0.3 && y < 0.72 ? 0.95 : 0.01));
  const shapes = (low) => find({ width: w, height: h, data }, { seen, both: seen, height: grid((x, y) => (y > 0.7 ? low : 0.8)), how: 'piece' });
  assert.equal(shapes(0.9).shapes.length, 3, 'a dark brown foot is a shape');
  const got = shapes(0.05);
  assert.equal(got.shapes.length, 2, 'the same brown flat on the table is its shadow');
  assert.equal(got.lost.length, 1, 'and can be brought back');
});
