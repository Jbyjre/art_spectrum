import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Link, wiring } from '../site/js/link.js';
import { pretendSerial } from './pretend.js';

const PROGRAM = readFileSync(new URL('../site/pico/sensor.py', import.meta.url), 'utf8');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function setUp(set = {}) {
  const { serial, world } = pretendSerial(set), samples = [];
  const link = new Link({ serial, program: async () => PROGRAM, sample: (s) => samples.push(s) });
  link.tabs?.close();
  link.tabs = null;
  return { link, world, samples, done: async () => { world.plugged = true; await link.close(); } };
}
describe('the cable', { concurrency: true }, () => {
for (const now of ['repl', 'program', 'stubborn']) {
  test(`connects while the Pico is in this state: ${now}`, async () => {
    const { link, world, done } = await setUp({ now });
    await link.connect();
    assert.equal(link.state, 'ready');
    assert.equal(world.programs.at(-1), PROGRAM, 'the whole program got there');
    assert.equal(link.trouble, '');
    assert.equal((await link.read()).counts.length, 8);
    await done();
  });
}

test('says what to do when there is no Python on the Pico', async () => {
  const { link, done } = await setUp({ now: 'silent' });
  // The number has to be the one the page itself has above that step.
  const [, step] = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8').match(/<h3>(\d)\. Put one file on the Pico/);
  await assert.rejects(link.connect(), new RegExp(`isn't running CircuitPython yet. Do step ${step} of Build the sensor`));
  assert.equal(link.state, 'off');
  await done();
});

test('waits for a port that is briefly busy, and names the problem if it stays busy', async () => {
  const a = await setUp({ busy: 2 });
  await a.link.connect();
  assert.ok(a.link.ready);
  await a.done();
  const b = await setUp({ busy: 99 });
  await assert.rejects(b.link.connect(), /busy. Close Mu/);
});

test('nobody picked a Pico', async () => {
  const { link, world } = await setUp();
  world.plugged = false;
  await assert.rejects(link.connect(), /only carry power/);
});

test('streams without gaps through split and garbled lines', async () => {
  const { link, samples, done } = await setUp({ garble: 9 });
  await link.connect();
  await link.go();
  await wait(1500);
  assert.ok(samples.length > 90, `${samples.length} readings`);
  assert.ok(link.pace.rate > 60 && link.pace.lost > 0.05 && link.pace.lost < 0.2, JSON.stringify(link.pace));
  await done();
});

test('comes back by itself after the cable is pulled, and goes on streaming', async () => {
  const { link, world, samples, done } = await setUp();
  await link.connect();
  await link.go();
  await wait(300);
  world.unplug();
  await wait(100);
  assert.equal(link.state, 'away');
  const before = samples.length;
  world.plug();
  await wait(1800);
  assert.equal(link.state, 'ready');
  assert.ok(samples.length > before + 20, `${samples.length - before} more readings`);
  assert.equal(world.programs.length, 2, 'the program was sent again');
  await done();
});

test('wakes the program when readings dry up', async () => {
  const { link, world, samples, done } = await setUp();
  await link.connect();
  await link.go();
  await wait(200);
  world.frozen = true;
  await wait(3800);
  const before = samples.length;
  world.frozen = false;
  await wait(1200);
  assert.ok(samples.length > before + 20, 'streaming again');
  await done();
});

test('a Pico the browser knows connects without asking', async () => {
  const { link, done } = await setUp({ known: true });
  assert.equal(await link.known(), true);
  assert.ok(link.ready);
  await done();
});

test('letting go puts the old program back', async () => {
  const { link, world } = await setUp();
  await link.connect();
  await link.close();
  assert.ok(world.sent.endsWith('\x03\x03\x02\x04'));
  assert.equal(link.state, 'off');
});

test('every wiring problem names a wire', () => {
  assert.match(wiring({ trouble: 'dark' }), /red wire.*pin 36/);
  assert.match(wiring({ trouble: 'silent', live: [4, 5] }), /black wire.*pin 38/);
  assert.match(wiring({ trouble: 'one', live: [4] }), /yellow wire/);
  assert.match(wiring({ trouble: 'one', live: [5] }), /blue wire/);
  assert.equal(wiring({}), '');
});
});
