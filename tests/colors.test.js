import assert from 'node:assert/strict';
import test from 'node:test';
import { hexToLab, lit } from '../site/js/color.js';
import { colorMap } from '../site/js/colormap.js';
import { twice } from '../site/js/eye.js';
import { closer, find, paintOf, prepare } from '../site/js/find.js';
import { blur } from '../site/js/grid.js';
import { closestByColor, closestByReading, guess, pickRolls, shares } from '../site/js/match.js';
import { nameAll } from '../site/js/names.js';
import { lace } from '../site/js/pattern.js';
import { NONE } from '../site/js/shapemap.js';
import { SPOOLS } from '../site/js/spools.js';
import { trouble } from '../site/js/trouble.js';
import { painting, paintingMap, PAINTS, TAPS } from './helpers.js';

test('every tapped color gets its own area, and the paper around it gets none', () => {
  const map = paintingMap(), at = (x, y) => map.labels[Math.floor(y * map.height) * map.width + Math.floor(x * map.width)];
  assert.equal(at(0.45, 0.3), 0);
  assert.equal(at(0.8, 0.57), 1);
  assert.equal(at(0.15, 0.85), 2);
  assert.equal(at(0.7, 0.72), 3);
  assert.equal(at(0.02, 0.5), NONE);
});

test('a second tap brings in a part of the art the first one missed', () => {
  const picture = painting();
  for (let k = 0; k < picture.width * 60; k++) if (k % picture.width < 60) picture.data.set([40, 42, 48], 4 * k);
  const corner = (map) => map.labels[20 * map.width + 20];
  assert.notEqual(corner(colorMap(picture, TAPS, 1)), 0);
  assert.equal(corner(colorMap(picture, [...TAPS, { x: 0.1, y: 0.1, color: 0 }], 1)), 0);
});

test('paint colors keep their hue under a warm lamp', () => {
  const picture = painting();
  for (let k = 0; k < picture.data.length; k += 4) { picture.data[k + 1] *= 0.9; picture.data[k + 2] *= 0.72; }
  const { labels } = colorMap(picture, TAPS, 1), names = nameAll([0, 1, 2, 3].map((i) => paintOf(picture, [...labels.keys()].filter((k) => labels[k] === i))));
  assert.match(names[0], /gray/);
  assert.match(names[1], /blue/);
  assert.match(names[2], /green/);
  assert.match(names[3], /red/);
});

test('shapes are found by themselves, and bare paper around them is left out', () => {
  const { width, height, labels, shapes, lost } = find(painting()), at = (x, y) => labels[Math.floor(y * height) * width + Math.floor(x * width)];
  assert.ok(shapes.length >= 4 && shapes.length <= 6, `${shapes.length} shapes`);
  assert.equal(at(0.02, 0.1), NONE);
  assert.equal(new Set([at(0.45, 0.35), at(0.3, 0.58), at(0.15, 0.85), at(0.7, 0.72)]).size, 4, 'each paint has a shape of its own');
  assert.ok(lost.some((l) => l.back), 'the paper can come back');
});

test('shapes of one color share a roll, and shapes that differ try not to', () => {
  const lists = ['#c0392f', '#bf3a30', '#3583b8'].map((h) => closestByColor(h, SPOOLS)), [a, b, c] = pickRolls(lists, ['#c0392f', '#bf3a30', '#3583b8']);
  assert.equal(a.id, b.id);
  assert.notEqual(a.id, c.id);
});

test('a reading of a roll finds that roll', () => {
  for (const spool of SPOOLS) {
    const dimmer = spool.light.map((v, i) => 0.93 * v + 0.003 * (i % 2));
    assert.equal(closestByReading(dimmer, SPOOLS)[0].spool.id, spool.id, spool.name);
  }
});

test('plain paints guess a sensible roll', () => {
  const names = PAINTS.map((h) => closestByColor(h, SPOOLS)[0].spool.name);
  [/Grey/, /Blue/, /Green/, /Red/].forEach((want, i) => assert.match(names[i], want));
});

test('two colors take different rolls when the second choice is about as good', () => {
  const [a, b, c] = SPOOLS;
  assert.deepEqual(pickRolls([[{ spool: a, away: 0.1 }, { spool: b, away: 0.3 }], [{ spool: a, away: 0.11 }, { spool: c, away: 0.13 }]]).map((s) => s.id), [a.id, c.id]);
  assert.deepEqual(pickRolls([[{ spool: a, away: 0.1 }, { spool: b, away: 0.3 }], [{ spool: a, away: 0.11 }, { spool: c, away: 0.4 }]]).map((s) => s.id), [a.id, a.id]);
});

test('a guess is eight shares that add up to one', () => {
  const s = shares(guess('#c0392f', SPOOLS));
  assert.equal(s.length, 8);
  assert.ok(Math.abs(s.reduce((x, y) => x + y) - 1) < 1e-9);
});

test('lace repeats, stays between 0 and 1, and shifts from the left touch to the right one', () => {
  const [red, blue] = ['#c0392f', '#3583b8'].map((h) => shares(guess(h, SPOOLS))), draw = lace([red, blue]), onlyRed = lace([red]);
  let different = 0;
  for (let i = 0; i < 300; i++) {
    const u = (i * 0.137) % 2, v = (i * 0.371) % 2, [g] = draw(u, v, 0.4);
    assert.ok(g >= 0 && g <= 1);
    assert.ok(Math.abs(g - draw(u + 2, v - 2, 0.4)[0]) < 1e-6);
    if (Math.abs(draw(u, v, 0)[0] - draw(u, v, 1)[0]) > 0.2) different++;
    assert.equal(onlyRed(u, v, 0)[0], onlyRed(u, v, 1)[0]);
  }
  assert.ok(different > 60);
});

test('a photo that cannot work says why: too dark, blurry, or all one color', () => {
  const said = (change) => { const picture = painting(); change(picture.data, picture.width); const ready = prepare(picture); return trouble(ready, find(picture, { ready })); };
  assert.equal(said(() => {}), '');
  assert.match(said((d) => d.forEach((v, k) => { if (k % 4 < 3) d[k] = v * 0.1; })), /very dark/);
  assert.match(said((d) => d.forEach((v, k) => { if (k % 4 < 3) d[k] = 120 + v / 40; })), /nearly the same/);
  // A pen drawing on white paper is neither dark nor all one color, and a tiny one is small.
  const pen = (size) => (d, w) => { for (let k = 0; k < d.length / 4; k++) { const x = ((k % w) - w / 4) / size, y = (Math.floor(k / w) - w / 4) / size, ink = x > 0 && x < 60 && Math.abs(y - 8 * Math.sin(x / 8)) < 4; for (let c = 0; c < 3; c++) d[4 * k + c] = ink ? 30 : 235; } };
  assert.equal(said(pen(4)), '');
  assert.match(said(pen(1)), /very small/);
  assert.match(said((d, w) => { for (let c = 0; c < 3; c++) blur(Float32Array.from({ length: d.length / 4 }, (_, k) => d[4 * k + c]), w, d.length / 4 / w, 4).forEach((v, k) => { d[4 * k + c] = v; }); }), /blurry/);
});

test('in the 3D view a dark color gets lighter and stays the same color', () => {
  for (const hex of ['#1d5a2a', '#0d0d0f', '#3a1420', '#10233f', '#000000']) {
    const [[l, a, b], [l2, a2, b2]] = [hex, lit(hex)].map(hexToLab);
    assert.ok(l2 > l + 4 && l2 < l + 26, `${hex} became ${lit(hex)}`);
    if (Math.hypot(a, b) > 12) assert.ok(Math.abs(Math.atan2(b, a) - Math.atan2(b2, a2)) < 0.2, `${hex} became ${lit(hex)}`);
  }
  for (const hex of ['#ffffff', '#a3c05c', '#d4b996']) assert.ok(Math.abs(hexToLab(hex)[0] - hexToLab(lit(hex))[0]) < 1.5, `${hex} became ${lit(hex)}`);
});

test('a small or blurry photo gives one shape for one color, without a rim around it', () => {
  const w = 320, h = 240, spots = { square: (x, y) => Math.max(Math.abs(x - 160) - 85, Math.abs(y - 120) - 70), circle: (x, y) => Math.hypot(x - 160, y - 120) - 80 };
  for (const [name, edge] of Object.entries(spots)) {
    for (const [ink, paper, most] of [[[142, 36, 170], [250, 249, 246], 1], [[142, 36, 170], [240, 210, 60], 2], [[25, 25, 28], [240, 210, 60], 2]]) {
      for (const soft of [1, 3, 6]) {
        const data = new Uint8ClampedArray(4 * w * h);
        for (let k = 0; k < w * h; k++) { const much = Math.min(1, Math.max(0, 0.5 - edge(k % w, Math.floor(k / w)) / soft)); data.set([...ink.map((v, c) => paper[c] + (v - paper[c]) * much), 255], 4 * k); }
        const { shapes } = find({ width: w, height: h, data });
        assert.ok(shapes.length <= most, `${name}, ${soft} pixels of blur: ${shapes.map((s) => s.hex).join(', ')}`);
      }
    }
  }
});

test('a thin line between two colors stays when it is no mix of them', () => {
  const w = 320, h = 240, data = new Uint8ClampedArray(4 * w * h);
  // A dark river, 7 pixels wide, between green land and yellow sand.
  for (let k = 0; k < w * h; k++) { const x = (k % w) + 12 * Math.sin(Math.floor(k / w) / 30); data.set([...(Math.abs(x - 160) < 3.5 ? [20, 60, 170] : x < 160 ? [40, 130, 60] : [235, 205, 90]), 255], 4 * k); }
  assert.equal(find({ width: w, height: h, data }).shapes.length, 3);
});

test('the second look is at the mirror image, and comes back the right way round', async () => {
  const size = 320, picture = { width: 4, height: 2, data: Uint8ClampedArray.from({ length: 32 }, (_, k) => k) }, left = Float32Array.from({ length: size * size }, (_, k) => (k % size < 80 ? 1 : 0));
  let shown = null;
  // The first look sees the left quarter. In the mirror image that is the right one.
  const both = await twice(picture, { look: left, whole: -1 }, async (p) => { shown = p; return { look: Float32Array.from({ length: size * size }, (_, k) => (k % size >= 200 ? 1 : 0)) }; });
  assert.deepEqual([...shown.data.slice(0, 4)], [12, 13, 14, 15]);
  assert.deepEqual([both.look[0], both.look[79], both.look[100], both.look[119], both.look[120], both.look[319]], [1, 1, 0.5, 0.5, 0, 0]);
  assert.equal(both.whole, -1);
});

test('colors get the names people give them', () => {
  const names = {
    purple: '#800080 #8e24aa #7b1fa2 #9c27b0 #663399 #4b0082 #9b59b6 #8a2be2 #c9a0dc #b39ddb', pink: '#ffc0cb #ff69b4 #ff1493 #e91e63 #f48fb1 #c2185b #db7093', red: '#ff0000 #d32f2f #8b0000 #c0392b #a01818',
    orange: '#ffa500 #ff8c00 #ff7043 #e67e22 #fe6e31', yellow: '#ffff00 #ffd700 #f1c40f #efd006 #fff176', green: '#008000 #a3c05c #1d5a2a #90ee90 #9acd32 #556b2f', blue: '#0000ff #1565c0 #0d47a1 #87ceeb #0d6db8 #add8e6',
    brown: '#8b4513 #6d4c41 #a0522d #4e342e #9f523f', tan: '#d2b48c #deb887 #d4b996', gray: '#808080 #616161 #a9a9a9', black: '#000000 #1a1a1a #202326', white: '#ffffff #f5f5f5',
  };
  for (const [want, hexes] of Object.entries(names)) for (const hex of hexes.split(' ')) assert.ok(nameAll([hex])[0].endsWith(want), `${hex} is ${want}, not ${nameAll([hex])[0]}`);
  // Gray peaks, dark green land in two pieces, blue water, a light green hill and a red barn.
  assert.deepEqual(nameAll(['#85858a', '#226a33', '#1f6430', '#2f78c0', '#9dbd5a', '#b0261f']), ['gray', 'dark green 1', 'dark green 2', 'blue', 'light green', 'red']);
  assert.deepEqual(nameAll(['#2f78c0', '#2d74bc', null]), ['blue 1', 'blue 2', 'color']);
});

test('a cup beside the piece that was mostly seen once does not widen the crop', () => {
  const size = 320, grid = (f) => Float32Array.from({ length: size * size }, (_, k) => f(k % size, Math.floor(k / size))), piece = (x, y) => x > 140 && x < 240 && y > 100 && y < 200, cup = (x, y) => x > 20 && x < 60 && y > 120 && y < 180;
  const look = grid((x, y) => (piece(x, y) ? 1 : cup(x, y) ? 0.5 : 0)), once = grid((x, y) => (piece(x, y) || (cup(x, y) && y > 175) ? 1 : 0)), always = grid((x, y) => (piece(x, y) || cup(x, y) ? 1 : 0));
  assert.ok(closer(look, once).left > 0.4);
  assert.ok(closer(look, always).left < 0.1, 'a second piece of the art stays in');
  // A painting of which one look saw only the house still counts as a whole.
  const painting = grid((x, y) => (x > 60 && x < 200 && y > 60 && y < 200 ? 0.5 : 0)), house = grid((x, y) => (x > 100 && x < 130 && y > 100 && y < 130 ? 1 : 0));
  assert.ok(closer(painting, house).left < 0.2);
});

// Green land with a dark mountain on it, seen from the side. Its snow has the color of the
// table. A red mug stands next to it. `sure` says how well the network sees each part.
function clay(sure, spots = () => 0) {
  const w = 320, h = 240, data = new Uint8ClampedArray(4 * w * h), seen = new Float32Array(320 * 320), low = (y) => y >= 150 && y < 210;
  const what = (x, y) => (low(y) && x >= 60 && x < 260 ? 'land' : low(y) && x >= 260 && x < 300 ? 'shadow' : y > 50 && y < 150 && Math.abs(x - 160) < 0.6 * (y - 50) ? (y < 90 ? 'snow' : 'rock') : sure.mug && x >= 10 && x < 50 && y >= 20 && y < 80 ? 'mug' : 'table');
  const color = { land: [30, 90, 45], rock: [80, 80, 84], snow: [150, 150, 152], shadow: [148, 148, 150], mug: [170, 30, 40], table: [150, 150, 152] };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...color[what(x, y)], 255], 4 * (y * w + x));
  for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) { const j = Math.floor((y * h) / 320); seen[y * 320 + x] = spots(x, j) || sure[what(x, j)]; }
  const { labels } = find({ width: w, height: h, data }, { seen, how: 'piece' });
  return { inside: (list) => { for (const [x, y] of list) assert.notEqual(labels[y * w + x], NONE, `${what(x, y)} at ${x}, ${y}`); }, outside: (list) => { for (const [x, y] of list) assert.equal(labels[y * w + x], NONE, `${what(x, y)} at ${x}, ${y}`); } };
}
test('a snowy peak as gray as the table stays on its mountain, and the shadow beside it stays out', () => {
  // In the yellow light of a lamp the network hardly sees the snow, but it ends sharply. The shadow fades out.
  const shadow = (x, y) => (x < 260 ? 0 : Math.max(0, 0.5 - Math.hypot(x - 260, Math.max(0, 150 - y, y - 210)) / 80));
  for (const [rock, snow] of [[0.6, 0.45], [0.7, 0.27]]) {
    const { inside, outside } = clay({ land: 1, rock, snow, shadow: 0.02, table: 0.02 }, shadow);
    inside([[160, 180], [160, 120], [160, 80], [158, 62], [160, 55]]);
    outside([[280, 180], [265, 160], [30, 30], [190, 70]]);
  }
});
test('a mug beside the piece stays out, and a second piece of the art stays in', () => {
  clay({ land: 1, rock: 1, snow: 1, shadow: 0.02, table: 0.02, mug: 0.7 }).outside([[30, 50], [30, 70]]);
  clay({ land: 1, rock: 1, snow: 1, shadow: 0.02, table: 0.02, mug: 0.97 }).inside([[30, 50], [30, 70], [160, 180]]);
});
test('a part of the piece that the network sees less well counts as a whole', () => {
  const { inside, outside } = clay({ land: 0.43, rock: 1, snow: 1, shadow: 0.1, table: 0.02 }, (x, y) => (x >= 70 && x < 130 && y >= 155 && y < 170 ? 0.8 : 0));
  inside([[100, 160], [160, 180], [240, 200], [70, 200], [160, 120]]);
  outside([[280, 180], [30, 30]]);
});
