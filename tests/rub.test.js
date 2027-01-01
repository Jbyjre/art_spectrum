import assert from 'node:assert/strict';
import test from 'node:test';
import { handFrom, judge, laceFrom, parseSample, PLACES, soFar, Watcher } from '../site/js/rub.js';
import { handLines, relief } from './hand.js';
import { slideLines, waves } from './pretend.js';

const slidesIn = (lines) => { const found = [], w = new Watcher({ lifted: (s) => found.push(s) }); lines.map((l) => parseSample(l)).filter(Boolean).forEach((s) => w.hear(s)); return found; };
const only = (lines, how) => { const found = slidesIn(lines); assert.equal(found.length, 1, `${found.length} slides`); return judge(found[0], how); };
const laced = (said, sense, hand) => laceFrom(said, sense, hand).filter((v) => v >= 50).length / PLACES;

test('bumps give lace and a smooth surface stays plain, in every paint and any room', () => {
  for (const paint of ['white', 'gray', 'red', 'blue', 'green', 'black']) for (const [room, air] of [[0.02, 0.3], [0.3, 1.5], [0, 0.01]]) {
    const how = { paint: () => paint, room, air, gain: paint === 'black' ? 9 : paint === 'white' ? 6 : 7 }, rough = only(handLines({ ...how, surface: relief(2, 8, 2) })), flat = only(handLines({ ...how, surface: relief(0, 5) }));
    assert.ok(rough.ok && laced(rough) > 0.85 && /rough/.test(rough.words), `${paint} in room ${room}: ${rough.words} ${laced(rough)}`);
    assert.ok(flat.ok && laced(flat) < 0.1, `${paint} in room ${room}: ${flat.words} ${laced(flat)}`);
  }
});

test('dark paint is not taken for a bump', () => {
  const flat = only(handLines({ surface: relief(0, 5), paint: (x) => (x < 0.5 ? 'white' : 'blue'), gain: 6 }));
  assert.ok(flat.ok && flat.colors === 2 && laced(flat) < 0.1, `${flat.colors} ${flat.rough}`);
});

test('the line between smooth and rough can move later, for old slides too', () => {
  const got = only(handLines({ surface: relief(0.6, 4, 2) }));
  assert.ok(laced(got, 3) < 0.1 && laced(got, 0.4) > 0.9 && laced(got, 0.4) >= laced(got), `${laced(got, 3)} ${laced(got)} ${laced(got, 0.4)}`);
  const old = { dips: [50, 50, 50, 50], swing: 0.01 }, bumpy = { dips: [0, 100, 0, 100], swing: 0.3 };
  assert.deepEqual(laceFrom(old), [0, 0, 0, 0]);
  assert.deepEqual(laceFrom(bumpy), [0, 100, 0, 100]);
});

test('a table slide made later is used for earlier slides too', () => {
  const got = only(handLines({ surface: relief(0.4, 4, 2) })), steady = handFrom({ ok: true, rough: [5, 6, 7, 8] }), wild = handFrom({ ok: true, rough: [80, 85, 90, 90] });
  assert.ok(laced(got, 1, steady) > laced(got) && laced(got, 1, wild) < laced(got), `${laced(got, 1, steady)} ${laced(got)} ${laced(got, 1, wild)}`);
});

test('a short rest before and after the slide is left out', () => {
  const got = only(handLines({ surface: relief(2, 8, 2), seconds: 4, pace: (t) => Math.min(1, Math.max(0, (t - 0.1) / 0.8)) }));
  assert.ok(laced(got) > 0.9, `${laceFrom(got)}`);
});

test('a poor slide says what to do, and a few lost readings do no harm', () => {
  assert.match(judge(slideLines({ seconds: 0.4, before: 0, after: 0 }).map((l) => parseSample(l))).words, /3 seconds/);
  assert.match(only(slideLines({ gain: 10, paint: () => 'white' })).words, /too bright/);
  assert.match(judge(slideLines({ lose: 0.6, before: 0, after: 0 }).map((l) => parseSample(l))).words, /got lost/);
  const got = only(handLines({ surface: relief(2, 8, 2), lose: 0.2 }));
  assert.ok(got.ok && laced(got) > 0.85);
});

test('two slides in a row are two slides, and the space bar can stand in for landing', () => {
  const a = slideLines({ bumps: waves(14, 1) }), b = slideLines({ bumps: waves(9, 1), first: 400 });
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

test('the lace shows up while the hand is still moving, and a long slide keeps up', () => {
  const [samples] = slidesIn(handLines({ surface: relief(2, 8, 2) })), start = samples[0].ms, half = soFar(samples.filter((s) => s.ms < start + 1900));
  const filled = half.dips.filter((d) => d !== null).length;
  assert.ok(filled > 0.4 * PLACES && filled < 0.7 * PLACES, `${filled}`);
  assert.ok(half.dips.slice(filled).every((d) => d === null) && half.dips.slice(0, filled).filter((d) => d >= 50).length > 0.6 * filled, `${half.dips}`);
  const [long] = slidesIn(handLines({ seconds: 60, far: 300 })), from = performance.now();
  soFar(long);
  assert.ok(performance.now() - from < 400, `${Math.round(performance.now() - from)} ms for a minute of readings`);
});
