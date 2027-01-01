// A sensor that misbehaves in every way we could think of. Each time the page
// has to end up with a good slide or a clear reason, never with made-up lace.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Link } from '../site/js/link.js';
import { judge, laceFrom, parseSample, swapped, Watcher } from '../site/js/rub.js';
import { pretendSerial, slideLines, waves } from './pretend.js';

const BUMPS = waves(14, 1.5);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Feeds lines through the same steps as the page and returns what it says.
function hear(lines) {
  const said = [], cuts = [], watcher = new Watcher({ lifted: (s) => said.push(judge(s)), cut: () => cuts.push(1) });
  for (const l of lines) { const s = parseSample(l); if (s) watcher.hear(s); }
  return { said, cuts, watcher };
}
// Two pages in one test can't tell each other apart, so they don't talk here.
function join(serial, how = {}) {
  const link = new Link({ serial, program: async () => 'pass', ...how });
  link.tabs?.close();
  link.tabs = null;
  return link;
}
const laced = (said) => laceFrom(said).filter((v) => v >= 50).length / said.dips.length > 0.9;

const FINE = {
  'a slow sensor': { each: 24, seconds: 4 },
  'a noisy sensor': { jitter: 0.03 },
  'a third of the readings lost': { lose: 0.33 },
  'a flickering lamp': { room: 0.1, flicker: 0.8 },
  'a bright room': { room: 0.6, air: 4, gain: 5 },
  'a hand that starts slowly and speeds up': { seconds: 4, pace: (t) => (t < 0 ? 0 : t ** 1.2) },
  'a slow hand': { seconds: 7 },
  'dark blue paint': { paint: () => 'blue' },
  'two paints with bumps across both': { paint: (x) => (x < 0.4 ? 'red' : 'green') },
};
for (const [name, how] of Object.entries(FINE)) {
  test(`${name}: the bumps still come through`, () => {
    const { said } = hear(slideLines({ bumps: BUMPS, before: 1, after: 1, ...how }));
    assert.equal(said.length, 1, 'one slide');
    assert.ok(said[0].ok && laced(said[0]), `${said[0].words} ${said[0].rough?.join(' ')}`);
  });
}

test('a lamp switched on halfway through does not turn into a bump', () => {
  const lines = slideLines({ bumps: BUMPS, before: 1, after: 1, seconds: 4 }), bright = slideLines({ bumps: BUMPS, before: 1, after: 1, seconds: 4, room: 0.4, air: 3 });
  const { said } = hear(lines.map((l, i) => (i > lines.length / 2 ? bright[i] : l)));
  assert.equal(said.length, 1);
  assert.ok(said[0].ok && laced(said[0]), said[0].rough.join(' '));
});

test('half of the readings lost gives a reason, not a slide', () => {
  const { said } = hear(slideLines({ bumps: BUMPS, before: 1, after: 1, lose: 0.6 }));
  assert.ok(said.every((s) => !s.ok && /lost/.test(s.words)) && said.length <= 1, JSON.stringify(said.map((s) => s.words)));
});

test('a flooded sensor says to turn off the lamp', () => {
  const said = judge(slideLines({ bumps: BUMPS, gain: 10, paint: () => 'white' }).map((l) => parseSample(l)));
  assert.equal(said.ok, false);
  assert.match(said.words, /too bright/);
});

test('a flat surface is called smooth and gets no lace', () => {
  const [said] = hear(slideLines({ before: 1, after: 1 })).said;
  assert.ok(said.ok && said.swing < 0.03 && /stays plain/.test(said.words) && Math.max(...laceFrom(said)) < 50, said.words);
});

test('nothing happens while the sensor is held in the air, even when the room changes', () => {
  const lines = Array.from({ length: 900 }, (_, i) => `S ${i} ${i * 11} ${i % 2} 6 ${+(i % 8 !== 7)} ${[40, 44, 39, 47, 180 + (i > 400 ? 600 : 0) + (i % 5), 3].join(' ')} 0`);
  assert.deepEqual(hear(lines).said, []);
});

test('torn lines never become readings', () => {
  const lines = slideLines({ bumps: BUMPS, before: 1, after: 1 }), torn = lines.map((l, i) => (i % 9 === 0 ? l.slice(0, 6 + (i % 23)) : i % 11 === 0 ? `${l.slice(0, 20)}S 4 1` : l));
  const { said } = hear(torn);
  assert.equal(said.length, 1);
  assert.ok(said[0].ok && laced(said[0]));
});

test('the Pico starts over in the middle of a slide: that slide is dropped and the next one is fine', () => {
  const half = slideLines({ bumps: BUMPS, before: 1, after: 1 }).slice(0, 200), { said, cuts } = hear([...half, ...slideLines({ bumps: BUMPS, before: 1.5, after: 1 })]);
  assert.equal(cuts.length, 1);
  assert.equal(said.length, 1);
  assert.ok(said[0].ok && laced(said[0]));
});

test('white and black paper swapped is noticed, also when one is much dimmer', () => {
  const light = (paint) => judge(slideLines({ seconds: 2, paint: () => paint }).map((l) => parseSample(l)), { bands: true }).light, white = light('white'), black = light('black');
  assert.equal(swapped({ white, black }), false);
  assert.equal(swapped({ white: black, black: white }), true);
  assert.equal(swapped({ white, black: null }), false);
});

test('the cable is pulled in the middle of a slide, and the Pico comes back on another port', async () => {
  const { serial, world } = pretendSerial(), said = [], cuts = [], watcher = new Watcher({ lifted: (s) => said.push(judge(s)), cut: () => cuts.push(1) });
  const link = join(serial, { sample: (s) => watcher.hear(s), changed: () => { if (!link.ready && watcher.down) watcher.drop(); } });
  await link.connect();
  await link.go();
  await wait(900);
  world.slide({ seconds: 2, bumps: BUMPS });
  await wait(700);
  assert.ok(watcher.down, 'it noticed the landing');
  world.unplug();
  await wait(200);
  assert.deepEqual([cuts.length, said.length, link.state], [1, 0, 'away']);
  await wait(1800);
  world.plug();
  for (let i = 0; i < 40 && !link.ready; i++) await wait(100);
  assert.equal(link.state, 'ready');
  await wait(900);
  await world.slide({ seconds: 1.6, bumps: BUMPS });
  await link.close();
  assert.equal(said.length, 1);
  assert.ok(said[0].ok && said[0].swing > 0.1, said[0].words);
});

test('a sensor stuck on one number is noticed, and so is its recovery', async () => {
  const { serial, world } = pretendSerial(), link = join(serial);
  await link.connect();
  await link.go();
  world.stuck = true;
  await wait(3600);
  assert.match(link.trouble, /same number/);
  world.stuck = false;
  await wait(200);
  assert.equal(link.trouble, '');
  await link.close();
});

test('two Picos plugged in: when the first one is busy, the other is used', async () => {
  const one = pretendSerial({ busy: 99, known: true }), two = pretendSerial({ known: true });
  const link = join({ ...two.serial, getPorts: async () => [...await one.serial.getPorts(), ...await two.serial.getPorts()] });
  assert.equal(await link.known(), true);
  assert.equal(link.state, 'ready');
  assert.ok(two.world.opened === 1);
  await link.close();
});

test('two tabs: the second one is told to close the first, and connects once it does', async () => {
  const { serial, world } = pretendSerial({ busy: 99 }), link = join(serial);
  await assert.rejects(link.connect(), /other page/);
  world.busy = 0;
  await link.connect();
  assert.equal(link.state, 'ready');
  await link.close();
});
