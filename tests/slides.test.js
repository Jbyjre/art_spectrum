// Slides with the bare sensor in a hand, over all kinds of art, in all kinds of light.
// Each one has to end with lace on the rough part and not on the smooth part, or
// with a plain reason why it can't be used.

import assert from 'node:assert/strict';
import test from 'node:test';
import { handFrom, judge, laceFrom, parseSample, Watcher } from '../site/js/rub.js';
import { handLines, random, relief } from './hand.js';

const limit = (v, low, high) => Math.min(high, Math.max(low, v));
const CLAY = relief(1.5, 8, 3), HALF = (x) => limit((x - 0.46) / 0.08, 0, 1);

function slide(how) {
  const said = [], watcher = new Watcher({ lifted: (s) => said.push(judge(s, how)) });
  for (const l of handLines({ surface: CLAY, ...how })) { const s = parseSample(l); if (s) watcher.hear(s); }
  assert.equal(watcher.down, false, 'it noticed the lift');
  return said;
}
const share = (list, yes) => list.filter(yes).length / list.length;
// The share of the smooth start that stays plain and of the rough end that gets lace.
function halves(said, hand) { const lace = laceFrom(said, 1, hand), n = lace.length; return [share(lace.slice(0, 0.34 * n), (v) => v < 50), share(lace.slice(0.64 * n), (v) => v >= 50)]; }

// Smooth up to the middle and rough after it, with something in the way.
const TOLD = {
  'three seconds': {},
  'two seconds': { seconds: 2 },
  'six seconds': { seconds: 6, far: 130 },
  'too quick': { seconds: 1.3, least: 0.5, plain: 0.75 },
  'very slow': { seconds: 30, far: 300, least: 0.55 },
  'pushed instead of pulled': { turned: 0.5 },
  'slid sideways': { turned: 0.25 },
  'held a bit too flat': { lean: 0.75, least: 0.9, plain: 0.6 },
  'black paint': { paint: () => 'black', gain: 9 },
  'bright white paper': { paint: () => 'white', gain: 6 },
  'from light paint to dark paint': { paint: (x) => (x < 0.3 ? 'white' : 'blue'), gain: 6 },
  'five colors': { least: 0.5, paint: (x) => ['gray', 'blue', 'green', 'red', 'white'][Math.min(4, Math.floor(5 * x))], gain: 6 },
  'glitter': { over: (t, x, i) => ({ wave: i % 13 === 0 ? 3 : 1 }) },
  'one shiny spot of varnish': { over: (t, x) => ({ wave: x > 0.2 && x < 0.24 ? 2.5 : 1 }) },
  'a hop over a ridge': { over: (t) => ({ higher: t > 2 && t < 2.15 ? 12 : 0 }) },
  'a cloud passing': { room: 0.4, over: (t) => ({ lamp: 0.4 + 0.3 * Math.sin(t) }) },
  'the sun coming out': { over: (t) => ({ lamp: 0.05 + 1.5 * limit(t - 1, 0, 1) }) },
  'a phone flash': { over: (t) => ({ lamp: t > 0.8 && t < 0.85 ? 9 : 0.05 }) },
  'total darkness': { room: 0, air: 0 },
  'a bright room': { room: 0.5, air: 2 },
  'one of the two lights dead': { over: () => ({ wave: 0.5 }), gain: 8 },
  'a fifth of the readings lost': { lose: 0.2 },
};
for (const [name, how] of Object.entries(TOLD)) {
  test(`smooth and rough are told apart: ${name}`, () => {
    let plain = 0, laced = 0;
    for (const seed of [2, 3, 4, 5, 6, 7]) {
      const said = slide({ rough: HALF, seed, ...how });
      assert.equal(said.length, 1, `${said.length} slides`);
      assert.ok(said[0].ok, said[0].words);
      const [a, b] = halves(said[0]);
      plain += a / 6;
      laced += b / 6;
    }
    assert.ok(plain > (how.plain || 0.9) && laced > (how.least || 0.85), `smooth stays plain ${plain.toFixed(2)}, rough gets lace ${laced.toFixed(2)}`);
  });
}

test('a slide over a smooth table says how steady the hand is, and after that fine texture shows too', () => {
  const plain = [], fine = [], before = [];
  for (let n = 0; n < 24; n++) {
    const shaky = [0.6, 1, 1.6][n % 3], apart = 5 + 5 * random(n + 1)(), same = { shaky, apart, seconds: 2.5 };
    const hand = handFrom(slide({ ...same, surface: relief(0, 5), paint: () => 'wood', seed: 300 + n })[0]);
    assert.ok(hand > 0.004 && hand < 0.1, `${hand}`);
    const lace = (deep, wide) => { const [said] = slide({ ...same, surface: relief(deep, wide, n + 1), seed: 50 + n, hand }); return [1, 2].map((k) => share(laceFrom(said, 1, k === 1 ? hand : null), (v) => v >= 50)); };
    plain.push(lace(0, 5)[0]);
    const [with_, without] = lace(0.6, 4);
    fine.push(with_);
    before.push(without);
  }
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  assert.ok(mean(plain) < 0.05, `smooth got lace on ${mean(plain).toFixed(2)}`);
  assert.ok(mean(fine) > 0.7 && mean(fine) > mean(before) + 0.08, `brush marks of 0.6 mm: ${mean(before).toFixed(2)} before the table, ${mean(fine).toFixed(2)} after`);
});

test('a board held too flat reads right once the table was slid over the same way', () => {
  const same = { lean: 0.6, seconds: 3 }, share50 = (said, hand) => share(laceFrom(said, 1, hand), (v) => v >= 50);
  let plain = 0, plainBefore = 0, rough = 0, used = 0;
  for (let n = 0; n < 12; n++) {
    const hand = handFrom(slide({ ...same, surface: relief(0, 5), paint: () => 'wood', seed: 400 + n })[0]);
    if (!hand) continue;                  // the page asks to stand it up more
    const [flat] = slide({ ...same, surface: relief(0, 5), seed: 20 + n });
    used++; plain += share50(flat, hand); plainBefore += share50(flat, null); rough += share50(slide({ ...same, surface: relief(1.5, 8, n + 1), seed: 20 + n })[0], hand);
  }
  assert.ok(used > 3 && plain / used < 0.25 && plainBefore > 1.5 * plain && rough / used > 0.9, `${used} of 12, smooth got lace on ${(plain / used).toFixed(2)} instead of ${(plainBefore / used).toFixed(2)}, rough on ${(rough / used).toFixed(2)}`);
});

test('a rough table does not count as a smooth one', () => {
  assert.equal(handFrom(slide({ seed: 2 })[0]), null);
  assert.equal(handFrom({ ok: false }), null);
});

test('rougher art asks for deeper lace', () => {
  const deep = (mm, wide) => [1, 2, 3, 4].reduce((sum, seed) => { const lace = laceFrom(slide({ surface: relief(mm, wide, seed), seed })[0]); return sum + lace.reduce((a, b) => a + b, 0) / lace.length / 4; }, 0);
  const [smooth, clay, lumps] = [deep(0, 5), deep(1, 6), deep(3, 10)];
  assert.ok(smooth < 20 && clay > smooth + 35 && lumps > clay + 5, `${smooth} ${clay} ${lumps}`);
});

test('a hand that stops halfway is told, and a smooth stretch without a stop is left in peace', () => {
  assert.match(slide({ seconds: 7, pace: (t) => (t < 0.25 ? 2 * t : t < 0.75 ? 0.5 : 2 * t - 1), shaky: 0.5, seed: 2 })[0].words, /hand stopped/);
  assert.doesNotMatch(slide({ rough: HALF, seed: 2 })[0].words, /hand stopped/);
});

test('slides that are no good give the reason', () => {
  const kinds = [[/quick/, { seconds: 0.2, settle: 0.1, far: 10 }], [/two minutes/, { seconds: 200 }], [/flickers/, { over: (t, x, i) => ({ lamp: 0.6 + 0.5 * Math.sin(i * 1.7) }) }], [/too bright/, { gain: 10, paint: () => 'white' }], [/got lost/, { lose: 0.55, after: 3 }]];
  for (const [why, how] of kinds) for (const said of slide(how)) assert.ok(!said.ok && why.test(said.words), `${why}: ${said.words}`);
});

test('too quick, too slow or a long stop never ends as smooth', () => {
  const smooth = relief(0, 8, 1);
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    for (const seconds of [0.9, 1.2]) assert.match(slide({ surface: smooth, seconds, seed })[0].words, /too quick to tell/);
    for (const seconds of [8, 20]) assert.match(slide({ surface: smooth, seconds, seed })[0].words, /too long to tell/);
    for (const seconds of [2.2, 3, 5]) assert.ok(slide({ surface: smooth, seconds, seed })[0].ok);
    // Three seconds of sliding with 10 or 60 seconds of talking in the middle.
    for (const talk of [10, 60]) { const all = 3 + talk, half = 1.5 / all, [said] = slide({ seconds: all, seed, pace: (t) => (t < half ? t : t < 1 - half ? half : t - 1 + 2 * half) / (2 * half) }); assert.ok(said.ok ? /do this row again/.test(said.words) : /hand stopped for|too long to tell/.test(said.words), said.words); }
  }
});

test('a sensor that floats above the art is told so, and one that rests on it is left in peace', (t) => {
  const told = (how) => { const all = Array.from({ length: 24 }, (_, i) => slide({ ...how, seed: i + 1 })).flat(); return share(all, (one) => /floated above/.test(one.words) || !one.ok); };
  const floats = (told({ touch: false }) + told({ touch: false, surface: relief(0, 8, 1) })) / 2, rests = (told({}) + told({ surface: relief(0, 8, 1) })) / 2;
  t.diagnostic(`told when it floats ${Math.round(100 * floats)}%, when it rests ${Math.round(100 * rests)}%`);
  assert.ok(floats > 0.75 && rests < 0.05, `${floats} ${rests}`);
});

test('a sensor that only touches the art for a moment is let go again', () => {
  for (const seconds of [0.02, 0.1, 0.2]) for (const before of [1, 1.03, 1.06, 1.09]) assert.ok(slide({ seconds, before, settle: 0.02, far: 3, after: 2 }).every((said) => !said.ok), `${seconds} s`);
});

test('the space bar pressed while the lights are off says to look at them', () => {
  const said = [], watcher = new Watcher({ lifted: (s) => said.push(judge(s)) });
  handLines({ over: () => ({ wave: 0 }) }).forEach((l, i) => { if (i === 60) watcher.hold(true); watcher.hear(parseSample(l)); if (i === 300) watcher.hold(false); });
  assert.match(said[0].words, /lights should be on/);
});

test('the sensor left lying on the art makes one slide, not a new one every two minutes', () => {
  assert.equal(slide({ seconds: 300 }).length, 1);
});

test('200 random slides by 200 hands: one slide each, and smooth and rough told apart', (t) => {
  const r = random(11), poor = [], all = { plain: 0, laced: 0, used: 0 };
  for (let n = 0; n < 200; n++) {
    const between = (low, high) => low + (high - low) * r(), paint = ['white', 'gray', 'red', 'blue', 'green'][Math.floor(5 * r())], room = between(0, 0.4);
    const how = { surface: relief(between(1, 3.5), between(5, 12), n + 1), rough: HALF, seconds: between(2, 5), before: between(0.8, 2), far: between(50, 160), shaky: between(0.5, 1.8), apart: between(5, 10), turned: between(-0.3, 0.3), seed: n + 1, room, air: room + between(0, 1.5), lose: between(0, 0.2), paint: () => paint, gain: paint === 'white' ? 5 : 7 };
    const said = slide(how);
    if (said.length !== 1 || !said[0].ok) { poor.push(`${n}: ${said.length} slides ${said[0]?.words}`); continue; }
    const [a, b] = halves(said[0]);
    all.plain += a; all.laced += b; all.used++;
  }
  const plain = all.plain / all.used, laced = all.laced / all.used;
  assert.ok(poor.length <= 4, `${poor.length} of 200\n${poor.slice(0, 12).join('\n')}`);
  assert.ok(plain > 0.88 && laced > 0.8, `smooth stays plain ${plain.toFixed(3)}, rough gets lace ${laced.toFixed(3)}`);
  t.diagnostic(`smooth stayed plain ${(100 * plain).toFixed(1)}%, rough got lace ${(100 * laced).toFixed(1)}%, ${poor.length} slides not used`);
});
