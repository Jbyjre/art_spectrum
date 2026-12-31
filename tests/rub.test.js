import assert from 'node:assert/strict';
import test from 'node:test';
import { judge, parseSample, PLACES, soFar, Watcher } from '../site/js/rub.js';
import { slideLines } from './pretend.js';

const slidesIn = (lines) => { const found = [], w = new Watcher({ lifted: (s) => found.push(s) }); lines.map((l) => parseSample(l)).filter(Boolean).forEach((s) => w.hear(s)); return found; };
const only = (set) => { const found = slidesIn(slideLines(set)); assert.equal(found.length, 1, `${found.length} slides`); return judge(found[0]); };
const waves = (n, deep) => (x) => deep * (0.5 - 0.5 * Math.cos(2 * Math.PI * n * x));
// How well the dips follow the real bumps, from -1 to 1.
function follows(dips, bumps) {
  const a = dips, b = dips.map((_, i) => bumps(i / (PLACES - 1))), mean = (v) => v.reduce((x, y) => x + y, 0) / v.length, ma = mean(a), mb = mean(b);
  return a.reduce((s, v, i) => s + (v - ma) * (b[i] - mb), 0) / Math.sqrt(a.reduce((s, v) => s + (v - ma) ** 2, 0) * b.reduce((s, v) => s + (v - mb) ** 2, 0));
}

test('a slide over bumps comes back as dips in the right places', () => {
  const got = only({ bumps: waves(4, 1.5) });
  assert.ok(got.ok && follows(got.dips, waves(4, 1.5)) > 0.9, `${follows(got.dips, waves(4, 1.5))}`);
  assert.ok(got.swing > 0.2 && got.swing < 0.35, `${got.swing}`);
});

test('it works for every paint, bright room or dark', () => {
  for (const paint of ['white', 'gray', 'red', 'blue', 'green', 'black']) for (const [room, air] of [[0.02, 0.3], [0.3, 1.5], [0, 0.01]]) {
    const got = only({ paint: () => paint, room, air, bumps: waves(3, 1.2), gain: paint === 'black' ? 8 : paint === 'white' ? 5 : 6 });
    assert.ok(got.ok && follows(got.dips, waves(3, 1.2)) > 0.8, `${paint} in room ${room}: ${got.words} ${follows(got.dips, waves(3, 1.2)).toFixed(2)}`);
  }
});

test('dark paint is not taken for a dip', () => {
  const flat = only({ paint: (x) => (x < 0.5 ? 'white' : 'blue'), gain: 5 });
  assert.ok(flat.ok && flat.colors === 2 && flat.swing < 0.06, `${flat.swing} ${flat.colors}`);
  const bumpy = only({ paint: (x) => (x < 0.45 ? 'red' : 'green'), bumps: waves(5, 1.5) });
  assert.ok(follows(bumpy.dips, waves(5, 1.5)) > 0.75, `${follows(bumpy.dips, waves(5, 1.5))}`);
});

test('a smooth surface gives even lace instead of made-up dips', () => {
  const got = only({ bumps: () => 0 });
  assert.ok(got.ok && Math.max(...got.dips) - Math.min(...got.dips) <= 6 && /smooth/.test(got.words), `${got.words} ${got.dips}`);
});

test('waiting before and after the slide is left out', () => {
  const got = only({ seconds: 6, bumps: waves(4, 1.5), pace: (t) => Math.min(1, Math.max(0, (t - 0.3) / 0.4)) });
  assert.ok(follows(got.dips, waves(4, 1.5)) > 0.8, `${follows(got.dips, waves(4, 1.5))}`);
});

test('a poor slide says what to do, and a few lost readings do no harm', () => {
  assert.match(judge(slideLines({ seconds: 0.4, before: 0, after: 0 }).map((l) => parseSample(l))).words, /3 seconds/);
  assert.match(only({ gain: 10, paint: () => 'white' }).words, /too bright/);
  assert.match(judge(slideLines({ lose: 0.6, before: 0, after: 0 }).map((l) => parseSample(l))).words, /got lost/);
  const got = only({ lose: 0.2, bumps: waves(4, 1.5), flicker: 0.5 });
  assert.ok(got.ok && follows(got.dips, waves(4, 1.5)) > 0.85);
});

test('two slides in a row are two slides, and the space bar can stand in for landing', () => {
  const a = slideLines({ bumps: waves(4, 1) }), b = slideLines({ bumps: waves(2, 1), first: 400 });
  assert.equal(slidesIn([...a, ...b]).length, 2);
  const kept = [], w = new Watcher({ lifted: (s) => kept.push(s) });
  slideLines({ paint: () => 'black', gain: 3 }).map((l) => parseSample(l)).forEach((s, i) => { if (i === 60) w.hold(true); w.hear(s); if (i === 250) w.hold(false); });
  assert.equal(kept.length, 1);
  assert.ok(kept[0].length > 180);
});

test('damaged lines are skipped', () => {
  for (const line of ['S 1 2 3', 'S 1 20 0 6 1 1 2 3 4 5 6', 'S 1 20 0 6 1 1 2 x 4 5 6 0', 'S 1 20 0 99 1 1 2 3 4 5 6 0', 'S 1 20 0 6 1 -1 2 3 4 5 6 0']) assert.equal(parseSample(line), null, line);
  assert.equal(parseSample('S 12 340 0 6 1 35 96 59 121 700 34 0').n, 12);
});

test('the dips show up while the hand is still moving', () => {
  const samples = slideLines({ before: 0, after: 0, bumps: waves(3, 1.5) }).map((l) => parseSample(l)), half = soFar(samples.slice(0, 130));
  const filled = half.dips.filter((d) => d !== null).length;
  assert.ok(filled > 0.4 * PLACES && filled < 0.6 * PLACES, `${filled}`);
  assert.ok(half.dips.slice(filled).every((d) => d === null));
  assert.ok(half.swing > 0.2);
});
