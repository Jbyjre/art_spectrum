// Slides over all kinds of art, by all kinds of hands, in all kinds of light.
// Each one has to end with dips in the right places or with a plain reason.

import assert from 'node:assert/strict';
import test from 'node:test';
import { judge, parseSample, Watcher } from '../site/js/rub.js';
import { follows, slideLines } from './pretend.js';

// Bumps and dips that never repeat, up to about 3 mm deep.
const ROUGH = (x) => 1.2 + 0.7 * Math.sin(5.1 * x + 1) + 0.5 * Math.sin(13.7 * x + 2.2) + 0.35 * Math.sin(23.3 * x + 0.4);
const limit = (v, low, high) => Math.min(high, Math.max(low, v));

function slide(how) {
  const said = [], watcher = new Watcher({ lifted: (s) => said.push(judge(s)) });
  for (const l of slideLines({ before: 1, after: 1.5, bumps: ROUGH, ...how })) { const s = parseSample(l); if (s) watcher.hear(s); }
  assert.equal(watcher.down, false, 'it noticed the lift');
  return said;
}
// How well the dips match the stretch of art the slide really covered.
function fit({ dips, span }, { seconds = 3, pace = (t) => t, bumps = ROUGH }) {
  const x = (ms) => (ms - 1000) / (1000 * seconds), [a, b] = span.map(x);
  return follows(dips, (y) => Math.min(3.2, bumps(limit(pace(a + (b - a) * y), 0, 1))));
}

const IN_PLACE = {
  'one second': { seconds: 1 },
  'half a minute': { seconds: 30 },
  'two minutes': { seconds: 120 },
  'a hand that wobbles': { over: (t) => ({ higher: 0.25 + 0.25 * Math.sin(9 * t) }) },
  'a foot that starts beside the art': { over: (t) => ({ higher: t < 0.5 ? 25 : 0 }) },
  'a foot that runs off the edge': { over: (t, x) => ({ higher: x > 0.8 ? 30 : 0 }) },
  'a bounce over a ridge': { over: (t) => ({ higher: t > 1.4 && t < 1.6 ? 12 : 0 }) },
  'a gap between two pieces': { bumps: (x) => (x > 0.45 && x < 0.55 ? 25 : ROUGH(x)) },
  'a hole in the art': { bumps: (x) => (x > 0.3 && x < 0.36 ? 12 : ROUGH(x)) },
  'black paint': { paint: () => 'black', gain: 9 },
  'bright white paper': { paint: () => 'white', gain: 5 },
  'glitter': { over: (t, x, i) => ({ wave: i % 13 === 0 ? 3 : 1 }) },
  'one shiny spot of varnish': { over: (t, x) => ({ wave: x > 0.4 && x < 0.45 ? 2.5 : 1 }) },
  'a coarse weave': { bumps: (x) => 0.5 + 0.5 * Math.sin(24 * Math.PI * x) },
  'very small bumps': { bumps: (x) => 0.2 * ROUGH(x) },
  'very deep dips': { bumps: (x) => 2.4 * ROUGH(x) },
  'a single step': { bumps: (x) => (x < 0.5 ? 0 : 2) },
  'a single hill': { bumps: (x) => 3 * Math.abs(2 * x - 1) },
  'a cloud passing': { room: 0.4, over: (t) => ({ lamp: 0.4 + 0.3 * Math.sin(t) }) },
  'the sun coming out': { over: (t) => ({ lamp: 0.05 + 2 * limit(t - 1, 0, 1) }) },
  'a phone flash': { over: (t) => ({ lamp: t > 1.2 && t < 1.25 ? 9 : 0.05 }) },
  'total darkness': { room: 0, air: 0 },
  'a sensor that is still warming up': { seconds: 5, over: (t) => ({ wave: 1 + 0.02 * t }) },
  'one of the two lights dead': { over: () => ({ wave: 0.5 }), gain: 7 },
};
for (const [name, how] of Object.entries(IN_PLACE)) {
  test(`${name}: the dips land in the right places`, () => {
    const said = slide(how);
    assert.equal(said.length, 1, `${said.length} slides`);
    assert.ok(said[0].ok && fit(said[0], how) > 0.8, `${said[0].words} ${said[0].ok && fit(said[0], how).toFixed(2)}`);
  });
}

test('there and back: the way there is used, wherever the hand turned', () => {
  for (const turn of [0.35, 0.42, 0.5, 0.65]) {
    const [said] = slide({ seconds: 5, bumps: (x) => ROUGH(x < turn ? x / turn : 1 - (x - turn) / (1 - turn)) });
    assert.ok(said.ok && follows(said.dips, ROUGH) > 0.9 && /there and back/.test(said.words), `turned at ${turn}: ${said.words}`);
  }
});

test('bumps that are the same both ways are not taken for a hand going back', () => {
  for (const bumps of [(x) => 3 * Math.abs(2 * x - 1), (x) => 1 + Math.cos(8 * Math.PI * x), (x) => 1 + Math.cos(14 * Math.PI * x)]) assert.doesNotMatch(slide({ bumps })[0].words, /back, so/);
});

test('a hand that stops halfway is told, and flat steps are left in peace', () => {
  assert.match(slide({ seconds: 4, pace: (t) => (t < 0.375 ? t / 0.75 : t < 0.625 ? 0.5 : 0.5 + (t - 0.625) / 0.75) })[0].words, /hand stopped/);
  assert.doesNotMatch(slide({ bumps: (x) => (x < 0.5 ? 0 : 2) })[0].words, /hand stopped/);
});

test('slides that are no good give the reason', () => {
  const kinds = [[/quick/, { seconds: 0.5 }], [/two minutes/, { seconds: 200 }], [/flickers/, { room: 0.3, air: 1, flicker: 0.5 }], [/too bright/, { gain: 10, paint: () => 'white' }], [/got lost/, { lose: 0.55, after: 3 }]];
  for (const [why, how] of kinds) for (const said of slide(how)) assert.ok(!said.ok && why.test(said.words), `${why}: ${said.words}`);
});

test('a foot that only touches the art for a moment is let go again', () => {
  for (const seconds of [0.02, 0.05, 0.1, 0.15, 0.2, 0.3]) for (const before of [1, 1.03, 1.06, 1.09]) assert.ok(slide({ seconds, before, jitter: 0, after: 2 }).every((said) => !said.ok), `${seconds} s`);
});

test('the space bar pressed while the lights are off says to look at them', () => {
  const said = [], watcher = new Watcher({ lifted: (s) => said.push(judge(s)) });
  slideLines({ over: () => ({ wave: 0 }) }).forEach((l, i) => { if (i === 60) watcher.hold(true); watcher.hear(parseSample(l)); if (i === 300) watcher.hold(false); });
  assert.match(said[0].words, /lights should be on/);
});

test('the foot left lying on the art makes one slide, not a new one every two minutes', () => {
  assert.equal(slide({ seconds: 400 }).length, 1);
});

test('300 random slides: one slide each, with the dips in place or a reason', () => {
  let seed = 11;
  const random = (low, high) => { seed = (seed * 48271) % 2147483647; return low + ((high - low) * seed) / 2147483647; };
  const poor = [];
  for (let n = 0; n < 300; n++) {
    const waves = [1, 2, 3, 4].map(() => [random(3, 30), random(0, 6), random(0.1, 0.8)]), room = random(0, 0.5), paint = ['white', 'gray', 'red', 'blue', 'green'][Math.floor(random(0, 5))];
    const how = { seconds: random(1.2, 12), before: random(0.6, 2), after: 1.5, seed: n + 1, room, air: room + random(0, 1.5), lose: random(0, 0.25), jitter: random(0, 0.015), flicker: random(0, 0.15), paint: () => paint, gain: paint === 'white' ? 5 : 6, bumps: (x) => 2.4 + waves.reduce((sum, [f, a, d]) => sum + d * Math.sin(f * x + a), 0) };
    const said = [], watcher = new Watcher({ lifted: (s) => said.push(judge(s)) });
    for (const l of slideLines(how)) { const s = parseSample(l); if (s) watcher.hear(s); }
    const good = said.length === 1 && (said[0].ok ? follows(said[0].dips, (y) => how.bumps(limit((said[0].span[0] + y * (said[0].span[1] - said[0].span[0]) - 1000 * how.before) / (1000 * how.seconds), 0, 1))) > 0.8 : said[0].words.length > 20);
    if (!good) poor.push(`${n}: ${said.length} slides, ${JSON.stringify(how)} ${said[0]?.words}`);
  }
  assert.ok(poor.length <= 6, `${poor.length} of 300\n${poor.slice(0, 12).join('\n')}`);
});
