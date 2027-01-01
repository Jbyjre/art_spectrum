import assert from 'node:assert/strict';
import test from 'node:test';
import { Readings, samplesOf, slideOf, toCsv } from '../site/js/readings.js';
import { judge, parseSample, Watcher } from '../site/js/rub.js';
import { fresh, fromFile, toFile } from '../site/js/store.js';
import { slideLines, waves } from './pretend.js';

const PICO = { exposure: 8.33, lamps: 120, about: { board: 'raspberry_pi_pico_w' } };
const lines = slideLines({ bumps: waves(14, 1.5), before: 1, after: 1, over: (t) => ({ higher: t > 1 && t < 1.35 ? 40 : 0 }) });
function slide(about = {}) {
  let got;
  const watcher = new Watcher({ lifted: (samples) => { got = samples; } });
  lines.map((l) => parseSample(l)).forEach((s) => watcher.hear(s));
  const said = judge(got);
  return { said, slide: slideOf(got, said, PICO, { piece: 'a', name: 'red', from: [0.1, 0.2], to: [0.8, 0.2], ...about }) };
}

test('every line the Pico sent is kept as it was, and gives the same answer again later', () => {
  const { said, slide: kept } = slide(), sent = kept.lines.split('\n');
  assert.ok(sent.length > 250 && sent.every((l) => lines.includes(l)));
  assert.deepEqual(judge(samplesOf(JSON.parse(JSON.stringify(kept)))), said);
});

test('the spreadsheet has every reading, what the hand was doing, and every slide', () => {
  const { slide: kept } = slide(), { slide: other } = slide({ name: '=HYPERLINK("x"), "green"' }), rows = toCsv([kept, other]).split('\r\n'), size = rows[0].split(',').length;
  const blank = rows.indexOf(''), body = rows.slice(1, blank).map((r) => r.split(','));
  assert.equal(body.length, kept.lines.split('\n').length + other.lines.split('\n').length);
  assert.ok(body.slice(0, 200).every((r) => r.length === size));
  for (const part of ['landing', 'sliding', 'lifted', 'lifting']) assert.ok(body.some((r) => r[2] === part), part);
  assert.equal(rows.length - blank - 2, 2);
  assert.ok(rows.at(-1).includes(`"'=HYPERLINK(""x""), ""green"""`), 'a name never turns into a formula');
});

test('when the browser closes its database, as after a long sleep, it opens again', async () => {
  const rows = new Map(), all = [], list = () => ({ result: [...rows.values()] });
  const database = { open() {
    const ask = {}, base = { shut: false, close() {}, transaction() {
      if (base.shut) throw new Error('closed');
      const work = { objectStore: () => ({ put: (s) => rows.set(s.id, s), count: () => ({ result: rows.size }), index: () => ({ getAll: list }), getAll: list, clear() {} }) };
      setTimeout(() => work.oncomplete());
      return work;
    } };
    all.push(base);
    ask.result = base;
    setTimeout(() => ask.onsuccess());
    return ask;
  } }, readings = new Readings(database), { slide: one } = slide(), { slide: two } = slide();
  await readings.add(one);
  for (const base of [...all]) { base.shut = true; base.onclose?.(); }
  await readings.add(two);
  assert.equal(rows.size, 2);
  assert.equal((await readings.of(one.piece)).length, 2);
});

test('a browser that blocks its database still keeps the slides until the page closes', async () => {
  for (const database of [undefined, { open() { throw new Error('blocked'); } }, { open() { const ask = {}; setTimeout(() => ask.onerror()); return ask; } }]) {
    const all = new Readings(database), { slide: one } = slide(), { slide: two } = slide({ piece: 'b' });
    await all.add(one, two, { junk: true });
    assert.deepEqual((await all.of('a')).map((s) => s.id), [one.id]);
  }
});

test('a project brings its readings along', () => {
  const { slide: kept } = slide(), work = { ...fresh(), photo: 'data:image/png;base64,AA' };
  assert.deepEqual(fromFile(toFile(work, { mine: [] }, [kept]), 'a.json').pieces[0].slides, [kept]);
});
