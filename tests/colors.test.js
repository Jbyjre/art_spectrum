import assert from 'node:assert/strict';
import test from 'node:test';
import { colorMap } from '../site/js/colormap.js';
import { find, paintOf, prepare } from '../site/js/find.js';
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
  assert.match(said((d, w) => { for (let c = 0; c < 3; c++) blur(Float32Array.from({ length: d.length / 4 }, (_, k) => d[4 * k + c]), w, d.length / 4 / w, 4).forEach((v, k) => { d[4 * k + c] = v; }); }), /blurry/);
});
