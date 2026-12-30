import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NM } from '../docs/js/bands.js';
import { fromCSV, gap, middle, read, steps, toCSV, verdict } from '../docs/js/readings.js';
import { SPOOLS, WHITE, choose, distance } from '../docs/js/spools.js';
import { madeUpScan } from './helpers.js';

test('eight spots take 81 touches, four take 45', () => {
  assert.equal(steps(8).length, 81);
  assert.equal(steps(4).length, 45);
  assert.equal(new Set(steps(8).map((t) => JSON.stringify(t))).size, 81);
});

test('the gap is 0 for the same color and 100 for nothing in common', () => {
  assert.equal(gap([0.5, 0.5], [0.5, 0.5]), 0);
  assert.equal(gap([1, 0], [0, 1]), 100);
});

test('three touches give the middle one, more drop the extremes', () => {
  const row = (v) => NM.map(() => v);
  assert.deepEqual(middle([row(1), row(9), row(2)]), row(2));
  assert.deepEqual(middle([row(1), row(3)]), row(2));
  assert.deepEqual(middle([row(0), row(2), row(4), row(99)]), row(3));
});

test('a scan reads back the filaments it was made from', () => {
  const scan = read(madeUpScan({ noise: 0 }));
  const green = SPOOLS.find((s) => s.id === 'R1').light;
  scan.level[1].forEach((v, i) => assert.ok(Math.abs(v - green[i] - 0.02) < 0.002));
});

test('the gain a touch was read at does not matter', () => {
  const a = read(madeUpScan({ gain: 16 })), b = read(madeUpScan({ gain: 2 }));
  for (const s of a.spots) assert.ok(gap(a.art[s], b.art[s]) < 1e-9);
});

test('a photo unlike the art is called different', () => {
  const v = verdict(read(madeUpScan({ noise: 0.02 })));
  assert.equal(v.result, 'different');
  assert.ok(v.photo > 2 * v.again);
});

test('a perfect copy is not called different', () => {
  const v = verdict(read(madeUpScan({ like: 1, noise: 0.05 })));
  assert.notEqual(v.result, 'different');
});

test('a scan survives being saved and opened, also with semicolons or a missing gain', () => {
  const rows = madeUpScan(), text = toCSV(rows), want = read(rows);
  for (const version of [text, '\uFEFF' + text.replaceAll('\n', '\r\n'), text.replaceAll(',', ';')]) {
    const got = read(fromCSV(version, 'scan.csv'));
    for (const s of want.spots) assert.ok(gap(want.art[s], got.art[s]) < 0.01);
  }
});

test('a broken file says which line and what to do', () => {
  const text = toCSV(madeUpScan()), lines = text.split('\n');
  const says = (t, words) => assert.throws(() => read(fromCSV(t, 'scan.csv')), (e) => words.every((w) => e.message.includes(w)) || assert.fail(e.message));
  says('', ['empty']);
  says('PK\u0003\u0004', ['Excel']);
  says('a,b,c\n1,2,3', ['no column']);
  says(lines[0], ['no readings']);
  says([...lines.slice(0, 4), 'art,1,1,1,12,x,3,4,5,6,7,8,16', ...lines.slice(4)].join('\n'), ['Line 5', '"x"']);
  says([...lines.slice(0, 4), 'art,1,1,1,12', ...lines.slice(4)].join('\n'), ['Line 5', 'no number']);
  says(lines.map((l) => l.replace(/^white/, 'x').replace(/^black/, 'white').replace(/^x/, 'black')).join('\n'), ['swapped']);
  says(lines.filter((l) => !/^photo,1,3/.test(l)).join('\n'), ['Spot 3']);
  says(lines.filter((l) => !/^white/.test(l)).join('\n'), ['white paper']);
});

test('touches that flooded the sensor are left out', () => {
  const rows = madeUpScan();
  rows.find((r) => r.what === 'art' && r.spot === 2).counts = NM.map(() => 65535);
  assert.equal(read(rows).lost, 1);
});

test('every filament is its own closest match, and four slots are respected', () => {
  for (const s of SPOOLS) assert.equal(SPOOLS.reduce((a, b) => (distance(s.light, b) < distance(s.light, a) ? b : a)), s);
  const picked = Object.values(choose(read(madeUpScan()), 3)).filter((s) => s !== WHITE);
  assert.ok(new Set(picked).size <= 3);
});
