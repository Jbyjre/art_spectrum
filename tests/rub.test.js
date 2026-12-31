import assert from 'node:assert/strict';
import test from 'node:test';
import { judge, laceFrom, parseSample, PLACES, soFar, Watcher } from '../site/js/rub.js';
import { follows, slideLines, waves } from './pretend.js';

const slidesIn = (lines) => { const found = [], w = new Watcher({ lifted: (s) => found.push(s) }); lines.map((l) => parseSample(l)).filter(Boolean).forEach((s) => w.hear(s)); return found; };
const only = (set) => { const found = slidesIn(slideLines(set)); assert.equal(found.length, 1, `${found.length} slides`); return judge(found[0]); };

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

test('a smooth surface stays plain, in any paint', () => {
  for (const [paint, gain] of [['white', 5], ['red', 6], ['blue', 6], ['black', 8]]) {
    const got = only({ bumps: () => 0, paint: () => paint, gain }), lace = laceFrom(got);
    assert.ok(got.ok && Math.max(...lace) < 50 && /smooth/.test(got.words), `${paint}: ${got.words} ${lace}`);
  }
});

test('smooth and rough parts of one slide are told apart', () => {
  const rough = (x) => (x < 0.5 ? 0 : waves(9, 1.2)(x)), got = only({ bumps: rough }), lace = laceFrom(got), [smooth, bumpy] = [lace.slice(0, 0.38 * PLACES), lace.slice(0.6 * PLACES)];
  assert.ok(Math.max(...smooth) < 50, `${smooth}`);
  assert.ok(Math.max(...bumpy) > 80 && bumpy.filter((v) => v >= 50).length > 0.3 * bumpy.length, `${bumpy}`);
});

test('the line between smooth and rough can move later, for old slides too', () => {
  const got = only({ bumps: waves(6, 0.25) }), open = (sense) => laceFrom(got, sense).filter((v) => v >= 50).length;
  assert.ok(open(3) === 0 && open(0.3) > 10 && open(0.3) >= open(1), `${open(3)} ${open(1)} ${open(0.3)}`);
  const old = { dips: [50, 50, 50, 50], swing: 0.01 }, bumpy = { dips: [0, 100, 0, 100], swing: 0.3 };
  assert.deepEqual(laceFrom(old), [0, 0, 0, 0]);
  assert.deepEqual(laceFrom(bumpy), [0, 100, 0, 100]);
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
