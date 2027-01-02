// Many pieces at once: nothing gets lost and nothing ends up with another piece.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Readings } from '../site/js/readings.js';
import { allToFile, fresh, freshColor, fromFile } from '../site/js/store.js';
import { newTab, PretendDatabase, pretendStorage, withStorage } from './pretend-database.js';

const photo = (n, long = 40) => `data:image/png;base64,${String(n).padStart(4, '0')}${'A'.repeat(long)}`;
const piece = (n, more = {}) => ({ ...fresh(), photo: photo(n), thumb: photo(n, 4), stamp: `photo ${n}`, ...more });
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
const close = (...tabs) => tabs.forEach((t) => t.air?.close());
const inBrowser = (job, storage = pretendStorage()) => withStorage(storage, job);

test('pieces come back after a reload, in the same order, each with its own steps', () => inBrowser(async () => {
  const database = new PretendDatabase(), one = await newTab(database), ids = [];
  for (let n = 1; n <= 20; n++) ids.push(await one.add(piece(n)));
  for (const [i, id] of ids.entries()) {
    one.opened(id);
    const steps = await one.open(id);
    for (let k = 1; k <= 3; k++) steps.note({ ...steps.work, title: `piece ${i + 1} step ${k}` });
    await one.write(steps);
  }
  const two = await newTab(database);
  assert.deepEqual(two.list().map((c) => c.title), ids.map((_, i) => `piece ${i + 1} step 3`));
  assert.equal(two.first(), ids.at(-1));
  for (const [i, id] of ids.entries()) {
    const steps = await two.open(id);
    assert.equal(steps.work.photo, photo(i + 1));
    assert.equal(steps.back().title, `piece ${i + 1} step 2`);
    assert.equal(steps.forward().title, `piece ${i + 1} step 3`);
  }
  close(one, two);
}));

test('a photo is written once, however many changes come after it', () => inBrowser(async () => {
  const database = new PretendDatabase(), shelf = await newTab(database), id = await shelf.add(piece(1, { photo: photo(1, 300000) })), steps = await shelf.open(id), before = database.writes;
  shelf.opened(id);
  for (let k = 0; k < 30; k++) { steps.note({ ...steps.work, title: `${k}` }); await shelf.write(steps); }
  assert.ok(database.writes - before <= 60, `${database.writes - before} writes`);
  assert.ok(database.size() < 320000 + 80 * 3000, `${database.size()} letters`);
  close(shelf);
}));

test('pieces that were taken off come back, and go for good after a week', () => inBrowser(async () => {
  const database = new PretendDatabase(), shelf = await newTab(database), [a, b, c] = [await shelf.add(piece(1)), await shelf.add(piece(2)), await shelf.add(piece(3))];
  await shelf.take([b]);
  assert.deepEqual([shelf.list().map((x) => x.id), shelf.gone().map((x) => x.id)], [[a, c], [b]]);
  await shelf.bring([b]);
  assert.deepEqual(shelf.list().map((x) => x.id), [a, b, c]);
  await shelf.take([a, b]);
  const real = Date.now;
  Date.now = () => real() + 8 * 86400e3;
  try {
    const later = await newTab(database);
    await pause(60);
    assert.deepEqual([later.list().map((x) => x.id), later.gone().length, await later.open(a)], [[c], 0, null]);
    close(later);
  } finally { Date.now = real; }
  close(shelf);
}));

test('two pieces never have the same name, also when one comes back', () => inBrowser(async () => {
  const shelf = await newTab(new PretendDatabase()), a = await shelf.add(piece(1)), b = await shelf.add(piece(2));
  await shelf.take([b]);
  const c = await shelf.add(piece(3));
  assert.equal(shelf.nameOf(c), 'Piece 2');
  await shelf.bring([b]);
  assert.deepEqual([a, c, b].map((id) => shelf.nameOf(id)), ['Piece 1', 'Piece 2', 'Piece 3']);
  close(shelf);
}));

test('when two tabs change the same piece, both versions are kept', () => inBrowser(async () => {
  const database = new PretendDatabase(), one = await newTab(database), id = await one.add(piece(1)), two = await newTab(database);
  one.opened(id);
  two.opened(id);
  const [mine, theirs] = [await one.open(id), await two.open(id)], parted = [];
  two.parted = (steps) => parted.push(steps.id);
  mine.note({ ...mine.work, title: 'from the first tab' });
  await one.write(mine);
  theirs.note({ ...theirs.work, title: 'from the second tab' });
  await two.write(theirs);
  await pause(30);
  assert.equal(parted.length, 1);
  const three = await newTab(database);
  assert.deepEqual(three.list().map((c) => c.title).sort(), ['from the first tab', 'from the second tab']);
  for (const c of three.list()) assert.equal((await three.open(c.id)).work.photo, photo(1));
  close(one, two, three);
}));

test('a full browser throws out what was taken off first, then old steps, never the work', () => inBrowser(async () => {
  const database = new PretendDatabase({ room: 60000 }), shelf = await newTab(database), told = [], off = await shelf.add(piece(1, { photo: photo(1, 20000) })), id = await shelf.add(piece(2, { photo: photo(2, 20000) })), steps = await shelf.open(id);
  shelf.told = (ok) => told.push(ok);
  shelf.opened(id);
  await shelf.take([off]);
  for (let k = 0; k < 60; k++) { steps.note({ ...steps.work, title: `step ${k}` }); await shelf.write(steps); }
  assert.ok(told.every(Boolean), 'everything was saved');
  assert.ok(database.size() <= 60000);
  const next = await newTab(database), again = await next.open(id);
  assert.equal(again.work.title, 'step 59');
  assert.ok(again.past.length >= 1 && again.past.length < 60, `${again.past.length} steps left`);
  close(shelf, next);
}));

test('when nothing fits at all, the page says so, and saves again once there is room', () => inBrowser(async () => {
  const database = new PretendDatabase({ room: 30000 }), shelf = await newTab(database), told = [];
  shelf.told = (ok) => told.push(ok);
  const id = await shelf.add(piece(1, { photo: photo(1, 50000) })), steps = shelf.here.get(id) || await shelf.open(id);
  assert.equal(told.at(-1), false);
  assert.ok(steps, 'the piece is still there to work on');
  database.room = Infinity;
  steps.note({ ...steps.work, title: 'later' });
  await shelf.write(steps);
  assert.equal(told.at(-1), true);
  close(shelf);
}));

test('pieces that did not fit go in once others are taken off, and those can still come back', () => inBrowser(async () => {
  const database = new PretendDatabase({ room: 75000 }), shelf = await newTab(database), told = [], ids = [];
  shelf.told = (ok) => told.push(ok);
  for (let n = 1; n <= 5; n++) ids.push(await shelf.add(piece(n, { photo: photo(n, 20000) })));
  assert.equal(told.at(-1), false);
  assert.equal(shelf.waiting.length, 2);
  for (const [i, id] of ids.entries()) assert.equal((await shelf.open(id)).work.photo, photo(i + 1, 20000), 'every one of them still opens');
  await shelf.take(ids.slice(0, 2));
  await pause(60);
  assert.equal(told.at(-1), true);
  const later = await newTab(database);
  assert.deepEqual(later.list().map((c) => c.id), ids.slice(2));
  await shelf.bring([ids[0]]);
  await pause(60);
  assert.equal((await shelf.open(ids[0])).work.photo, photo(1, 20000));
  assert.equal(told.at(-1), false, 'and the page says that it is full again');
  close(shelf, later);
}));

test('one failed write is tried again', () => inBrowser(async () => {
  const database = new PretendDatabase(), shelf = await newTab(database), told = [], id = await shelf.add(piece(1)), steps = await shelf.open(id);
  shelf.told = (ok) => told.push(ok);
  shelf.opened(id);
  database.broken = 1;
  steps.note({ ...steps.work, title: 'kept' });
  await shelf.write(steps);
  assert.deepEqual(told, [true]);
  assert.equal((await shelf.open(id)).work.title, 'kept');
  close(shelf);
}));

test('the last change before the page closes is there the next time', () => inBrowser(async () => {
  const database = new PretendDatabase(), shelf = await newTab(database), id = await shelf.add(piece(1)), steps = await shelf.open(id);
  shelf.opened(id);
  steps.note({ ...steps.work, title: 'just before closing' });
  shelf.leave(steps);           // the page is gone before the database hears of it
  const next = await newTab(database);
  assert.equal((await next.open(id)).work.title, 'just before closing');
  assert.equal((await next.open(id)).back().title, '');
  assert.equal((await newTab(database)).list().length, 1, 'only once');
  close(shelf, next);
}));

test('a change that is being written while the page closes is there the next time', () => inBrowser(async () => {
  const database = new PretendDatabase(), shelf = await newTab(database), id = await shelf.add(piece(1)), steps = await shelf.open(id);
  shelf.opened(id);
  steps.note({ ...steps.work, title: 'halfway written' });
  database.broken = 99;         // closing cuts the writing off
  const writing = shelf.write(steps);
  while (steps.dirty) await null;
  shelf.leave(steps);
  await writing;
  database.broken = 0;
  const next = await newTab(database);
  assert.equal((await next.open(id)).work.title, 'halfway written');
  close(shelf, next);
}));

test('a page that comes back to life goes on, and its old last change stays away', () => inBrowser(async (storage) => {
  for (const tells of [true, false]) {       // not every browser says that the page is back
    const database = new PretendDatabase(), shelf = await newTab(database), id = await shelf.add(piece(1)), steps = await shelf.open(id);
    shelf.opened(id);
    steps.note({ ...steps.work, title: 'before leaving' });
    shelf.leave(steps);
    await shelf.write(steps);
    if (tells) { await shelf.back(steps); assert.equal(storage.getItem('art-spectrum-left'), null); }
    for (const title of ['an hour later', 'the newest']) { steps.note({ ...steps.work, title }); await shelf.write(steps); }
    const next = await newTab(database);
    assert.equal((await next.open(id)).work.title, 'the newest');
    assert.equal(next.list().length, 1);
    close(shelf, next);
  }
}));

test('a piece saved before there was a shelf moves over once, with its steps', () => inBrowser(async (storage) => {
  const packed = (title) => JSON.stringify({ ...piece(1), photo: 0, views: undefined, title });
  storage.setItem('art-spectrum-piece', JSON.stringify({ photos: [photo(1)], now: packed('now'), past: [packed('before')], next: [] }));
  const database = new PretendDatabase(), shelf = await newTab(database), [card] = shelf.list(), steps = await shelf.open(card.id);
  assert.deepEqual([steps.work.title, steps.work.photo, steps.back().title], ['now', photo(1), 'before']);
  const next = await newTab(database);
  assert.equal(next.list().length, 1);
  assert.equal(storage.getItem('art-spectrum-piece'), null);
  close(shelf, next);
}));

test('blocked storage still lets somebody work on many pieces until the page closes', async () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  await inBrowser(async () => {
    for (const database of [{ open() { throw new Error('blocked'); } }, { open() { const ask = {}; setTimeout(() => ask.onerror()); return ask; } }]) {
      const shelf = await newTab(database), told = [];
      shelf.told = (ok) => told.push(ok);
      const ids = [await shelf.add(piece(1)), await shelf.add(piece(2))], steps = await shelf.open(ids[1]);
      steps.note({ ...steps.work, title: 'two' });
      await shelf.write(steps);
      assert.deepEqual([(await shelf.open(ids[0])).work.photo, (await shelf.open(ids[1])).work.title, told.includes(true)], [photo(1), 'two', false]);
      close(shelf);
    }
  }, blocked);
});

test('3000 random changes to many pieces in two tabs end exactly as they should', () => inBrowser(async () => {
  let seed = 11;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; }, database = new PretendDatabase(), tabs = [await newTab(database), await newTab(database)], should = new Map(), opened = [null, null];
  let made = 0;
  for (let n = 0; n < 3000; n++) {
    const t = random(2), tab = tabs[t], live = [...should].filter(([, v]) => !v.gone).map(([id]) => id).filter((id) => opened[1 - t]?.id !== id), id = live[random(live.length || 1)], what = random(12);
    if (what === 0 && should.size < 60) { const photoOf = ++made, got = await tab.add(piece(photoOf)); should.set(got, { title: '', photo: photo(photoOf), marks: 0, gone: false }); await pause(0); }
    else if (!id) continue;
    else if (what < 4) { if (opened[t]) await tab.write(opened[t]); tab.opened(id); opened[t] = await tab.open(id); assert.equal(opened[t].work.title, should.get(id).title); }
    else if (what < 9 && opened[t] && !should.get(opened[t].id).gone) {
      const steps = opened[t], want = should.get(steps.id);
      want.title = `change ${n}`;
      steps.note({ ...steps.work, title: want.title });
      if (random(2)) tab.keep(steps); else await tab.write(steps);
    } else if (what === 9 && opened[t] && opened[t].past.length) { const work = opened[t].back(); opened[t].work = work; should.get(opened[t].id).title = work.title; tab.keep(opened[t]); }
    else if (what === 10 && opened[t]?.id !== id) { await tab.take([id]); should.get(id).gone = true; }
    else if (what === 11) { const gone = [...should].filter(([, v]) => v.gone).map(([g]) => g); if (gone.length) { const back = gone[random(gone.length)]; await tab.bring([back]); should.get(back).gone = false; } }
  }
  for (const [t, tab] of tabs.entries()) if (opened[t]) await tab.write(opened[t]);
  await pause(50);
  const last = await newTab(database), live = [...should].filter(([, v]) => !v.gone);
  assert.deepEqual(last.list().map((c) => c.id).sort(), live.map(([id]) => id).sort());
  for (const [id, want] of live) { const { work } = await last.open(id); assert.deepEqual([work.title, work.photo], [want.title, want.photo], id); }
  assert.ok(made > 30, `${made} pieces`);
  close(...tabs, last);
}));

test('a project with every piece opens again, and a damaged piece in it costs only that one', () => {
  const pieces = [1, 2, 3].map((n) => ({ work: piece(n, { title: `piece ${n}`, colors: [freshColor()] }), slides: [] })), text = allToFile(pieces, { mine: [] }).join('');
  assert.deepEqual(fromFile(text, 'all.json').pieces.map((p) => p.work.title), ['piece 1', 'piece 2', 'piece 3']);
  const broken = JSON.parse(text);
  broken.pieces[1].photo = 7;
  const got = fromFile(JSON.stringify(broken), 'all.json');
  assert.deepEqual([got.pieces.map((p) => p.work.title), got.left], [['piece 1', 'piece 3'], 1]);
});

test('readings are kept by piece, also the ones from before', async () => {
  const database = new PretendDatabase(), slide = (id, at) => ({ id, piece: at, lines: 'S 1', exposure: 8, when: id });
  await new Promise((done) => { const ask = database.open('art-spectrum'); ask.onupgradeneeded = () => ask.result.createObjectStore('slides', { keyPath: 'id' }); ask.onsuccess = () => { const work = ask.result.transaction('slides', 'readwrite'); work.objectStore('slides').put(slide('1-old', 'a')); work.oncomplete = done; }; });
  const all = new Readings(database);
  await all.add(slide('2', 'a'), slide('3', 'b'));
  assert.deepEqual([(await all.of('a')).map((s) => s.id), (await all.of('b')).map((s) => s.id)], [['1-old', '2'], ['3']]);
  assert.deepEqual((await new Readings(database).of('a')).map((s) => s.id), ['1-old', '2']);
  assert.equal(all.here.size, 0);
});
