import assert from 'node:assert/strict';
import test from 'node:test';
import { apart, leaky, levelOf, objection, paperDone } from '../site/js/scan.js';

const PAPER = [900, 2100, 1900, 2300, 2900, 2700, 2300, 1500], times = (k) => PAPER.map((v) => v * k);
const three = (counts, gain = 16) => [0.99, 1, 1.02].map((w) => ({ counts: counts.map((c) => c * w), gain }));
const paper = { white: three(PAPER), black: three(times(0.03)) };

test('white reads 1, black reads 0, and a different gain changes nothing', () => {
  for (const v of levelOf({ counts: PAPER, gain: 16 }, paper)) assert.ok(Math.abs(v - 1) < 1e-9);
  for (const v of levelOf({ counts: times(0.03), gain: 16 }, paper)) assert.ok(Math.abs(v) < 1e-9);
  for (const v of levelOf({ counts: times(0.515 / 4), gain: 4 }, paper)) assert.ok(Math.abs(v - 0.5) < 1e-9);
});

test('swapped papers are caught', () => {
  assert.throws(() => levelOf({ counts: PAPER, gain: 16 }, { white: paper.black, black: paper.white }), /swapped/);
  assert.ok(paperDone(paper));
  assert.ok(!paperDone({ white: paper.white, black: [] }));
});

test('bad touches are turned down with a reason, bumpy clay is not', () => {
  const good = { counts: PAPER, gain: 16, room: 0.02 };
  assert.equal(objection(good, 'color'), '');
  assert.match(objection({ ...good, full: true }, 'color'), /too bright/);
  assert.match(objection({ ...good, moved: true }, 'color'), /changed/);
  assert.match(objection({ ...good, room: 0.8 }, 'color'), /room/);
  assert.equal(objection({ ...good, room: 0.5 }, 'color'), '');
  assert.ok(leaky({ ...good, room: 0.5 }, 'color'));
  assert.equal(objection({ ...good, room: 0.9 }, 'black'), '');
});

test('the same color is 0 apart and opposite ones are 100', () => {
  assert.ok(apart(PAPER, times(0.4)) < 1e-9);
  assert.equal(apart([1, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 1]), 100);
});
